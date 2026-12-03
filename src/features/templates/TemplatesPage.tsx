import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { FileSpreadsheet, Trash2, UploadCloud } from 'lucide-react';
import { useConfirm } from '@/components/ConfirmDialog';
import { PageHeader } from '@/components/PageHeader';
import { toast } from '@/lib/toast';
import { EmptyState, ListSkeleton } from '@/components/StateViews';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, selectClass } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { formatCnpj } from '@/engine/br';
import type { ColumnMapping, CompanyOption, DmedField, TemplateOption } from '@/engine/types';
import { DMED_FIELD_LABELS } from '@/export/defaultTemplate';
import type { DetectedTemplate } from '@/export/headers';
import { loadTemplateHeaders, prefetchWhenIdle } from '@/lib/lazyModules';
import { assertSpreadsheetUpload } from '@/lib/fileGuards';
import {
  deleteTemplate,
  TEMPLATE_NAME_MAX,
  listTemplates,
  uploadAndSaveTemplate,
} from '@/features/templates/templatesApi';

const DMED_FIELDS = Object.keys(DMED_FIELD_LABELS) as DmedField[];

const SELECT_CLASS = selectClass;

function buildSelectionMap(mappings: ColumnMapping[]): Partial<Record<DmedField, string>> {
  const next: Partial<Record<DmedField, string>> = {};
  for (const mapping of mappings) {
    next[mapping.field] = mapping.columnLetter;
  }
  return next;
}

export type ColumnMapperFormProps = {
  detected: DetectedTemplate;
  initialMappings?: ColumnMapping[];
  initialName?: string;
  companies?: CompanyOption[];
  onSubmit: (payload: {
    name: string;
    companyId?: string | null;
    sheetName: string;
    headerRow: number;
    dataStartRow: number;
    mappings: ColumnMapping[];
  }) => Promise<void> | void;
  onCancel?: () => void;
};

