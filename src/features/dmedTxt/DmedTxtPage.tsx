import { useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Loader2, XCircle } from 'lucide-react';
import { PageHeader } from '@/components/PageHeader';
import { toast } from '@/lib/toast';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, selectClass } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { formatBrl, formatCnpj, formatCpf } from '@/engine/br';
import type { CompanyOption, TemplateConfig, TemplateOption } from '@/engine/types';
import { DEFAULT_TEMPLATE_CONFIG } from '@/export/defaultTemplate';
import { triggerBrowserDownload } from '@/export/download';
import {
  anoCalendarioSugerido,
  anosCalendarioAceitos,
  dmedTxtFilename,
  encodeDmedTxt,
  gerarDmedTxt,
  PGD_DMED_PUBLICADO,
} from '@/dmed/txt';
import type { DeclaracaoInfo, DmedIssue, DmedTxtResult, SheetReadResult } from '@/dmed/types';
import { assertSpreadsheetUpload } from '@/lib/fileGuards';
import { loadSheetReader, prefetchWhenIdle } from '@/lib/lazyModules';
import { normalizeDmedDeclarante, sameDmedDeclarante, type DmedDeclarante } from '@/dmed/declarante';

export type DmedTxtPageProps = {
  companies?: CompanyOption[];
  templates?: TemplateOption[];
  /** Grava no cadastro da empresa os dados do declarante/responsável (só com sessão na nuvem). */
  onSaveDeclarante?: (companyId: string, declarante: DmedDeclarante) => Promise<void>;
};

const SELECT_CLASS = selectClass;

type FormState = {
  anoReferencia: string;
  anoCalendario: string;
  retificadora: boolean;
  numeroRecibo: string;
  situacaoEspecial: boolean;
  dataEvento: string;
  cnpj: string;
  nomeEmpresarial: string;
  cnes: string;
  cpfResponsavelCnpj: string;
  respoCpf: string;
  respoNome: string;
  respoDdd: string;
  respoTelefone: string;
  respoRamal: string;
  respoFax: string;
  respoEmail: string;
};

/** Programas PGD Dmed que dá para escolher: o último publicado até o do ano que vem. */
function anosReferenciaDisponiveis(today: Date = new Date()): number[] {
  const out: number[] = [];
  for (let y = PGD_DMED_PUBLICADO; y <= Math.max(PGD_DMED_PUBLICADO, today.getFullYear() + 1); y++) out.push(y);
  return out;
}

function range(min: number, max: number): number[] {
  const out: number[] = [];
  for (let y = max; y >= min; y--) out.push(y);
  return out;
}

function emptyForm(): FormState {
  const ac = anoCalendarioSugerido();
  const refs = anosReferenciaDisponiveis();
  const ref = Math.min(Math.max(ac + 1, refs[0]), refs[refs.length - 1]);
  return {
    anoReferencia: String(ref),
    anoCalendario: String(Math.min(ac, anosCalendarioAceitos(ref, false).max)),
    retificadora: false,
    numeroRecibo: '',
    situacaoEspecial: false,
    dataEvento: '',
    cnpj: '',
    nomeEmpresarial: '',
    cnes: '',
    cpfResponsavelCnpj: '',
    respoCpf: '',
    respoNome: '',
    respoDdd: '',
    respoTelefone: '',
    respoRamal: '',
    respoFax: '',
    respoEmail: '',
  };
}

function toInfo(f: FormState): DeclaracaoInfo {
  return {
    anoCalendario: Number(f.anoCalendario),
    anoReferencia: Number(f.anoReferencia),
    retificadora: f.retificadora,
    numeroRecibo: f.numeroRecibo || undefined,
    situacaoEspecial: f.situacaoEspecial,
    dataEvento: f.dataEvento || undefined,
    cnpj: f.cnpj,
    nomeEmpresarial: f.nomeEmpresarial,
    cnes: f.cnes || undefined,
    cpfResponsavelCnpj: f.cpfResponsavelCnpj,
    respoCpf: f.respoCpf,
    respoNome: f.respoNome,
    respoDdd: f.respoDdd,
    respoTelefone: f.respoTelefone,
    respoRamal: f.respoRamal || undefined,
    respoFax: f.respoFax || undefined,
    respoEmail: f.respoEmail || undefined,
  };
}

