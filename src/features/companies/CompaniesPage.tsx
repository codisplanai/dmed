import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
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
import { Input } from '@/components/ui/input';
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

const SELECT_CLASS =
  'flex h-9 w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-1';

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
    setDialogOpen(false);
    setEditing(null);
    const items = await loadList();
    await onCompaniesChanged?.(items);
  };

  const handleDelete = async (company: CompanyRecord) => {
    if (
      !window.confirm(
        `Excluir a empresa "${company.nomeFantasia || company.razaoSocial}" (${formatCnpj(company.cnpj)})?`,
      )
    ) {
      return;
    }
    setError(null);
    try {
      await deleteCompany(company.id);
      const items = await loadList();
      await onCompaniesChanged?.(items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao excluir empresa.');
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-4 space-y-0">
        <div>
          <CardTitle>Empresas</CardTitle>
          <CardDescription>
            Cadastro opcional de empresas prestadoras para seleção rápida nos lotes DMED.
          </CardDescription>
        </div>

        <Button
          onClick={() => {
            setEditing(null);
            setDialogOpen(true);
          }}
        >
          <Plus className="h-4 w-4" />
          Nova empresa
        </Button>
      </CardHeader>

      <CardContent className="space-y-4">
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {loading ? (
          <p className="py-6 text-center text-sm text-slate-500">Carregando empresas...</p>
        ) : companies.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-200 py-8 text-center text-sm text-slate-500">
            Nenhuma empresa cadastrada ainda. Clique em &ldquo;Nova empresa&rdquo; para adicionar.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 font-medium">CNPJ</th>
                  <th className="px-4 py-2.5 font-medium">Razão Social / Fantasia</th>
                  <th className="px-4 py-2.5 font-medium">Município / UF</th>
                  <th className="px-4 py-2.5 font-medium">Padrão XML</th>
                  <th className="px-4 py-2.5 text-right font-medium">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {companies.map((company) => (
                  <tr key={company.id} className="hover:bg-slate-50/70">
                    <td className="whitespace-nowrap px-4 py-2.5 font-mono text-xs text-slate-700">
                      {formatCnpj(company.cnpj)}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-slate-900">{company.razaoSocial}</div>
                      {company.nomeFantasia && (
                        <div className="text-xs text-slate-500">{company.nomeFantasia}</div>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">
                      {[company.municipio, company.uf].filter(Boolean).join(' / ') || '—'}
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge variant="secondary">{PADRAO_LABELS[company.padraoXml]}</Badge>
                      {company.settings?.dividirMultiplosDependentes && (
                        <Badge variant="outline" className="ml-1">Rateio de dependentes</Badge>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right">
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
  );
}
