import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Building2, Pencil, Plus, Trash2 } from 'lucide-react';
import { useConfirm } from '@/components/ConfirmDialog';
import { PageHeader } from '@/components/PageHeader';
import { toast } from '@/lib/toast';
import { EmptyState, ListSkeleton } from '@/components/StateViews';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input, selectClass } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { normalizeDmedDeclarante, type DmedDeclarante } from '@/dmed/declarante';
import { digitsOnly, formatCnpj, isValidCnpj, isValidCpf } from '@/engine/br';
import { normalizeParserSettings } from '@/engine/settings';
import {
  deleteCompany,
  listCompanies,
  upsertCompany,
  COMPANY_TEXT_LIMITS,
  type CompanyInput,
  type CompanyRecord,
  type PadraoXml,
} from '@/features/companies/companiesApi';

const PADRAO_LABELS: Record<PadraoXml, string> = {
  auto: 'Automático',
  abrasf_1: 'ABRASF 1.0',
  abrasf_2: 'ABRASF 2.x',
  nacional: 'Padrão Nacional',
};

const SELECT_CLASS = selectClass;

function maskCnpjInput(raw: string): string {
  const d = digitsOnly(raw).slice(0, 14);
  if (d.length <= 2) return d;
  if (d.length <= 5) return `${d.slice(0, 2)}.${d.slice(2)}`;
  if (d.length <= 8) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5)}`;
  if (d.length <= 12) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8)}`;
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
}

export type CompanyFormProps = {
  initial?: Partial<CompanyInput>;
  onSubmit: (data: CompanyInput) => Promise<void> | void;
  onCancel?: () => void;
};