const FIELD_LABELS: Partial<Record<keyof DeclaracaoInfo, string>> = {
  anoCalendario: 'Ano-calendário',
  anoReferencia: 'Programa da Receita',
  numeroRecibo: 'Número do recibo',
  dataEvento: 'Data do evento',
  cnpj: 'CNPJ',
  nomeEmpresarial: 'Nome empresarial',
  cnes: 'CNES',
  cpfResponsavelCnpj: 'CPF do responsável perante o CNPJ',
  respoCpf: 'CPF do responsável pelo preenchimento',
  respoNome: 'Nome do responsável pelo preenchimento',
  respoDdd: 'DDD',
  respoTelefone: 'Telefone',
  respoRamal: 'Ramal',
  respoFax: 'Fax',
  respoEmail: 'E-mail',
};

function issueLabel(issue: DmedIssue): string {
  if (issue.linha) return `Linha ${issue.linha}: ${issue.mensagem}`;
  return issue.mensagem;
}

function declaranteFromForm(f: FormState): DmedDeclarante {
  return normalizeDmedDeclarante({
    cnes: f.cnes,
    cpfResponsavelCnpj: f.cpfResponsavelCnpj,
    respoCpf: f.respoCpf,
    respoNome: f.respoNome,
    respoDdd: f.respoDdd,
    respoTelefone: f.respoTelefone,
    respoRamal: f.respoRamal,
    respoFax: f.respoFax,
    respoEmail: f.respoEmail,
  });
}

/** Card title with the step number, so the page reads as a short sequence. */
function StepTitle({ step, children }: { step: number; children: ReactNode }) {
  return (
    <CardTitle className="flex items-center gap-2.5">
      <span
        aria-hidden="true"
        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-900 font-mono text-xs font-medium text-white"
      >
        {step}
      </span>
      {children}
    </CardTitle>
  );
}

const CHECKBOX_CLASS = 'h-4 w-4 shrink-0 cursor-pointer accent-slate-900';

