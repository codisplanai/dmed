import { useState, type ChangeEvent, type DragEvent } from 'react';
import { FileSpreadsheet, Loader2, UploadCloud, X } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { selectClass } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { formatCnpj } from '@/engine/br';
import type { CompanyOption, TemplateConfig, TemplateOption } from '@/engine/types';
import { DEFAULT_TEMPLATE_CONFIG } from '@/export/defaultTemplate';
import { cn } from '@/lib/utils';

export interface UploadPanelProps {
  companies: CompanyOption[];
  selectedCompanyId: string;
  onCompanyChange: (companyId: string) => void;
  templates: TemplateOption[];
  selectedTemplateValue: string;
  onTemplateChange: (value: string) => void;
  localTemplateConfig: TemplateConfig | null;
  localTemplateError: string | null;
  onLocalTemplateFile: (file: File) => void | Promise<void>;
  onClearLocalTemplate: () => void;
  isProcessing: boolean;
  processError?: string | null;
  retainedFilesCount: number;
  onFilesSelected: (files: File[]) => void | Promise<void>;
}

const SELECT_CLASS = selectClass;

export function UploadPanel({
  companies,
  selectedCompanyId,
  onCompanyChange,
  templates,
  selectedTemplateValue,
  onTemplateChange,
  localTemplateConfig,
  localTemplateError,
  onLocalTemplateFile,
  onClearLocalTemplate,
  isProcessing,
  processError,
  retainedFilesCount,
  onFilesSelected,
}: UploadPanelProps) {
  const [isDragging, setIsDragging] = useState(false);
  const compact = retainedFilesCount > 0;

  const handleBatchInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files ? Array.from(event.target.files) : [];
    event.currentTarget.value = '';
    if (files.length > 0) {
      void onFilesSelected(files);
    }
  };

  const handleLocalTemplateChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.currentTarget.value = '';
    if (file) {
      void onLocalTemplateFile(file);
    }
  };

  const handleDragEnter = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(true);
  };

  const handleDragOver = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (!isDragging) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
    if (isProcessing) return;
    const files = Array.from(event.dataTransfer.files);
    if (files.length > 0) {
      void onFilesSelected(files);
    }
  };

  return (
    <Card>
      <CardHeader className="pb-4">
        <CardTitle>Enviar notas</CardTitle>
        <CardDescription>
          Escolha a empresa e o modelo de planilha e envie os XMLs das NFS-e ou um .zip.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        <div className="grid gap-4 md:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="company-select">Empresa</Label>
            <select
              id="company-select"
              className={SELECT_CLASS}
              value={selectedCompanyId}
              onChange={(e) => onCompanyChange(e.target.value)}
            >
              <option value="">Sem empresa selecionada (padrão)</option>
              {companies.map((company) => (
                <option key={company.id} value={company.id}>
                  {company.nomeFantasia || company.razaoSocial} ({formatCnpj(company.cnpj)})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="template-select">Modelo de planilha</Label>
            <select
              id="template-select"
              className={SELECT_CLASS}
              value={selectedTemplateValue}
              onChange={(e) => onTemplateChange(e.target.value)}
            >
              <option value="__default__">{DEFAULT_TEMPLATE_CONFIG.name} (embutido)</option>
              {localTemplateConfig && (
                <option value="__local__">{localTemplateConfig.name}</option>
              )}
              {templates.map((template) => (
                <option key={template.id} value={template.id}>
                  {template.name}
                  {template.isGlobal ? ' (global)' : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="local-template-input">Modelo local para esta sessão (.xlsx / .csv)</Label>
            <div className="flex items-center gap-2">
              <label
                htmlFor="local-template-input"
                className="inline-flex h-9 min-w-0 flex-1 cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 transition-colors hover:border-slate-400 hover:bg-slate-50 focus-within:ring-3 focus-within:ring-slate-900/15 pointer-coarse:h-11"
              >
                <FileSpreadsheet className="h-4 w-4 text-slate-500" />
                <span className="truncate">
                  {localTemplateConfig ? localTemplateConfig.name : 'Carregar modelo local'}
                </span>
                <input
                  id="local-template-input"
                  type="file"
                  accept=".xlsx,.csv"
                  className="sr-only"
                  onChange={handleLocalTemplateChange}
                />
              </label>

              {localTemplateConfig && (
                <Button
                  variant="outline"
                  size="icon"
                  aria-label="Remover modelo local"
                  title="Remover modelo local"
                  onClick={onClearLocalTemplate}
                >
                  <X className="h-4 w-4" />
                </Button>
              )}
            </div>
            {localTemplateConfig && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1 text-xs text-slate-600">
                <Badge variant="secondary">
                  Aba: {localTemplateConfig.sheetName ?? 'CSV'} | Linha cabeçalho: {localTemplateConfig.headerRow} |{' '}
                  {localTemplateConfig.mappings.length} colunas
                </Badge>
              </div>
            )}
          </div>
        </div>

        {localTemplateError && (
          <Alert variant="destructive">
            <AlertDescription>{localTemplateError}</AlertDescription>
          </Alert>
        )}

        {processError && (
          <Alert variant="destructive">
            <AlertDescription>{processError}</AlertDescription>
          </Alert>
        )}

        <label
          htmlFor="xml-upload-input"
          onDragEnter={handleDragEnter}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          aria-busy={isProcessing}
          className={cn(
            'group flex cursor-pointer items-center justify-center rounded-xl border-2 border-dashed text-center transition-[border-color,background-color] duration-150 focus-within:ring-3 focus-within:ring-slate-900/15',
            compact
              ? 'flex-col gap-1 px-4 py-3 sm:flex-row sm:gap-3'
              : 'flex-col gap-3 px-6 py-8 sm:py-10',
            isDragging
              ? 'border-slate-900 bg-slate-100'
              : 'border-slate-200 bg-slate-50/70 hover:border-slate-400 hover:bg-slate-50',
            isProcessing && 'pointer-events-none',
          )}
        >
          {!compact && (
            <span
              className={cn(
                'flex h-12 w-12 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-xs transition-transform duration-150',
                isDragging ? 'scale-110' : 'group-hover:-translate-y-0.5',
              )}
            >
              {isProcessing ? (
                <Loader2 className="h-5 w-5 animate-spin" strokeWidth={1.75} />
              ) : (
                <UploadCloud className="h-5 w-5" strokeWidth={1.75} />
              )}
            </span>
          )}
          {compact &&
            (isProcessing ? (
              <Loader2 className="hidden h-4 w-4 shrink-0 animate-spin text-slate-500 sm:block" />
            ) : (
              <UploadCloud className="hidden h-4 w-4 shrink-0 text-slate-500 sm:block" strokeWidth={1.5} />
            ))}
          <span className="space-y-1">
            <span className="block text-sm font-medium text-slate-900">
              {isProcessing ? (
                'Processando arquivos no navegador…'
              ) : isDragging ? (
                'Solte os arquivos para processar'
              ) : (
                <>
                  Arraste arquivos .xml ou .zip aqui ou{' '}
                  <span className="underline decoration-slate-300 underline-offset-4 group-hover:decoration-slate-900">
                    clique para selecionar
                  </span>
                </>
              )}
            </span>
            {!compact && (
              <span className="block text-xs text-slate-500">
                Layouts ABRASF e Padrão Nacional, inclusive vários XMLs dentro de um .zip
              </span>
            )}
          </span>
          {compact && (
            <span className="text-xs text-slate-500">
              {`${retainedFilesCount} arquivo${retainedFilesCount === 1 ? '' : 's'} em memória · enviar outro lote substitui o atual`}
            </span>
          )}
          <input
            id="xml-upload-input"
            type="file"
            multiple
            accept=".xml,.zip"
            disabled={isProcessing}
            className="sr-only"
            onChange={handleBatchInputChange}
          />
        </label>
      </CardContent>
    </Card>
  );
}