export function CompanyForm({ initial, onSubmit, onCancel }: CompanyFormProps) {
  const [cnpj, setCnpj] = useState(() => (initial?.cnpj ? maskCnpjInput(initial.cnpj) : ''));
  const [razaoSocial, setRazaoSocial] = useState(initial?.razaoSocial ?? '');
  const [nomeFantasia, setNomeFantasia] = useState(initial?.nomeFantasia ?? '');
  const [municipio, setMunicipio] = useState(initial?.municipio ?? '');
  const [uf, setUf] = useState(initial?.uf ?? '');
  const [padraoXml, setPadraoXml] = useState<PadraoXml>(initial?.padraoXml ?? 'auto');
  const initialSettings = normalizeParserSettings(initial?.settings);
  const [dividirMultiplosDependentes, setDividirMultiplosDependentes] = useState(
    initialSettings.dividirMultiplosDependentes,
  );
  const [dmed, setDmed] = useState<DmedDeclarante>(() => normalizeDmedDeclarante(initial?.dmedDeclarante));
  const setDmedField = (key: keyof DmedDeclarante, value: string) =>
    setDmed((prev) => ({ ...prev, [key]: value }));
  const [cnpjError, setCnpjError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setCnpjError(null);
    setFormError(null);

    const normalizedCnpj = digitsOnly(cnpj);
    if (!isValidCnpj(normalizedCnpj)) {
      setCnpjError('CNPJ inválido. Informe os 14 dígitos de um CNPJ válido.');
      return;
    }

    const cleanRazao = razaoSocial.trim();
    if (!cleanRazao) {
      setFormError('Razão Social é obrigatória.');
      return;
    }

    const cleanUf = uf.trim().toUpperCase();
    if (cleanUf && cleanUf.length !== 2) {
      setFormError('UF deve conter 2 letras (ex.: SP).');
      return;
    }

    const dmedClean = normalizeDmedDeclarante(dmed);
    for (const [key, label] of [
      ['cpfResponsavelCnpj', 'CPF do responsável legal da empresa'],
      ['respoCpf', 'CPF de quem preenche a Dmed'],
    ] as const) {
      const value = dmedClean[key];
      if (value && !isValidCpf(value)) {
        setFormError(`${label} inválido.`);
        return;
      }
    }

    setSubmitting(true);
    try {
      await onSubmit({
        ...(initial?.id ? { id: initial.id } : {}),
        cnpj: normalizedCnpj,
        razaoSocial: cleanRazao,
        nomeFantasia: nomeFantasia.trim() || undefined,
        municipio: municipio.trim() || undefined,
        uf: cleanUf || undefined,
        padraoXml,
        settings: { ...initialSettings, dividirMultiplosDependentes },
        dmedDeclarante: dmedClean,
      });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Falha ao salvar empresa.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {formError && (
        <Alert variant="destructive">
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      )}

      <div className="space-y-1.5">
        <Label htmlFor="company-cnpj">CNPJ</Label>
        <Input
          id="company-cnpj"
          value={cnpj}
          onChange={(e) => {
            setCnpj(maskCnpjInput(e.target.value));
            if (cnpjError) setCnpjError(null);
          }}
          placeholder="00.000.000/0000-00"
          inputMode="numeric"
        />
        {cnpjError && (
          <p className="text-xs font-medium text-red-600" role="alert">
            {cnpjError}
          </p>
        )}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="company-razao">Razão Social</Label>
        <Input
          id="company-razao"
          maxLength={COMPANY_TEXT_LIMITS.razaoSocial}
          value={razaoSocial}
          onChange={(e) => setRazaoSocial(e.target.value)}
          placeholder="Clínica Médica Exemplo Ltda"
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="company-fantasia">Nome Fantasia</Label>
        <Input
          id="company-fantasia"
          maxLength={COMPANY_TEXT_LIMITS.nomeFantasia}
          value={nomeFantasia}
          onChange={(e) => setNomeFantasia(e.target.value)}
          placeholder="Opcional"
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="company-municipio">Município</Label>
          <Input
            id="company-municipio"
            maxLength={COMPANY_TEXT_LIMITS.municipio}
            value={municipio}
            onChange={(e) => setMunicipio(e.target.value)}
            placeholder="Opcional"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="company-uf">UF</Label>
          <Input
            id="company-uf"
            value={uf}
            maxLength={2}
            onChange={(e) =>
              setUf(
                e.target.value
                  .replace(/[^a-zA-Z]/g, '')
                  .toUpperCase()
                  .slice(0, 2),
              )
            }
            placeholder="SP"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="company-padrao">Padrão XML</Label>
        <select
          id="company-padrao"
          className={SELECT_CLASS}
          value={padraoXml}
          onChange={(e) => setPadraoXml(e.target.value as PadraoXml)}
        >
          {(Object.keys(PADRAO_LABELS) as PadraoXml[]).map((key) => (
            <option key={key} value={key}>
              {PADRAO_LABELS[key]}
            </option>
          ))}
        </select>
      </div>

      <fieldset className="space-y-2 rounded-md border p-3">
        <legend className="px-1 text-sm font-medium">Regras do parser</legend>
        <label className="flex items-start gap-2 text-sm" htmlFor="company-dividir-dependentes">
          <input
            id="company-dividir-dependentes"
            type="checkbox"
            className="mt-0.5 h-4 w-4"
            checked={dividirMultiplosDependentes}
            onChange={(e) => setDividirMultiplosDependentes(e.target.checked)}
          />
          <span>
            Dividir o valor da nota entre múltiplos dependentes
            <span className="block text-xs text-slate-500">
              Mesmo serviço (ex.: vacina pneumo): divide o total igualmente. Serviços diferentes:
              não preenche valores e marca &quot;Consultar emitente&quot;. Desligado: comportamento
              original.
            </span>
          </span>
        </label>
      </fieldset>

      <fieldset className="space-y-3 rounded-md border p-3">
        <legend className="px-1 text-sm font-medium">Dados para o arquivo da Dmed (.txt)</legend>
        <p className="text-xs text-slate-500">
          Opcional. Preenche automaticamente a tela &quot;Gerar Dmed (.txt)&quot;.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <DmedInput id="company-dmed-cnes" label="CNES" value={dmed.cnes} onChange={(v) => setDmedField('cnes', v)} maxLength={7} numeric />
          <DmedInput id="company-dmed-cpf-resp" label="CPF do responsável legal da empresa" value={dmed.cpfResponsavelCnpj} onChange={(v) => setDmedField('cpfResponsavelCnpj', v)} maxLength={14} numeric />
          <DmedInput id="company-dmed-respo-cpf" label="CPF de quem preenche a Dmed" value={dmed.respoCpf} onChange={(v) => setDmedField('respoCpf', v)} maxLength={14} numeric />
          <DmedInput id="company-dmed-respo-nome" label="Nome de quem preenche" value={dmed.respoNome} onChange={(v) => setDmedField('respoNome', v)} maxLength={60} />
        </div>
        <div className="grid gap-3 sm:grid-cols-4">
          <DmedInput id="company-dmed-ddd" label="DDD" value={dmed.respoDdd} onChange={(v) => setDmedField('respoDdd', v)} maxLength={2} numeric />
          <DmedInput id="company-dmed-telefone" label="Telefone" value={dmed.respoTelefone} onChange={(v) => setDmedField('respoTelefone', v)} maxLength={10} numeric />
          <DmedInput id="company-dmed-ramal" label="Ramal" value={dmed.respoRamal} onChange={(v) => setDmedField('respoRamal', v)} maxLength={6} numeric />
          <DmedInput id="company-dmed-fax" label="Fax" value={dmed.respoFax} onChange={(v) => setDmedField('respoFax', v)} maxLength={10} numeric />
        </div>
        <DmedInput id="company-dmed-email" label="E-mail de quem preenche" value={dmed.respoEmail} onChange={(v) => setDmedField('respoEmail', v)} maxLength={50} />
      </fieldset>

      <div className="flex justify-end gap-2 pt-2">
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel} disabled={submitting}>
            Cancelar
          </Button>
        )}
        <Button type="submit" disabled={submitting}>
          {submitting ? 'Salvando...' : 'Salvar empresa'}
        </Button>
      </div>
    </form>
  );
}