export function DmedTxtPage({ companies = [], templates = [], onSaveDeclarante }: DmedTxtPageProps) {
  const [companyId, setCompanyId] = useState('');
  const [templateValue, setTemplateValue] = useState('__default__');
  const [file, setFile] = useState<{ name: string; buffer: ArrayBuffer } | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [sheet, setSheet] = useState<SheetReadResult | null>(null);
  const [result, setResult] = useState<DmedTxtResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [saveState, setSaveState] = useState<{ status: 'idle' | 'saving' | 'saved' } | { status: 'error'; message: string }>({ status: 'idle' });

  const company = useMemo(() => companies.find((c) => c.id === companyId), [companies, companyId]);
  const resultRef = useRef<HTMLDivElement>(null);

  const templateOptions = useMemo(
    () => templates.filter((t) => !companyId || !t.companyId || t.companyId === companyId),
    [templates, companyId],
  );

  const templateConfig: TemplateConfig = useMemo(
    () => templates.find((t) => t.id === templateValue) ?? DEFAULT_TEMPLATE_CONFIG,
    [templates, templateValue],
  );

  // Ao escolher a empresa: puxa do cadastro CNPJ, razão social, dados da Dmed e o modelo dela.
  useEffect(() => {
    if (!company) return;
    const saved = normalizeDmedDeclarante(company.dmedDeclarante);
    setSaveState({ status: 'idle' });
    setForm((prev) => ({
      ...prev,
      cnes: '',
      cpfResponsavelCnpj: '',
      respoCpf: '',
      respoNome: '',
      respoDdd: '',
      respoTelefone: '',
      respoRamal: '',
      respoFax: '',
      respoEmail: '',
      ...saved,
      cnpj: formatCnpj(company.cnpj),
      nomeEmpresarial: company.razaoSocial,
    }));
    const companyTemplate = templates.find((t) => t.companyId === company.id);
    if (companyTemplate) setTemplateValue(companyTemplate.id);
  }, [company, templates]);

  // O próximo passo é enviar a planilha corrigida: deixa o leitor pronto
  useEffect(() => prefetchWhenIdle(loadSheetReader), []);

  // Mudou a planilha ou o modelo: a leitura anterior não vale mais.
  useEffect(() => {
    setSheet(null);
    setResult(null);
  }, [file, templateConfig]);

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setResult(null);
    setSaveState({ status: 'idle' });
  };

  const declaranteChanged =
    Boolean(company) && !sameDmedDeclarante(declaranteFromForm(form), company?.dmedDeclarante);

  const handleSaveDeclarante = async () => {
    if (!company || !onSaveDeclarante) return;
    setSaveState({ status: 'saving' });
    try {
      await onSaveDeclarante(company.id, declaranteFromForm(form));
      setSaveState({ status: 'saved' });
    } catch (err) {
      setSaveState({ status: 'error', message: err instanceof Error ? err.message : 'Falha ao salvar no cadastro.' });
    }
  };

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const picked = event.target.files?.[0];
    event.currentTarget.value = '';
    if (!picked) return;
    setFileError(null);
    try {
      if (!/\.xlsx$/i.test(picked.name)) {
        throw new Error('Envie a planilha em .xlsx (a mesma que o DmedCheck exportou, já corrigida).');
      }
      const buffer = await picked.arrayBuffer();
      assertSpreadsheetUpload(picked.name, buffer, 'xlsx');
      setFile({ name: picked.name, buffer });
    } catch (err) {
      setFile(null);
      setFileError(err instanceof Error ? err.message : 'Não foi possível abrir o arquivo.');
    }
  };

  const handleValidate = async () => {
    if (!file) return;
    setBusy(true);
    setFileError(null);
    try {
      const info = toInfo(form);
      const read =
        sheet ??
        (await (await loadSheetReader()).readCorrectedSheet(file.buffer, templateConfig, info.anoCalendario));
      setSheet(read);
      const generated = gerarDmedTxt(read.entries, info, { totalPlanilhaCents: read.totalPlanilhaCents });
      setResult({ ...generated, issues: [...read.issues, ...generated.issues], txt: read.issues.some((i) => i.nivel === 'erro') ? undefined : generated.txt });
      // Bring the buttons and the outcome into view: on long forms they sit below the fold
      window.requestAnimationFrame(() => {
        const el = resultRef.current;
        if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    } catch (err) {
      setResult(null);
      setFileError(err instanceof Error ? err.message : 'Falha ao ler a planilha.');
    } finally {
      setBusy(false);
    }
  };

  const handleDownload = () => {
    if (!result?.txt) return;
    const filename = dmedTxtFilename(toInfo(form));
    triggerBrowserDownload(encodeDmedTxt(result.txt), filename, 'text/plain;charset=iso-8859-1');
    toast('Arquivo da Dmed baixado', { description: `${filename} · importe no PGD Dmed` });
  };

  const erros = result?.issues.filter((i) => i.nivel === 'erro') ?? [];
  const avisos = result?.issues.filter((i) => i.nivel === 'aviso') ?? [];

  const field = (key: keyof FormState & keyof DeclaracaoInfo, props: { placeholder?: string; inputMode?: 'numeric' | 'email' | 'text'; maxLength?: number; optional?: boolean } = {}) => (
    <div className="space-y-1.5">
      <Label htmlFor={`dmed-${key}`}>
        {FIELD_LABELS[key]}
        {props.optional && <span className="ml-1 font-normal text-slate-400">(opcional)</span>}
      </Label>
      <Input
        id={`dmed-${key}`}
        value={form[key] as string}
        placeholder={props.placeholder}
        inputMode={props.inputMode}
        maxLength={props.maxLength}
        onChange={(e) => update(key, e.target.value as never)}
        aria-invalid={erros.some((i) => i.campo === key) || undefined}
      />
    </div>
  );

  return (
    <div className="mx-auto max-w-5xl space-y-5 sm:space-y-6">
      <PageHeader
        eyebrow="Etapa 2 de 2 · Arquivo para a Receita"
        title="Gerar Dmed (.txt)"
        description="Envie a planilha já corrigida. O DmedCheck confere CPFs, valores e totais e gera o arquivo para importar no programa da Dmed da Receita (PGD Dmed). A planilha não sai do navegador."
      />
      <Card>
        <CardHeader className="pb-4">
          <StepTitle step={1}>Planilha corrigida</StepTitle>
          <CardDescription>Escolha a empresa, o modelo e a planilha que voltou corrigida dos emitentes.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid items-end gap-4 md:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="dmed-company">Empresa</Label>
              <select id="dmed-company" className={SELECT_CLASS} value={companyId} onChange={(e) => setCompanyId(e.target.value)}>
                <option value="">Sem empresa selecionada</option>
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nomeFantasia || c.razaoSocial} — {formatCnpj(c.cnpj)}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dmed-template">Modelo da planilha</Label>
              <select id="dmed-template" className={SELECT_CLASS} value={templateValue} onChange={(e) => setTemplateValue(e.target.value)}>
                <option value="__default__">{DEFAULT_TEMPLATE_CONFIG.name} (embutido)</option>
                {templateOptions.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dmed-file">Planilha corrigida (.xlsx)</Label>
              <label
                htmlFor="dmed-file"
                className={
                  file
                    ? 'flex h-9 cursor-pointer items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 text-sm font-medium text-emerald-700 transition-colors hover:border-emerald-500 pointer-coarse:h-11'
                    : 'flex h-9 cursor-pointer items-center gap-2 rounded-md border border-dashed border-slate-300 bg-white px-3 text-sm text-slate-600 transition-colors hover:border-slate-400 hover:bg-slate-50 pointer-coarse:h-11'
                }
                title={file ? `${file.name}. Clique para trocar` : undefined}
              >
                {file ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                ) : (
                  <FileSpreadsheet className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                )}
                <span className="truncate">{file ? file.name : 'Escolher arquivo'}</span>
                <input id="dmed-file" type="file" accept=".xlsx" className="sr-only" onChange={(e) => void handleFile(e)} />
              </label>
            </div>
          </div>
          {fileError && (
            <Alert variant="destructive">
              <AlertDescription>{fileError}</AlertDescription>
            </Alert>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-4">
          <StepTitle step={2}>Declaração</StepTitle>
          <CardDescription>
            Dados que não estão na planilha. Ao escolher a empresa, vêm do cadastro dela (menu Empresas).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="dmed-anoReferencia">Programa da Receita</Label>
              <select
                id="dmed-anoReferencia"
                className={SELECT_CLASS}
                value={form.anoReferencia}
                onChange={(e) => {
                  const ref = Number(e.target.value);
                  const { min, max } = anosCalendarioAceitos(ref, form.situacaoEspecial);
                  const ac = Math.min(Math.max(Number(form.anoCalendario), min), max);
                  update('anoReferencia', e.target.value);
                  update('anoCalendario', String(ac));
                }}
              >
                {anosReferenciaDisponiveis().map((y) => (
                  <option key={y} value={y}>
                    PGD Dmed {y}
                    {y > PGD_DMED_PUBLICADO ? ' (ainda não publicado)' : ''}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dmed-anoCalendario">Ano-calendário</Label>
              <select
                id="dmed-anoCalendario"
                className={SELECT_CLASS}
                value={form.anoCalendario}
                onChange={(e) => update('anoCalendario', e.target.value)}
              >
                {range(
                  anosCalendarioAceitos(Number(form.anoReferencia), form.situacaoEspecial).min,
                  anosCalendarioAceitos(Number(form.anoReferencia), form.situacaoEspecial).max,
                ).map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap gap-x-5 gap-y-1 sm:col-span-2 lg:col-span-1 lg:flex-col">
              <div className="flex items-center gap-2 py-1 pointer-coarse:py-2">
                <input
                  id="dmed-retificadora"
                  type="checkbox"
                  className={CHECKBOX_CLASS}
                  checked={form.retificadora}
                  onChange={(e) => update('retificadora', e.target.checked)}
                />
                <Label htmlFor="dmed-retificadora" className="cursor-pointer">Retificadora</Label>
              </div>
              <div className="flex items-center gap-2 py-1 pointer-coarse:py-2">
              <input
                id="dmed-situacao"
                type="checkbox"
                className={CHECKBOX_CLASS}
                checked={form.situacaoEspecial}
                onChange={(e) => {
                  update('situacaoEspecial', e.target.checked);
                  const { min, max } = anosCalendarioAceitos(Number(form.anoReferencia), e.target.checked);
                  update('anoCalendario', String(Math.min(Math.max(Number(form.anoCalendario), min), max)));
                }}
              />
              <Label htmlFor="dmed-situacao" className="cursor-pointer">Situação especial</Label>
              </div>
            </div>
            {form.retificadora && field('numeroRecibo', { inputMode: 'numeric', maxLength: 20 })}
            {form.situacaoEspecial && field('dataEvento', { placeholder: 'DD/MM/AAAA', maxLength: 10 })}
          </div>
          {Number(form.anoReferencia) > PGD_DMED_PUBLICADO ? (
            <Alert variant="warning">
              <AlertDescription>
                O PGD Dmed {form.anoReferencia} ainda não foi publicado pela Receita. O PGD Dmed {PGD_DMED_PUBLICADO}, o
                disponível hoje, só aceita ano-calendário até {PGD_DMED_PUBLICADO - 1} e recusa este arquivo com &quot;Ano
                referência não permitido&quot;. Gere assim para entregar os dados de {Number(form.anoReferencia) - 1} quando o
                novo programa sair, ou escolha o PGD Dmed {PGD_DMED_PUBLICADO} para declarar um ano até{' '}
                {PGD_DMED_PUBLICADO - 1}.
              </AlertDescription>
            </Alert>
          ) : null}

          <div className="border-t border-slate-100 pt-5">
            <h3 className="mb-3 text-sm font-semibold text-slate-900">Declarante (prestador de serviço de saúde)</h3>
            <div className="grid grid-cols-2 items-end gap-4 md:grid-cols-4">
              <div className="col-span-2 md:col-span-1">{field('cnpj', { inputMode: 'numeric', maxLength: 18 })}</div>
              <div className="col-span-2">{field('nomeEmpresarial', { maxLength: 150 })}</div>
              <div className="col-span-2 md:col-span-1">{field('cnes', { inputMode: 'numeric', maxLength: 7, optional: true })}</div>
              <div className="col-span-2 md:col-span-1">{field('cpfResponsavelCnpj', { inputMode: 'numeric', maxLength: 14 })}</div>
            </div>
          </div>

          <div className="border-t border-slate-100 pt-5">
            <h3 className="mb-3 text-sm font-semibold text-slate-900">Responsável pelo preenchimento</h3>
            <div className="grid grid-cols-2 items-end gap-4 md:grid-cols-4">
              <div className="col-span-2 md:col-span-1">{field('respoCpf', { inputMode: 'numeric', maxLength: 14 })}</div>
              <div className="col-span-2 md:col-span-3">{field('respoNome', { maxLength: 60 })}</div>
              {field('respoDdd', { inputMode: 'numeric', maxLength: 2 })}
              {field('respoTelefone', { inputMode: 'numeric', maxLength: 10 })}
              {field('respoRamal', { inputMode: 'numeric', maxLength: 6, optional: true })}
              {field('respoFax', { inputMode: 'numeric', maxLength: 10, optional: true })}
              <div className="col-span-2">{field('respoEmail', { inputMode: 'email', maxLength: 50, optional: true })}</div>
            </div>
          </div>

          <div
            ref={resultRef}
            className="flex scroll-mt-32 flex-col md:scroll-mt-20 gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:flex-wrap sm:items-center"
          >
            <Button
              variant={result?.txt ? 'outline' : 'default'}
              onClick={() => void handleValidate()}
              disabled={!file || busy}
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              {busy ? 'Conferindo...' : 'Conferir e gerar'}
            </Button>
            {!file && (
              <p className="text-sm text-slate-500">Escolha a planilha corrigida no passo 1 para conferir.</p>
            )}
            {result?.txt && (
              <Button onClick={handleDownload} className="animate-rise-in">
                <Download className="h-4 w-4" strokeWidth={1.5} />
                Baixar {dmedTxtFilename(toInfo(form))}
              </Button>
            )}
            {company && onSaveDeclarante && (declaranteChanged || saveState.status === 'saved') && (
              <Button
                variant="ghost"
                onClick={() => void handleSaveDeclarante()}
                disabled={saveState.status === 'saving' || saveState.status === 'saved'}
              >
                {saveState.status === 'saving'
                  ? 'Salvando...'
                  : saveState.status === 'saved'
                    ? 'Salvo no cadastro da empresa'
                    : 'Salvar estes dados no cadastro da empresa'}
              </Button>
            )}
          </div>
          {saveState.status === 'error' && (
            <Alert variant="destructive">
              <AlertDescription>{saveState.message}</AlertDescription>
            </Alert>
          )}
        </CardContent>
      </Card>

      {result && (
        <Card className={result.txt ? 'animate-rise-in border-emerald-200' : 'animate-rise-in border-red-200'}>
          <CardHeader className="pb-4">
            <CardTitle className="flex items-center gap-2 text-base">
              {result.txt ? (
                <CheckCircle2 className="h-5 w-5 text-emerald-600" strokeWidth={1.5} />
              ) : (
                <XCircle className="h-5 w-5 text-red-600" strokeWidth={1.5} />
              )}
              {result.txt ? 'Arquivo pronto para importar no PGD Dmed' : `Corrija ${erros.length} ${erros.length === 1 ? 'problema' : 'problemas'} antes de gerar`}
            </CardTitle>
            <CardDescription>
              {result.resumo.responsaveis} responsáveis pelo pagamento · {result.resumo.beneficiarios} dependentes ·
              total do arquivo {formatBrl(result.resumo.totalArquivoCents)} · total da planilha{' '}
              {formatBrl(result.resumo.totalPlanilhaCents)}
              {sheet && sheet.linhasVazias > 0 ? ` · ${sheet.linhasVazias} linhas vazias ignoradas` : ''}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {erros.length > 0 && (
              <Alert variant="destructive">
                <AlertTitle>Erros</AlertTitle>
                <AlertDescription>
                  <ul className="list-disc space-y-0.5 pl-5">
                    {erros.slice(0, 200).map((i, idx) => (
                      <li key={idx}>
                        {i.campo ? `${FIELD_LABELS[i.campo] ?? i.campo}: ` : ''}
                        {issueLabel(i)}
                      </li>
                    ))}
                  </ul>
                  {erros.length > 200 && <p className="mt-1">… e mais {erros.length - 200}.</p>}
                </AlertDescription>
              </Alert>
            )}
            {avisos.length > 0 && (
              <Alert variant="warning">
                <AlertTitle className="flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4" strokeWidth={1.5} /> Avisos
                </AlertTitle>
                <AlertDescription>
                  <ul className="list-disc space-y-0.5 pl-5">
                    {avisos.map((i, idx) => (
                      <li key={idx}>{issueLabel(i)}</li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
            )}
            {result.txt && (
              <div className="overflow-x-auto rounded-md border border-slate-200">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-left text-slate-600">
                    <tr>
                      <th className="px-3 py-2 font-medium">CPF</th>
                      <th className="px-3 py-2 font-medium">Nome</th>
                      <th className="px-3 py-2 text-right font-medium">Valor</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.responsaveis.slice(0, 300).map((r) => (
                      <ResponsavelRows key={r.cpf} r={r} />
                    ))}
                  </tbody>
                </table>
                {result.responsaveis.length > 300 && (
                  <p className="px-3 py-2 text-xs text-slate-500">Mostrando 300 de {result.responsaveis.length} responsáveis.</p>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function ResponsavelRows({ r }: { r: DmedTxtResult['responsaveis'][number] }) {
  return (
    <>
      <tr className="border-t border-slate-100">
        <td className="px-3 py-1.5 font-mono text-xs whitespace-nowrap">{formatCpf(r.cpf)}</td>
        <td className="px-3 py-1.5 font-medium">{r.nome}</td>
        <td className="px-3 py-1.5 text-right whitespace-nowrap tabular-nums">{r.valorProprioCents ? formatBrl(r.valorProprioCents) : '—'}</td>
      </tr>
      {r.beneficiarios.map((b, idx) => (
        <tr key={idx} className="text-slate-600">
          <td className="px-3 py-1 pl-8 font-mono text-xs whitespace-nowrap">
            {b.cpf ? formatCpf(b.cpf) : b.nascimento ? `nasc. ${b.nascimento.slice(6)}/${b.nascimento.slice(4, 6)}/${b.nascimento.slice(0, 4)}` : ''}
          </td>
          <td className="px-3 py-1 pl-8">↳ {b.nome}</td>
          <td className="px-3 py-1 text-right whitespace-nowrap tabular-nums">{formatBrl(b.valorCents)}</td>
        </tr>
      ))}
    </>
  );
}