export function ColumnMapperForm({
  detected,
  initialMappings,
  initialName = '',
  companies = [],
  onSubmit,
  onCancel,
}: ColumnMapperFormProps) {
  const [name, setName] = useState(initialName);
  const [companyId, setCompanyId] = useState('');
  const [dataStartRow, setDataStartRow] = useState(detected.dataStartRow);
  const [selectedByField, setSelectedByField] = useState<Partial<Record<DmedField, string>>>(() =>
    buildSelectionMap(initialMappings ?? detected.suggestedMappings),
  );
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setDataStartRow(detected.dataStartRow);
    setSelectedByField(buildSelectionMap(initialMappings ?? detected.suggestedMappings));
  }, [detected, initialMappings]);

  const handleFieldChange = (field: DmedField, letter: string) => {
    setSelectedByField((prev) => ({
      ...prev,
      [field]: letter,
    }));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    const cleanName = name.trim();
    if (!cleanName) {
      setError('Informe um nome para o modelo.');
      return;
    }

    if (!Number.isInteger(dataStartRow) || dataStartRow < 1) {
      setError('A linha inicial de dados deve ser maior ou igual a 1.');
      return;
    }

    const mappings: ColumnMapping[] = [];
    for (const field of DMED_FIELDS) {
      const letter = selectedByField[field];
      if (!letter) continue;
      const col = detected.columns.find((c) => c.letter === letter);
      mappings.push({
        field,
        columnLetter: letter,
        headerLabel: col?.label,
      });
    }

    if (mappings.length === 0) {
      setError('Mapeie ao menos uma coluna DMED antes de salvar.');
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit({
        name: cleanName,
        companyId: companyId || null,
        sheetName: detected.sheetName,
        headerRow: detected.headerRow,
        dataStartRow,
        mappings,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar modelo.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="template-name">Nome do modelo</Label>
          <Input
            id="template-name"
            maxLength={TEMPLATE_NAME_MAX}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ex.: Planilha Clínica Nape"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="template-company">Empresa vinculada (opcional)</Label>
          <select
            id="template-company"
            className={SELECT_CLASS}
            value={companyId}
            onChange={(e) => setCompanyId(e.target.value)}
          >
            <option value="">Todas / Uso geral</option>
            {companies.map((company) => (
              <option key={company.id} value={company.id}>
                {company.nomeFantasia || company.razaoSocial} ({formatCnpj(company.cnpj)})
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="template-data-start-row">Linha inicial dos dados</Label>
          <Input
            id="template-data-start-row"
            type="number"
            min={1}
            value={dataStartRow}
            onChange={(e) => setDataStartRow(Number(e.target.value) || 1)}
          />
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-4">
        <h4 className="mb-3 text-sm font-semibold text-slate-900">
          Mapeamento De/Para das colunas ({detected.columns.length} detectadas)
        </h4>
        <div className="grid gap-3 md:grid-cols-2">
          {DMED_FIELDS.map((field) => {
            const selectId = `dmed-map-${field}`;
            return (
              <div key={field} className="space-y-1">
                <Label htmlFor={selectId}>{DMED_FIELD_LABELS[field]}</Label>
                <select
                  id={selectId}
                  className={SELECT_CLASS}
                  value={selectedByField[field] ?? ''}
                  onChange={(e) => handleFieldChange(field, e.target.value)}
                >
                  <option value="">— Não mapear —</option>
                  {detected.columns.map((col) => (
                    <option key={col.letter} value={col.letter}>
                      {col.letter} — {col.label}
                    </option>
                  ))}
                </select>
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex justify-end gap-2">
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel} disabled={submitting}>
            Cancelar
          </Button>
        )}
        <Button type="submit" disabled={submitting}>
          {submitting ? 'Salvando modelo...' : 'Salvar modelo'}
        </Button>
      </div>
    </form>
  );
}

interface PendingTemplateUpload {
  file: File;
  fileType: 'xlsx' | 'csv';
  buffer: ArrayBuffer;
  detected: DetectedTemplate;
  defaultName: string;
}

export type TemplatesPageProps = {
  userId: string;
  companies?: CompanyOption[];
  /** Lista que o app já tem em memória: aparece na hora, sem "Carregando...". */
  initialTemplates?: TemplateOption[];
  /** Recebe a lista recém-carregada, para o app não precisar buscar de novo. */
  onTemplatesChanged?: (templates?: TemplateOption[]) => void | Promise<void>;
};

export function TemplatesPage({
  userId,
  companies = [],
  initialTemplates,
  onTemplatesChanged,
}: TemplatesPageProps) {
  const [templates, setTemplates] = useState<TemplateOption[]>(initialTemplates ?? []);
  const [loading, setLoading] = useState(!initialTemplates);
  const hasInitialListRef = useRef(Boolean(initialTemplates));
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingTemplateUpload | null>(null);
  const [confirm, confirmDialog] = useConfirm();

  const loadList = useCallback(async (options?: { silent?: boolean }) => {
    if (!options?.silent) setLoading(true);
    setError(null);
    try {
      const items = await listTemplates();
      setTemplates(items);
      return items;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar modelos.');
      return undefined;
    } finally {
      setLoading(false);
    }
  }, []);

  // Com a lista do app já na tela, só confere se há novidades, sem piscar
  useEffect(() => {
    void loadList({ silent: hasInitialListRef.current });
  }, [loadList]);

  // O próximo passo provável é enviar um modelo: deixa o leitor de planilha pronto
  useEffect(() => prefetchWhenIdle(loadTemplateHeaders), []);

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;

    setError(null);
    try {
      const buffer = await file.arrayBuffer();
      const fileType: 'xlsx' | 'csv' = file.name.toLowerCase().endsWith('.csv') ? 'csv' : 'xlsx';
      assertSpreadsheetUpload(file.name, buffer, fileType);
      const { detectTemplateHeaders } = await loadTemplateHeaders();
      const detected = detectTemplateHeaders(buffer, fileType);
      const defaultName = file.name.replace(/\.(xlsx|csv)$/i, '');
      setPending({ file, fileType, buffer, detected, defaultName });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Não foi possível ler os cabeçalhos do arquivo.',
      );
    }
  };

  const redetectHeaders = async (sheetName?: string, headerRow?: number) => {
    if (!pending) return;
    setError(null);
    try {
      const { detectTemplateHeaders } = await loadTemplateHeaders();
      const detected = detectTemplateHeaders(
        pending.buffer,
        pending.fileType,
        sheetName,
        headerRow,
      );
      setPending({ ...pending, detected });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao reler cabeçalhos da planilha.');
    }
  };

  const handleSaveTemplate = async (payload: {
    name: string;
    companyId?: string | null;
    sheetName: string;
    headerRow: number;
    dataStartRow: number;
    mappings: ColumnMapping[];
  }) => {
    if (!pending) return;
    await uploadAndSaveTemplate({
      userId,
      name: payload.name,
      companyId: payload.companyId,
      file: pending.file,
      fileType: pending.fileType,
      sheetName: pending.fileType === 'xlsx' ? payload.sheetName : undefined,
      headerRow: payload.headerRow,
      dataStartRow: payload.dataStartRow,
      mappings: payload.mappings,
    });
    toast('Modelo salvo', { description: payload.name });
    setPending(null);
    const items = await loadList();
    await onTemplatesChanged?.(items);
  };

  const handleDelete = async (template: TemplateOption) => {
    const ok = await confirm({
      title: 'Excluir modelo?',
      description: `O modelo "${template.name}" e o arquivo dele saem da sua conta. Não dá para desfazer.`,
      confirmLabel: 'Excluir modelo',
      destructive: true,
    });
    if (!ok) return;
    setError(null);
    try {
      await deleteTemplate(template.id, template.storagePath);
      toast('Modelo excluído', { description: template.name });
      const items = await loadList();
      await onTemplatesChanged?.(items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao excluir modelo.');
    }
  };

  const companyNameById = new Map(
    companies.map((c) => [c.id, c.nomeFantasia || c.razaoSocial]),
  );

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        eyebrow="Cadastros"
        title="Modelos de planilha"
        description="Ensine ao DmedCheck em quais colunas da sua planilha vão CPF, nome e valores. O arquivo é lido no navegador."
      />
      <Card>
        <CardHeader>
          <CardTitle>Novo modelo de planilha</CardTitle>
          <CardDescription>
            Envie um arquivo .xlsx ou .csv para detectar cabeçalhos no navegador e mapear as colunas DMED.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <div>
            <label
              htmlFor="template-upload-input"
              className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-dashed border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-900 transition-colors hover:border-slate-400 hover:bg-slate-50 focus-within:ring-3 focus-within:ring-slate-900/15 pointer-coarse:py-3"
            >
              <UploadCloud className="h-4 w-4 text-slate-500" />
              <span>Selecionar arquivo .xlsx ou .csv</span>
              <input
                id="template-upload-input"
                type="file"
                accept=".xlsx,.csv"
                className="sr-only"
                onChange={handleFileChange}
              />
            </label>
          </div>

          {pending && (
            <div className="animate-rise-in space-y-4 rounded-lg border border-slate-200 bg-slate-50/50 p-4">
              <div className="flex flex-wrap items-end gap-4">
                <div className="flex items-center gap-2 text-sm font-medium text-slate-900">
                  <FileSpreadsheet className="h-4 w-4 text-slate-500" />
                  <span>{pending.file.name}</span>
                </div>

                {pending.fileType === 'xlsx' && pending.detected.sheetNames.length > 0 && (
                  <div className="space-y-1">
                    <Label htmlFor="template-sheet-select">Aba</Label>
                    <select
                      id="template-sheet-select"
                      className={SELECT_CLASS}
                      value={pending.detected.sheetName}
                      onChange={(e) =>
                        void redetectHeaders(e.target.value, pending.detected.headerRow)
                      }
                    >
                      {pending.detected.sheetNames.map((sheet) => (
                        <option key={sheet} value={sheet}>
                          {sheet}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="w-40 space-y-1">
                  <Label htmlFor="template-header-row">Linha do cabeçalho</Label>
                  <Input
                    id="template-header-row"
                    type="number"
                    min={1}
                    value={pending.detected.headerRow}
                    onChange={(e) => {
                      const nextRow = Math.max(1, Number(e.target.value) || 1);
                      void redetectHeaders(pending.detected.sheetName, nextRow);
                    }}
                  />
                </div>
              </div>

              <ColumnMapperForm
                key={`${pending.file.name}-${pending.file.lastModified}`}
                detected={pending.detected}
                initialName={pending.defaultName}
                companies={companies}
                onSubmit={handleSaveTemplate}
                onCancel={() => setPending(null)}
              />
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Modelos salvos</CardTitle>
          <CardDescription>
            Modelos globais e modelos personalizados disponíveis para exportação DMED.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <ListSkeleton label="Carregando modelos..." />
          ) : templates.length === 0 ? (
            <EmptyState
              icon={FileSpreadsheet}
              title="Nenhum modelo salvo"
              description="Envie uma planilha no quadro acima para criar o primeiro. Sem modelo, o DmedCheck usa o padrão embutido."
            />
          ) : (
            <div className="space-y-3">
              {templates.map((template) => (
                <div
                  key={template.id}
                  className="flex items-start justify-between gap-4 rounded-lg border border-slate-200 p-4 transition-colors hover:border-slate-300"
                >
                  <div className="min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium break-words text-slate-900">{template.name}</span>
                      <Badge variant="outline">{template.fileType.toUpperCase()}</Badge>
                      {template.isGlobal && <Badge variant="secondary">Global</Badge>}
                      {template.companyId && (
                        <Badge variant="outline">
                          {companyNameById.get(template.companyId) ?? 'Empresa vinculada'}
                        </Badge>
                      )}
                    </div>

                    <p className="text-xs text-slate-500">
                      {template.sheetName ? `Aba: ${template.sheetName} • ` : ''}
                      Cabeçalho: linha {template.headerRow} • Dados: linha {template.dataStartRow}
                    </p>

                    <div className="flex flex-wrap gap-1.5">
                      {template.mappings.map((m) => (
                        <Badge key={`${template.id}-${m.field}`} variant="outline">
                          {DMED_FIELD_LABELS[m.field]} → {m.columnLetter}
                        </Badge>
                      ))}
                    </div>
                  </div>

                  {!template.isGlobal && (
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Excluir modelo ${template.name}`}
                      className="shrink-0"
                      onClick={() => handleDelete(template)}
                    >
                      <Trash2 className="h-4 w-4 text-red-600" />
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
      {confirmDialog}
    </div>
  );
}