function DmedInput({
  id,
  label,
  value,
  onChange,
  maxLength,
  numeric,
}: {
  id: string;
  label: string;
  value: string | undefined;
  onChange: (value: string) => void;
  maxLength: number;
  numeric?: boolean;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        value={value ?? ''}
        maxLength={maxLength}
        inputMode={numeric ? 'numeric' : undefined}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

export type CompaniesPageProps = {
  /** Lista que o app já tem em memória: aparece na hora, sem "Carregando...". */
  initialCompanies?: CompanyRecord[];
  /** Recebe a lista recém-carregada, para o app não precisar buscar de novo. */
  onCompaniesChanged?: (companies?: CompanyRecord[]) => void | Promise<void>;
};

export function CompaniesPage({ initialCompanies, onCompaniesChanged }: CompaniesPageProps) {
  const [companies, setCompanies] = useState<CompanyRecord[]>(initialCompanies ?? []);
  const [loading, setLoading] = useState(!initialCompanies);
  const hasInitialListRef = useRef(Boolean(initialCompanies));
  const [error, setError] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<CompanyRecord | null>(null);
  const [confirm, confirmDialog] = useConfirm();

  const loadList = useCallback(async (options?: { silent?: boolean }) => {
    if (!options?.silent) setLoading(true);
    setError(null);
    try {
      const items = await listCompanies();
      setCompanies(items);
      return items;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar empresas.');
      return undefined;
    } finally {
      setLoading(false);
    }
  }, []);

  // Com a lista do app já na tela, só confere se há novidades, sem piscar
  useEffect(() => {
    void loadList({ silent: hasInitialListRef.current });
  }, [loadList]);

  const handleSave = async (data: CompanyInput) => {
    await upsertCompany(data);
    toast(data.id ? 'Empresa atualizada' : 'Empresa cadastrada', { description: data.razaoSocial });
    setDialogOpen(false);
    setEditing(null);
    const items = await loadList();
    await onCompaniesChanged?.(items);
  };

  const handleDelete = async (company: CompanyRecord) => {
    const ok = await confirm({
      title: 'Excluir empresa?',
      description: `"${company.nomeFantasia || company.razaoSocial}" (${formatCnpj(company.cnpj)}) sai do cadastro. Não dá para desfazer.`,
      confirmLabel: 'Excluir empresa',
      destructive: true,
    });
    if (!ok) return;
    setError(null);
    try {
      await deleteCompany(company.id);
      toast('Empresa excluída', { description: company.razaoSocial });
      const items = await loadList();
      await onCompaniesChanged?.(items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao excluir empresa.');
    }
  };

  const openNew = () => {
    setEditing(null);
    setDialogOpen(true);
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        eyebrow="Cadastros"
        title="Empresas"
        description="Cadastro opcional das prestadoras de serviço de saúde, para escolher rápido nos lotes e preencher a Dmed."
        aside={
          <Button onClick={openNew}>
            <Plus className="h-4 w-4" />
            Nova empresa
          </Button>
        }
      />
      <Card>
        <CardHeader className="pb-4">
          <CardTitle>Empresas cadastradas</CardTitle>
          {!loading && companies.length > 0 && (
            <CardDescription>
              {companies.length} empresa{companies.length === 1 ? '' : 's'}
            </CardDescription>
          )}
        </CardHeader>

        <CardContent className="space-y-4">
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          {loading ? (
            <ListSkeleton label="Carregando empresas..." />
          ) : companies.length === 0 ? (
            <EmptyState
              icon={Building2}
              title="Nenhuma empresa cadastrada ainda"
              description="Cadastre a clínica para escolhê-la nos lotes e já preencher os dados do declarante da Dmed."
              action={
                <Button variant="outline" size="sm" onClick={openNew}>
                  <Plus className="h-4 w-4" />
                  Cadastrar a primeira empresa
                </Button>
              }
            />
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full border-collapse text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="hidden px-4 py-2.5 font-medium sm:table-cell">CNPJ</th>
                    <th className="px-4 py-2.5 font-medium">Razão Social / Fantasia</th>
                    <th className="hidden px-4 py-2.5 font-medium md:table-cell">Município / UF</th>
                    <th className="hidden px-4 py-2.5 font-medium md:table-cell">Padrão XML</th>
                    <th className="px-4 py-2.5 text-right font-medium">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {companies.map((company) => (
                    <tr key={company.id} className="transition-colors hover:bg-slate-50/70">
                      <td className="hidden whitespace-nowrap px-4 py-2.5 font-mono text-xs text-slate-700 sm:table-cell">
                        {formatCnpj(company.cnpj)}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-slate-900">{company.razaoSocial}</div>
                        {company.nomeFantasia && (
                          <div className="text-xs text-slate-500">{company.nomeFantasia}</div>
                        )}
                        {/* Narrow screens: the hidden columns, condensed under the name */}
                        <div className="mt-1 space-y-0.5 text-xs text-slate-500 md:hidden" aria-hidden="true">
                          <div className="font-mono sm:hidden">{formatCnpj(company.cnpj)}</div>
                          <div>
                            {[company.municipio, company.uf].filter(Boolean).join(' / ') || 'Sem município'}
                            {' · '}
                            {PADRAO_LABELS[company.padraoXml]}
                            {company.settings?.dividirMultiplosDependentes ? ' · Rateio de dependentes' : ''}
                          </div>
                        </div>
                      </td>
                      <td className="hidden px-4 py-2.5 text-slate-600 md:table-cell">
                        {[company.municipio, company.uf].filter(Boolean).join(' / ') || '—'}
                      </td>
                      <td className="hidden px-4 py-2.5 md:table-cell">
                        <Badge variant="secondary">{PADRAO_LABELS[company.padraoXml]}</Badge>
                        {company.settings?.dividirMultiplosDependentes && (
                          <Badge variant="outline" className="ml-1">Rateio de dependentes</Badge>
                        )}
                      </td>
                      <td className="px-2 py-2.5 text-right sm:px-4">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Editar ${company.razaoSocial}`}
                            onClick={() => {
                              setEditing(company);
                              setDialogOpen(true);
                            }}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Excluir ${company.razaoSocial}`}
                            onClick={() => handleDelete(company)}
                          >
                            <Trash2 className="h-4 w-4 text-red-600" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>

        <Dialog
          open={dialogOpen}
          onOpenChange={(open) => {
            setDialogOpen(open);
            if (!open) setEditing(null);
          }}
        >
          <DialogContent className="max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{editing ? 'Editar empresa' : 'Nova empresa'}</DialogTitle>
              <DialogDescription>
                Informe os dados da clínica ou prestadora de serviços médicos.
              </DialogDescription>
            </DialogHeader>
            <CompanyForm
              key={editing?.id ?? 'new'}
              initial={editing ?? undefined}
              onSubmit={handleSave}
              onCancel={() => {
                setDialogOpen(false);
                setEditing(null);
              }}
            />
          </DialogContent>
        </Dialog>
      </Card>
      {confirmDialog}
    </div>
  );
}
