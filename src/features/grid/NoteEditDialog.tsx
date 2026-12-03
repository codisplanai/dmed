import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calculator,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Divide,
  Plus,
  Trash2,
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

  return (
    <Dialog open={open} onOpenChange={(next) => (!next ? onClose() : undefined)}>
      <DialogContent
        ref={contentRef}
        className="flex max-h-[90vh] max-w-4xl flex-col gap-0 overflow-hidden p-0"
      >
        {/* Minimal header with status, filter position, nav arrows & calculator toggle */}
        <DialogHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0 border-b border-slate-200 px-5 py-3.5 pr-12">
          <div className="flex flex-wrap items-center gap-2.5">
            <span
              aria-hidden="true"
              className={cn(
                'h-2.5 w-2.5 shrink-0 rounded-full',
                needsReview ? 'bg-amber-500' : 'bg-emerald-500',
              )}
            />
            <DialogTitle className="text-base font-semibold text-slate-900">
              Nota {head.nota || '—'}
              {head.numeroCompleto && head.numeroCompleto !== head.nota ? (
                <span className="ml-1.5 font-mono text-xs font-normal text-slate-500">
                  ({head.numeroCompleto})
                </span>
              ) : null}
            </DialogTitle>
            <DialogDescription className="sr-only">
              Edição conjunta e conferência de auditoria da nota fiscal para DMED.
            </DialogDescription>

            <Badge variant={needsReview ? 'warning' : 'success'}>
              {needsReview ? `Revisar (${allFlags.length})` : 'OK'}
            </Badge>

            {totalCount > 0 && (
              <span className="font-mono text-xs tabular-nums text-slate-500">
                {currentIndex + 1} / {totalCount}
                {activeFilterLabel ? ` · ${activeFilterLabel}` : ''}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant={calcOpen ? 'default' : 'outline'}
              size="sm"
              aria-label="Calculadora"
              aria-pressed={calcOpen}
              onClick={() => setCalcOpen((prev) => !prev)}
              className="h-7 gap-1.5 px-2.5 text-xs"
            >
              <Calculator className="h-3.5 w-3.5" />
              Calculadora
            </Button>

            <div className="ml-1 flex items-center rounded-md border border-slate-200 bg-white">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Nota anterior"
                title="Nota anterior (↑)"
                disabled={!canPrev}
                onClick={() => onNavigate(-1)}
                className="h-7 w-7 rounded-none rounded-l-md"
              >
                <ChevronUp className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Próxima nota"
                title="Próxima nota (↓)"
                disabled={!canNext}
                onClick={() => onNavigate(1)}
                className="h-7 w-7 rounded-none rounded-r-md border-l border-slate-200"
              >
                <ChevronDown className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </DialogHeader>

        {/* Body: Left = editing + quick tools, Right = calculator + original discrimination & audit */}
        <div
          key={noteKey}
          className="grid flex-1 grid-cols-1 gap-5 overflow-y-auto p-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.95fr)]"
        >
          {/* Left column: Note fields & rows */}
          <div className="space-y-4">
            {/* Shared note / titular identity */}
            <div className="space-y-2.5 rounded-lg border border-slate-200 p-3.5">
              <p className="text-xs font-medium text-slate-500">Dados da nota e titular</p>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                <div className="space-y-1 sm:col-span-3">
                  <Label className="text-xs text-slate-600">Nota</Label>
                  <RequiredTextCellInput
                    ariaLabel={DMED_FIELD_LABELS.nota}
                    value={head.nota}
                    onCommit={(val) => onUpdateSharedField('nota', val)}
                    className={cn(MODAL_INPUT_CLASS, MONO_CELL_CLASS)}
                  />
                </div>
                <div className="space-y-1 sm:col-span-4">
                  <Label className="text-xs text-slate-600">CPF Titular</Label>
                  <RequiredTextCellInput
                    ariaLabel={DMED_FIELD_LABELS.cpf_titular}
                    value={head.cpfTitular}
                    onCommit={(val) => onUpdateSharedField('cpfTitular', val)}
                    className={cn(MODAL_INPUT_CLASS, MONO_CELL_CLASS)}
                  />
                </div>
                <div className="space-y-1 sm:col-span-5">
                  <Label className="text-xs text-slate-600">Nome Titular</Label>
                  <RequiredTextCellInput
                    ariaLabel={DMED_FIELD_LABELS.nome_titular}
                    value={head.nomeTitular}
                    onCommit={(val) => onUpdateSharedField('nomeTitular', val)}
                    className={MODAL_INPUT_CLASS}
                  />
                </div>
              </div>
            </div>

            {/* Totals bar & quick allocation actions */}
            <div className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-3">
                  {noteTotalCents !== undefined && (
                    <span className="text-slate-600">
                      Total nota:{' '}
                      <strong className="font-mono tabular-nums text-slate-900">
                        R$ {formatMoneyDisplay(noteTotalCents)}
                      </strong>
                    </span>
                  )}
                  <span className="text-slate-600">
                    Soma lançada:{' '}
                    <strong className="font-mono tabular-nums text-slate-900">
                      R$ {formatMoneyDisplay(allocatedCents)}
                    </strong>
                  </span>
                </div>

                {noteTotalCents !== undefined && (
                  <Badge variant={diffCents === 0 ? 'success' : 'warning'}>
                    {diffCents === 0
                      ? 'Confere'
                      : `Dif.: ${diffCents > 0 ? '+' : '-'}R$ ${formatMoneyDisplay(Math.abs(diffCents))}`}
                  </Badge>
                )}
              </div>

              {(showSplitDeps || showSplitAll || showRemainderToTitular) && (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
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
                </div>
              )}
            </div>

            {/* Titular service value row */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-600">Valor do Titular</span>
                {!titularRow && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={onAddTitularRow}
                    className="h-7 px-2 text-xs"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Valor titular
                  </Button>
                )}
              </div>

              {titularRow && (
                <div className="flex items-center gap-2 rounded-lg border border-slate-200 p-2.5">
                  <span className="flex-1 text-xs text-slate-600">
                    Serviço prestado ao titular
                  </span>
                  <div className="w-36">
                    <MoneyCellInput
                      key={`${titularRow.id}:valorTitular`}
                      ariaLabel={DMED_FIELD_LABELS.valor_titular}
                      placeholder="0,00"
                      valueCents={titularRow.valorTitularCents}
                      onCommit={(cents) =>
                        onUpdateRowField(titularRow.id, 'valorTitularCents', cents)
                      }
                      className={MODAL_INPUT_CLASS}
                    />
                  </div>
                  {dependentRows.length > 0 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="Remover valor titular"
                      title="Remover linha do titular"
                      onClick={() => onDeleteRow(titularRow.id)}
                      className="h-8 w-8 text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              )}
            </div>

            {/* Dependents section */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-600">
                  Dependentes ({dependentRows.length})
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={onAddDependent}
                  className="h-7 px-2 text-xs"
                >
                  <Plus className="h-3.5 w-3.5" />
                  + Dependente
                </Button>
              </div>

              {dependentRows.length === 0 ? (
                <p className="rounded-lg border border-dashed border-slate-200 px-3 py-2.5 text-xs text-slate-500">
                  Nenhum dependente nesta nota.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {dependentRows.map((dep, idx) => (
                    <div
                      key={dep.id}
                      className="space-y-2 rounded-lg border border-slate-200 p-3"
                    >
                      <div className="flex items-end gap-2">
                        <div className="flex-1 space-y-1">
                          <Label className="text-[11px] text-slate-500">
                            Dependente {idx + 1} · Nome
                          </Label>
                          <OptionalTextCellInput
                            ariaLabel={DMED_FIELD_LABELS.nome_dependente}
                            placeholder="Nome completo"
                            value={dep.nomeDependente}
                            onCommit={(val) => onUpdateRowField(dep.id, 'nomeDependente', val)}
                            className={MODAL_INPUT_CLASS}
                          />
                        </div>
                        <div className="w-32 space-y-1">
                          <Label className="text-[11px] text-slate-500">Valor (R$)</Label>
                          <MoneyCellInput
                            key={`${dep.id}:valorDep`}
                            ariaLabel={DMED_FIELD_LABELS.valor_dependente}
                            placeholder="0,00"
                            valueCents={dep.valorDependenteCents}
                            onCommit={(cents) =>
                              onUpdateRowField(dep.id, 'valorDependenteCents', cents)
                            }
                            className={MODAL_INPUT_CLASS}
                          />
                        </div>
                        {noteRows.length > 1 && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label="Remover dependente"
                            title="Remover dependente"
                            onClick={() => onDeleteRow(dep.id)}
                            className="h-9 w-8 shrink-0 text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-2">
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
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right column: Calculator (optional) + Original Discrimination + Audit details */}
          <div className="space-y-3.5">
            {calcOpen && <QuickCalculator />}

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-slate-700">Discriminação original</p>
                {head.discriminacao && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleCopyDisc}
                    className="h-6 px-2 text-[11px] text-slate-500"
                  >
                    {copiedDisc ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    {copiedDisc ? 'Copiado' : 'Copiar'}
                  </Button>
                )}
              </div>
              <pre className="max-h-72 overflow-y-auto whitespace-pre-wrap select-text rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs leading-relaxed text-slate-800">
                {head.discriminacao || '(sem discriminação)'}
              </pre>
            </div>

            <div className="space-y-2 text-xs">
              <p className="truncate text-slate-500">
                Arquivo: <span className="text-slate-700">{head.arquivo || 'Linha manual'}</span>
              </p>

              {allFlags.length > 0 && (
                <ul className="space-y-1.5">
                  {allFlags.map((flag) => {
                    const info = FLAG_DETAILS[flag];
                    return (
                      <li
                        key={flag}
                        className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-slate-700"
                      >
                        <span className="font-medium text-slate-900">{info.label}: </span>
                        <span>{info.description}</span>
                      </li>
                    );
                  })}
                </ul>
              )}

              {allInvalidCpfs.length > 0 && (
                <div className="rounded-md border border-red-200 bg-red-50 px-2.5 py-1.5 text-red-900">
                  <span className="font-medium">CPFs inválidos: </span>
                  <span className="font-mono">{allInvalidCpfs.join(', ')}</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Minimal footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-5 py-2.5 text-[11px] text-slate-500">
          <span>↑ ↓ navegar entre notas · Esc fechar</span>
          <span>Alterações salvas automaticamente</span>
        </div>
      </DialogContent>
    </Dialog>
  );
}

