import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Divide,
  FileText,
  Plus,
  Trash2,
  User,
  UserPlus,
  Wallet,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { rowNeedsReview } from '@/engine/flags';
import type { DmedRow, Flag } from '@/engine/types';
import { DMED_FIELD_LABELS } from '@/export/defaultTemplate';
import { cn } from '@/lib/utils';
import {
  FLAG_DETAILS,
  formatMoneyDisplay,
  MONO_CELL_CLASS,
  MoneyCellInput,
  OptionalTextCellInput,
  RequiredTextCellInput,
} from './gridFields';
import {
  classifyNoteRows,
  evaluateCalculatorExpression,
  getNoteAllocatedCents,
  getNoteTotalCents,
} from './noteGroups';

export type SharedNoteField = 'nota' | 'cpfTitular' | 'nomeTitular';
export type RowOnlyField =
  | 'valorTitularCents'
  | 'nascDependente'
  | 'cpfDependente'
  | 'nomeDependente'
  | 'valorDependenteCents';

export interface NoteEditDialogProps {
  open: boolean;
  noteKey: string | null;
  noteRows: DmedRow[];
  currentIndex: number;
  totalCount: number;
  activeFilterLabel: string | null;
  onClose: () => void;
  onNavigate: (delta: -1 | 1) => void;
  onUpdateSharedField: <K extends SharedNoteField>(field: K, value: DmedRow[K]) => void;
  onUpdateRowField: <K extends RowOnlyField>(rowId: string, field: K, value: DmedRow[K]) => void;
  onAddDependent: () => void;
  onAddTitularRow: () => void;
  onDeleteRow: (rowId: string) => void;
  onSplitAmongDependents: () => void;
  onSplitAmongAll: () => void;
  onAllocateRemainderToTitular: () => void;
}

const MODAL_INPUT_CLASS =
  'h-9 border-slate-200 bg-white px-2.5 hover:border-slate-300 focus-visible:border-slate-400';

const KBD_CLASS =
  'rounded border border-slate-300 bg-white px-1.5 py-px font-mono text-[10px] text-slate-600 shadow-[0_1px_0_rgb(0_0_0/0.06)]';

const CALC_KEYS = [
  ['7', '8', '9', '÷'],
  ['4', '5', '6', '×'],
  ['1', '2', '3', '-'],
  ['0', ',', 'C', '+'],
];

function formatCalcResult(val: number): string {
  return val.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function QuickCalculator() {
  const [expr, setExpr] = useState('');
  const [copied, setCopied] = useState(false);
  const computed = useMemo(() => evaluateCalculatorExpression(expr), [expr]);

  const handleApplyEnter = () => {
    if (computed !== null) {
      setExpr(computed.toFixed(2).replace('.', ','));
    }
  };

  const handleKeyPress = (key: string) => {
    if (key === 'C') {
      setExpr('');
      return;
    }
    setExpr((prev) => prev + key);
  };

  const handleCopy = async () => {
    if (computed === null) return;
    const text = computed.toFixed(2).replace('.', ',');
    try {
      await navigator.clipboard?.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  return (
    <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-slate-700">Calculadora rápida</span>
        <div className="flex items-center gap-2">
          <span
            data-testid="calc-result"
            className="font-mono text-sm font-semibold tabular-nums text-slate-900"
          >
            {computed !== null ? formatCalcResult(computed) : '—'}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={computed === null}
            onClick={handleCopy}
            className="h-6 px-2 text-[11px]"
          >
            {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
            {copied ? 'Copiado' : 'Copiar'}
          </Button>
        </div>
      </div>

      <Input
        type="text"
        aria-label="Expressão da calculadora"
        placeholder="Ex: 150,50 + 49,50"
        value={expr}
        onChange={(e) => setExpr(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            handleApplyEnter();
          }
        }}
        className="h-8 bg-white font-mono text-xs tabular-nums"
      />

      <div className="grid grid-cols-4 gap-1">
        {CALC_KEYS.flat().map((key) => (
          <Button
            key={key}
            type="button"
            variant="outline"
            size="sm"
            onClick={() => handleKeyPress(key)}
            className="h-7 bg-white px-0 font-mono text-xs"
          >
            {key}
          </Button>
        ))}
        <Button
          type="button"
          variant="default"
          size="sm"
          onClick={handleApplyEnter}
          className="col-span-4 h-7 font-mono text-xs"
        >
          =
        </Button>
      </div>
    </div>
  );
}

export function NoteEditDialog({
  open,
  noteKey,
  noteRows,
  currentIndex,
  totalCount,
  activeFilterLabel,
  onClose,
  onNavigate,
  onUpdateSharedField,
  onUpdateRowField,
  onAddDependent,
  onAddTitularRow,
  onDeleteRow,
  onSplitAmongDependents,
  onSplitAmongAll,
  onAllocateRemainderToTitular,
}: NoteEditDialogProps) {
  const [calcOpen, setCalcOpen] = useState(false);
  const [copiedDisc, setCopiedDisc] = useState(false);
  const contentRef = useRef<HTMLDivElement | null>(null);

  const canPrev = currentIndex > 0;
  const canNext = currentIndex >= 0 && currentIndex < totalCount - 1;

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;

      e.preventDefault();
      // Flush active input blur (trim/money commit) before switching notes
      const active = document.activeElement;
      if (active instanceof HTMLInputElement) {
        active.blur();
      }
      if (e.key === 'ArrowUp' && canPrev) {
        onNavigate(-1);
      } else if (e.key === 'ArrowDown' && canNext) {
        onNavigate(1);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, canPrev, canNext, onNavigate]);

  const head = noteRows[0];
  const { titularRow, dependentRows } = useMemo(() => classifyNoteRows(noteRows), [noteRows]);
  const noteTotalCents = useMemo(() => getNoteTotalCents(noteRows), [noteRows]);
  const allocatedCents = useMemo(() => getNoteAllocatedCents(noteRows), [noteRows]);

  const allFlags = useMemo(() => {
    const set = new Set<Flag>();
    for (const row of noteRows) {
      for (const f of row.flags) set.add(f);
    }
    return Array.from(set);
  }, [noteRows]);

  const allInvalidCpfs = useMemo(() => {
    const set = new Set<string>();
    for (const row of noteRows) {
      for (const cpf of row.invalidCpfs ?? []) set.add(cpf);
    }
    return Array.from(set);
  }, [noteRows]);

  if (!head || !noteKey) return null;

  const needsReview = noteRows.some(rowNeedsReview);
  const depSumCents = dependentRows.reduce((s, r) => s + (r.valorDependenteCents ?? 0), 0);
  const baseTotalForSplit = noteTotalCents ?? allocatedCents;
  const diffCents = noteTotalCents !== undefined ? allocatedCents - noteTotalCents : 0;
  const remainderForTitular = noteTotalCents !== undefined ? noteTotalCents - depSumCents : 0;

  const showSplitDeps = dependentRows.length >= 2;
  const showSplitAll = Boolean(titularRow) && dependentRows.length >= 1;
  const showRemainderToTitular =
    noteTotalCents !== undefined &&
    remainderForTitular > 0 &&
    (!titularRow || titularRow.valorTitularCents !== remainderForTitular);

  const handleCopyDisc = async () => {
    if (!head.discriminacao) return;
    try {
      await navigator.clipboard?.writeText(head.discriminacao);
      setCopiedDisc(true);
      window.setTimeout(() => setCopiedDisc(false), 1200);
    } catch {
      // Clipboard may be unavailable
    }
  };

  const diffLabel =
    diffCents === 0
      ? 'Confere'
      : diffCents < 0
        ? `Faltam R$ ${formatMoneyDisplay(Math.abs(diffCents))}`
        : `Excede R$ ${formatMoneyDisplay(diffCents)}`;
  const totalsMatch = noteTotalCents === undefined || diffCents === 0;
  const hasQuickActions = showSplitDeps || showSplitAll || showRemainderToTitular;

  return (
    <Dialog open={open} onOpenChange={(next) => (!next ? onClose() : undefined)}>
      <DialogContent
        ref={contentRef}
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="flex max-h-[92vh] max-w-5xl flex-col gap-0 overflow-hidden p-0"
      >
        {/* Header: identidade da nota, status, posição na lista e navegação */}
        <DialogHeader className="flex-row flex-wrap items-center justify-between gap-x-4 gap-y-2 space-y-0 border-b border-slate-200 px-5 py-3 pr-12">
          <div className="flex min-w-0 items-center gap-3">
            <span
              aria-hidden="true"
              className={cn(
                'flex h-9 w-9 shrink-0 items-center justify-center rounded-full',
                needsReview ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700',
              )}
            >
              {needsReview ? <AlertTriangle className="h-4.5 w-4.5" /> : <CheckCircle2 className="h-4.5 w-4.5" />}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <DialogTitle className="text-lg leading-tight font-semibold text-slate-900">
                  Nota {head.nota || '—'}
                </DialogTitle>
                <Badge variant={needsReview ? 'warning' : 'success'}>
                  {needsReview
                    ? `Revisar · ${allFlags.length} ${allFlags.length === 1 ? 'pendência' : 'pendências'}`
                    : 'OK'}
                </Badge>
              </div>
              <p
                className="mt-0.5 flex min-w-0 items-center gap-1.5 truncate text-xs text-slate-500"
                title={head.arquivo || undefined}
              >
                {head.numeroCompleto && head.numeroCompleto !== head.nota && (
                  <span className="font-mono tabular-nums">Nº {head.numeroCompleto}</span>
                )}
                {head.numeroCompleto && head.numeroCompleto !== head.nota && (
                  <span aria-hidden="true">·</span>
                )}
                <FileText className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span className="truncate">{head.arquivo || 'Linha manual'}</span>
              </p>
            </div>
            <DialogDescription className="sr-only">
              Edição conjunta e conferência de auditoria da nota fiscal para DMED.
            </DialogDescription>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant={calcOpen ? 'default' : 'outline'}
              size="sm"
              aria-label="Calculadora"
              aria-pressed={calcOpen}
              title="Calculadora rápida"
              onClick={() => setCalcOpen((prev) => !prev)}
              className="h-8 gap-1.5 px-2.5 text-xs"
            >
              <Calculator className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Calculadora</span>
            </Button>

            <div className="flex items-center rounded-md border border-slate-200 bg-white">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Nota anterior"
                title="Nota anterior (↑)"
                disabled={!canPrev}
                onClick={() => onNavigate(-1)}
                className="h-8 w-8 rounded-none rounded-l-md"
              >
                <ChevronUp className="h-4 w-4" />
              </Button>
              {totalCount > 0 && (
                <span
                  className="border-x border-slate-200 px-2.5 text-xs whitespace-nowrap text-slate-600 tabular-nums"
                  aria-live="polite"
                >
                  {currentIndex + 1} de {totalCount}
                  {activeFilterLabel ? ` · ${activeFilterLabel}` : ''}
                </span>
              )}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Próxima nota"
                title="Próxima nota (↓)"
                disabled={!canNext}
                onClick={() => onNavigate(1)}
                className="h-8 w-8 rounded-none rounded-r-md"
              >
                <ChevronDown className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </DialogHeader>

        {/* Corpo: esquerda = edição; direita = fonte (discriminação original) */}
        <div
          key={noteKey}
          className="grid flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]"
        >
          {/* Fonte: no mobile aparece primeiro, pois é a referência para a edição */}
          <aside className="order-first space-y-3 border-b border-slate-200 bg-slate-50/70 p-5 lg:order-last lg:border-b-0 lg:border-l">
            {calcOpen && <QuickCalculator />}

            <div className="space-y-3 lg:sticky lg:top-0">
              <section aria-labelledby="disc-title">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div>
                    <h3 id="disc-title" className="text-sm font-semibold text-slate-900">
                      Discriminação original
                    </h3>
                    <p className="text-[11px] text-slate-500">Texto da NFS-e, use como referência</p>
                  </div>
                  {head.discriminacao && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleCopyDisc}
                      className="h-7 bg-white px-2.5 text-xs"
                    >
                      {copiedDisc ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      {copiedDisc ? 'Copiado' : 'Copiar'}
                    </Button>
                  )}
                </div>
                <pre
                  className={cn(
                    'max-h-[45vh] overflow-y-auto rounded-lg border border-l-4 border-slate-200 border-l-sky-400 bg-white p-3.5 font-mono text-[13px] leading-relaxed whitespace-pre-wrap text-slate-900 shadow-sm select-text',
                    !head.discriminacao && 'border-l-slate-300 text-slate-400 italic',
                  )}
                >
                  {head.discriminacao || 'Sem discriminação nesta nota.'}
                </pre>
              </section>

              {/* Pendências logo abaixo da fonte, para conferir lado a lado */}
              {(allFlags.length > 0 || allInvalidCpfs.length > 0) && (
                <section
                  aria-label="Pontos para revisar"
                  className="rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950"
                >
                  <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
                    <AlertTriangle className="h-4 w-4 text-amber-600" aria-hidden="true" />
                    Pontos para revisar
                  </p>
                  <ul className="space-y-1.5">
                    {allFlags.map((flag) => {
                      const info = FLAG_DETAILS[flag];
                      return (
                        <li key={flag} className="flex gap-2">
                          <span aria-hidden="true" className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
                          <span>
                            <span className="font-semibold">{info.label}: </span>
                            {info.description}
                          </span>
                        </li>
                      );
                    })}
                    {allInvalidCpfs.length > 0 && (
                      <li className="flex gap-2 text-red-800">
                        <span aria-hidden="true" className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-red-500" />
                        <span>
                          <span className="font-semibold">CPFs inválidos: </span>
                          <span className="font-mono">{allInvalidCpfs.join(', ')}</span>
                        </span>
                      </li>
                    )}
                  </ul>
                </section>
              )}
            </div>
          </aside>

          <div className="space-y-5 p-5">
            {/* Titular */}
            <section aria-labelledby="titular-title" className="space-y-3">
              <h3 id="titular-title" className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                <User className="h-4 w-4 text-slate-400" aria-hidden="true" />
                Titular e nota
              </h3>
              <div className="space-y-1">
                <Label className="text-xs text-slate-600">Nome do titular</Label>
                <RequiredTextCellInput
                  ariaLabel={DMED_FIELD_LABELS.nome_titular}
                  value={head.nomeTitular}
                  onCommit={(val) => onUpdateSharedField('nomeTitular', val)}
                  className={MODAL_INPUT_CLASS}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs text-slate-600">CPF do titular</Label>
                  <RequiredTextCellInput
                    ariaLabel={DMED_FIELD_LABELS.cpf_titular}
                    value={head.cpfTitular}
                    onCommit={(val) => onUpdateSharedField('cpfTitular', val)}
                    className={cn(MODAL_INPUT_CLASS, MONO_CELL_CLASS)}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-slate-600">Número da nota</Label>
                  <RequiredTextCellInput
                    ariaLabel={DMED_FIELD_LABELS.nota}
                    value={head.nota}
                    onCommit={(val) => onUpdateSharedField('nota', val)}
                    className={cn(MODAL_INPUT_CLASS, MONO_CELL_CLASS)}
                  />
                </div>
              </div>
            </section>

            {/* Valores: conferência + distribuição entre titular e dependentes */}
            <section aria-labelledby="valores-title" className="space-y-3 border-t border-slate-100 pt-5">
              <h3 id="valores-title" className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                <Wallet className="h-4 w-4 text-slate-400" aria-hidden="true" />
                Distribuição do valor
              </h3>

              <div
                className={cn(
                  'rounded-lg border p-3',
                  totalsMatch ? 'border-emerald-200 bg-emerald-50/60' : 'border-amber-300 bg-amber-50',
                )}
              >
                <dl className="grid grid-cols-3 gap-2 text-xs">
                  <div>
                    <dt className="text-slate-500">Total da nota</dt>
                    <dd className="mt-0.5 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                      {noteTotalCents !== undefined ? `R$ ${formatMoneyDisplay(noteTotalCents)}` : '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Lançado</dt>
                    <dd className="mt-0.5 font-mono text-sm font-semibold text-slate-900 tabular-nums">
                      R$ {formatMoneyDisplay(allocatedCents)}
                    </dd>
                  </div>
                  <div className="text-right">
                    <dt className="text-slate-500">Conferência</dt>
                    <dd
                      className={cn(
                        'mt-0.5 inline-flex items-center gap-1 text-sm font-semibold',
                        totalsMatch ? 'text-emerald-700' : 'text-amber-800',
                      )}
                    >
                      {noteTotalCents === undefined ? (
                        <span className="text-slate-400">Sem total</span>
                      ) : (
                        <>
                          {diffCents === 0 ? (
                            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                          )}
                          {diffLabel}
                        </>
                      )}
                    </dd>
                  </div>
                </dl>

                {hasQuickActions && (
                  <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-black/5 pt-2.5">
                    <span className="mr-1 text-[11px] font-medium text-slate-500">Ajuste rápido:</span>
                    {showRemainderToTitular && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={onAllocateRemainderToTitular}
                        className="h-7 bg-white px-2.5 text-xs"
                      >
                        Restante p/ titular (R$ {formatMoneyDisplay(remainderForTitular)})
                      </Button>
                    )}
                    {showSplitDeps && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={baseTotalForSplit <= 0}
                        onClick={onSplitAmongDependents}
                        className="h-7 bg-white px-2.5 text-xs"
                      >
                        <Divide className="h-3.5 w-3.5" />
                        Dividir p/ dependentes
                      </Button>
                    )}
                    {showSplitAll && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={baseTotalForSplit <= 0}
                        onClick={onSplitAmongAll}
                        className="h-7 bg-white px-2.5 text-xs"
                      >
                        <Divide className="h-3.5 w-3.5" />
                        Dividir p/ todos
                      </Button>
                    )}
                  </div>
                )}
              </div>

              {/* Linha do titular */}
              {titularRow ? (
                <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white p-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-slate-900">Titular</p>
                    <p className="truncate text-[11px] text-slate-500" title={head.nomeTitular}>
                      Serviço prestado a {head.nomeTitular || 'titular'}
                    </p>
                  </div>
                  <div className="w-36 shrink-0">
                    <MoneyCellInput
                      key={`${titularRow.id}:valorTitular`}
                      ariaLabel={DMED_FIELD_LABELS.valor_titular}
                      placeholder="0,00"
                      valueCents={titularRow.valorTitularCents}
                      onCommit={(cents) => onUpdateRowField(titularRow.id, 'valorTitularCents', cents)}
                      className={MODAL_INPUT_CLASS}
                    />
                  </div>
                  {dependentRows.length > 0 ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="Remover valor titular"
                      title="Remover linha do titular"
                      onClick={() => onDeleteRow(titularRow.id)}
                      className="h-8 w-8 shrink-0 text-slate-400 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  ) : null}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={onAddTitularRow}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-slate-300 px-3 py-2.5 text-xs font-medium text-slate-600 transition-colors hover:border-slate-400 hover:bg-slate-50 hover:text-slate-900"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Valor titular
                </button>
              )}

              {/* Dependentes */}
              {dependentRows.map((dep, idx) => (
                <div key={dep.id} className="rounded-lg border border-slate-200 bg-white p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <p className="flex items-center gap-1.5 text-xs font-medium text-slate-900">
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-slate-100 text-[10px] font-semibold text-slate-600">
                        {idx + 1}
                      </span>
                      Dependente
                    </p>
                    {noteRows.length > 1 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label="Remover dependente"
                        title="Remover dependente"
                        onClick={() => onDeleteRow(dep.id)}
                        className="h-7 w-7 text-slate-400 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_8.5rem]">
                    <div className="col-span-2 space-y-1 sm:col-span-3">
                      <Label className="text-[11px] text-slate-500">Nome</Label>
                      <OptionalTextCellInput
                        ariaLabel={DMED_FIELD_LABELS.nome_dependente}
                        placeholder="Nome completo"
                        value={dep.nomeDependente}
                        onCommit={(val) => onUpdateRowField(dep.id, 'nomeDependente', val)}
                        className={MODAL_INPUT_CLASS}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px] text-slate-500">CPF</Label>
                      <OptionalTextCellInput
                        ariaLabel={DMED_FIELD_LABELS.cpf_dependente}
                        placeholder="000.000.000-00"
                        value={dep.cpfDependente}
                        onCommit={(val) => onUpdateRowField(dep.id, 'cpfDependente', val)}
                        className={cn(MODAL_INPUT_CLASS, MONO_CELL_CLASS)}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px] text-slate-500">Nascimento</Label>
                      <OptionalTextCellInput
                        ariaLabel={DMED_FIELD_LABELS.nasc_dependente}
                        placeholder="DD/MM/AAAA"
                        value={dep.nascDependente}
                        onCommit={(val) => onUpdateRowField(dep.id, 'nascDependente', val)}
                        className={cn(MODAL_INPUT_CLASS, MONO_CELL_CLASS)}
                      />
                    </div>
                    <div className="col-span-2 space-y-1 sm:col-span-1">
                      <Label className="text-[11px] text-slate-500">Valor (R$)</Label>
                      <MoneyCellInput
                        key={`${dep.id}:valorDep`}
                        ariaLabel={DMED_FIELD_LABELS.valor_dependente}
                        placeholder="0,00"
                        valueCents={dep.valorDependenteCents}
                        onCommit={(cents) => onUpdateRowField(dep.id, 'valorDependenteCents', cents)}
                        className={MODAL_INPUT_CLASS}
                      />
                    </div>
                  </div>
                </div>
              ))}

              <button
                type="button"
                onClick={onAddDependent}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-slate-300 px-3 py-2.5 text-xs font-medium text-slate-600 transition-colors hover:border-slate-400 hover:bg-slate-50 hover:text-slate-900"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Adicionar dependente
              </button>
            </section>
          </div>
        </div>

        {/* Rodapé: atalhos + status de salvamento */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-5 py-2.5 text-[11px] text-slate-500">
          <span className="hidden items-center gap-1.5 sm:flex">
            <kbd className={KBD_CLASS}>↑</kbd>
            <kbd className={KBD_CLASS}>↓</kbd>
            navegar entre notas
            <span className="mx-1 text-slate-300">|</span>
            <kbd className={KBD_CLASS}>Esc</kbd>
            fechar
          </span>
          <span className="flex items-center gap-1 text-emerald-700">
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            Alterações salvas automaticamente
          </span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
