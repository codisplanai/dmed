import { memo, startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Download,
  FileSpreadsheet,
  Loader2,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover';
import { rowNeedsReview } from '@/engine/flags';
import type { BatchError, DmedRow, SkipEntry } from '@/engine/types';
import { DMED_FIELD_LABELS } from '@/export/defaultTemplate';
import { cn } from '@/lib/utils';
import {
  FLAG_DETAILS,
  MONO_CELL_CLASS,
  MoneyCellInput,
  OptionalTextCellInput,
  RequiredTextCellInput,
} from './gridFields';
import { NoteEditDialog, type RowOnlyField, type SharedNoteField } from './NoteEditDialog';
import {
  addDependentRowToNote,
  addTitularRowToNote,
  allocateRemainderToTitular,
  getNoteKey,
  getRowsForNote,
  getUniqueNoteKeys,
  splitNoteAmongAll,
  splitNoteAmongDependents,
} from './noteGroups';
import { countByFilter, matchesRowFilter, ROW_FILTERS, type RowFilter } from './rowFilters';

export type EditableDmedField =
  | 'nota'
  | 'cpfTitular'
  | 'nomeTitular'
  | 'valorTitularCents'
  | 'nascDependente'
  | 'cpfDependente'
  | 'nomeDependente'
  | 'valorDependenteCents';

export interface AuditGridProps {
  batchRevision: number;
  rows: DmedRow[];
  skipped: SkipEntry[];
  errors: BatchError[];
  isDirty: boolean;
  hasFilesInMemory: boolean;
  isProcessing: boolean;
  isExportingXlsx: boolean;
  exportError: string | null;
  onUpdateRow: <K extends EditableDmedField>(id: string, field: K, value: DmedRow[K]) => void;
  onMutateRows?: (updater: (prev: DmedRow[]) => DmedRow[]) => void;
  onAddRow: () => void;
  onDeleteRow: (id: string) => void;
  onReprocess: () => void;
  onExportXlsx: () => void;
  onExportCsv: () => void;
  onExportAudit: () => void;
}

function AuditStatusCell({
  row,
  needsReview,
  onOpenModal,
}: {
  row: DmedRow;
  needsReview: boolean;
  onOpenModal: () => void;
}) {
  const [open, setOpen] = useState(false);
  const closeTimerRef = useRef<number | null>(null);

  const cancelClose = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const handleEnter = () => {
    cancelClose();
    setOpen(true);
  };

  const handleLeave = () => {
    cancelClose();
    closeTimerRef.current = window.setTimeout(() => setOpen(false), 120);
  };

  useEffect(() => cancelClose, [cancelClose]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <button
          type="button"
          aria-label={
            needsReview
              ? `Revisar auditoria da nota ${row.nota || row.id}`
              : `Conferir auditoria da nota ${row.nota || row.id}`
          }
          title="Passe o mouse para ver auditoria · Clique para editar nota"
          onMouseEnter={handleEnter}
          onMouseLeave={handleLeave}
          onClick={() => {
            cancelClose();
            setOpen(false);
            onOpenModal();
          }}
          className={cn(
            'inline-flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-xs whitespace-nowrap transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900/20',
            needsReview ? 'font-medium text-slate-800' : 'text-slate-500',
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              'h-2 w-2 shrink-0 rounded-full',
              needsReview ? 'bg-amber-500' : 'bg-emerald-500',
            )}
          />
          {needsReview ? (
            <>
              <span>Revisar</span>
              <span className="font-mono text-slate-500">{row.flags.length}</span>
            </>
          ) : (
            <span>OK</span>
          )}
        </button>
      </PopoverAnchor>
      <PopoverContent
        onMouseEnter={handleEnter}
        onMouseLeave={handleLeave}
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="space-y-3 text-xs"
      >
        <div className="space-y-0.5 border-b border-slate-200 pb-2">
          <p className="font-medium text-slate-900">
            Nota {row.nota || '—'}
            {row.numeroCompleto && row.numeroCompleto !== row.nota
              ? ` (${row.numeroCompleto})`
              : ''}
          </p>
          <p className="truncate text-slate-500">Arquivo: {row.arquivo || 'Linha manual'}</p>
        </div>

        {row.flags.length > 0 && (
          <ul className="space-y-1.5">
            {row.flags.map((flag) => {
              const info = FLAG_DETAILS[flag];
              return (
                <li
                  key={flag}
                  className="rounded-md border border-slate-200 px-2.5 py-1.5 text-slate-700"
                >
                  <span className="font-medium text-slate-900">{info.label}: </span>
                  <span>{info.description}</span>
                </li>
              );
            })}
          </ul>
        )}

        {row.invalidCpfs && row.invalidCpfs.length > 0 && (
          <div className="rounded border border-red-200 bg-red-50 px-2.5 py-1.5 text-red-900">
            <span className="font-medium">CPFs inválidos: </span>
            <span>{row.invalidCpfs.join(', ')}</span>
          </div>
        )}

        <div className="space-y-1">
          <p className="font-medium text-slate-700">Discriminação original</p>
          <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap rounded border border-slate-200 bg-slate-50 p-2 font-mono text-[11px] text-slate-800">
            {row.discriminacao || '(sem discriminação)'}
          </pre>
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** Linhas desenhadas de imediato; o resto entra em fatias crescentes sem travar a tela. */
const FIRST_RENDER_ROWS = 100;

type AuditGridRowProps = {
  row: DmedRow;
  onUpdateRow: AuditGridProps['onUpdateRow'];
  onDeleteRow: (id: string) => void;
  onOpenNote: (row: DmedRow) => void;
};

/**
 * Uma linha da grade. É memoizada: ao digitar numa célula, só a linha editada
 * é redesenhada (as outras recebem o mesmo objeto `row` e as mesmas funções).
 */
const AuditGridRow = memo(function AuditGridRow({
  row,
  onUpdateRow,
  onDeleteRow,
  onOpenNote,
}: AuditGridRowProps) {
  const needsReview = rowNeedsReview(row);
  return (
    <tr
      data-flagged={needsReview ? 'true' : 'false'}
      className={cn(
        'border-b border-l-2 border-slate-100 bg-white transition-colors last:border-b-0 hover:bg-slate-50',
        needsReview ? 'border-l-amber-400' : 'border-l-transparent',
      )}
    >
      <td className="px-1 py-1">
        <button
          type="button"
          aria-label={`Editar nota ${row.nota || row.id}`}
          title="Clique para abrir edição da nota"
          onClick={() => onOpenNote(row)}
          className={cn(
            MONO_CELL_CLASS,
            'inline-flex h-8 w-full cursor-pointer items-center truncate rounded-md px-2 text-left text-slate-900 transition-colors hover:bg-slate-100 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900/20',
            !row.nota && 'text-slate-400',
          )}
        >
          {row.nota || '—'}
        </button>
      </td>

      <td className="px-1 py-1">
        <RequiredTextCellInput
          ariaLabel={DMED_FIELD_LABELS.cpf_titular}
          value={row.cpfTitular}
          onCommit={(val) => onUpdateRow(row.id, 'cpfTitular', val)}
          className={MONO_CELL_CLASS}
        />
      </td>

      <td className="px-1 py-1">
        <RequiredTextCellInput
          ariaLabel={DMED_FIELD_LABELS.nome_titular}
          value={row.nomeTitular}
          onCommit={(val) => onUpdateRow(row.id, 'nomeTitular', val)}
          className="w-full"
        />
      </td>

      <td className="px-1 py-1">
        <MoneyCellInput
          ariaLabel={DMED_FIELD_LABELS.valor_titular}
          valueCents={row.valorTitularCents}
          onCommit={(cents) => onUpdateRow(row.id, 'valorTitularCents', cents)}
        />
      </td>

      <td className="px-1 py-1">
        <OptionalTextCellInput
          ariaLabel={DMED_FIELD_LABELS.nasc_dependente}
          value={row.nascDependente}
          onCommit={(val) => onUpdateRow(row.id, 'nascDependente', val)}
          className={MONO_CELL_CLASS}
        />
      </td>

      <td className="px-1 py-1">
        <OptionalTextCellInput
          ariaLabel={DMED_FIELD_LABELS.cpf_dependente}
          value={row.cpfDependente}
          onCommit={(val) => onUpdateRow(row.id, 'cpfDependente', val)}
          className={MONO_CELL_CLASS}
        />
      </td>

      <td className="px-1 py-1">
        <OptionalTextCellInput
          ariaLabel={DMED_FIELD_LABELS.nome_dependente}
          value={row.nomeDependente}
          onCommit={(val) => onUpdateRow(row.id, 'nomeDependente', val)}
          className="w-full"
        />
      </td>

      <td className="px-1 py-1">
        <MoneyCellInput
          ariaLabel={DMED_FIELD_LABELS.valor_dependente}
          valueCents={row.valorDependenteCents}
          onCommit={(cents) => onUpdateRow(row.id, 'valorDependenteCents', cents)}
        />
      </td>

      <td className="px-1 py-1">
        <AuditStatusCell row={row} needsReview={needsReview} onOpenModal={() => onOpenNote(row)} />
      </td>

      <td className="px-1 py-1 text-center">
        <Button
          variant="ghost"
          size="icon"
          aria-label="Excluir linha"
          title="Excluir linha"
          onClick={() => onDeleteRow(row.id)}
          className="text-slate-500 hover:text-red-600"
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      </td>
    </tr>
  );
});

export function AuditGrid({
  batchRevision,
  rows,
  skipped,
  errors,
  isDirty,
  hasFilesInMemory,
  isProcessing,
  isExportingXlsx,
  exportError,
  onUpdateRow,
  onMutateRows,
  onAddRow,
  onDeleteRow,
  onReprocess,
  onExportXlsx,
  onExportCsv,
  onExportAudit,
}: AuditGridProps) {
  const issueCount = skipped.length + errors.length;
  const [issuesOpen, setIssuesOpen] = useState(true);
  const [filter, setFilter] = useState<RowFilter>('todos');
  const [editingNoteKey, setEditingNoteKey] = useState<string | null>(null);
  const [navNoteKeys, setNavNoteKeys] = useState<string[]>([]);

  // A new batch always starts unfiltered and closes any open modal
  useEffect(() => {
    setFilter('todos');
    setEditingNoteKey(null);
    setNavNoteKeys([]);
  }, [batchRevision]);

  const filterCounts = useMemo(() => countByFilter(rows), [rows]);
  const visibleRows = useMemo(
    () => (filter === 'todos' ? rows : rows.filter((row) => matchesRowFilter(row, filter))),
    [rows, filter],
  );

  // Renderização progressiva: num lote novo (ou ao trocar o filtro) a grade aparece
  // na hora com as primeiras linhas e o restante é acrescentado em fatias de baixa
  // prioridade, então a tela continua respondendo durante lotes grandes.
  const progressKey = `${batchRevision}:${filter}`;
  const [renderProgress, setRenderProgress] = useState({
    key: progressKey,
    limit: FIRST_RENDER_ROWS,
  });
  const renderLimit =
    renderProgress.key === progressKey ? renderProgress.limit : FIRST_RENDER_ROWS;
  useEffect(() => {
    if (renderLimit === Infinity) return undefined;
    if (renderLimit >= visibleRows.length) {
      // Terminou: daqui em diante tudo é desenhado direto (ex.: "Adicionar linha")
      setRenderProgress({ key: progressKey, limit: Infinity });
      return undefined;
    }
    const id = window.setTimeout(() => {
      startTransition(() => {
        // Dobra a cada passo: poucas rodadas de layout mesmo em lotes de milhares de linhas
        setRenderProgress({ key: progressKey, limit: renderLimit * 2 });
      });
    }, 0);
    return () => window.clearTimeout(id);
  }, [progressKey, renderLimit, visibleRows.length]);
  const renderedRows =
    visibleRows.length > renderLimit ? visibleRows.slice(0, renderLimit) : visibleRows;

  // Keep only notes that still have rows in the grid
  const existingNoteKeySet = useMemo(() => new Set(rows.map(getNoteKey)), [rows]);
  const activeNavKeys = useMemo(
    () => navNoteKeys.filter((k) => existingNoteKeySet.has(k)),
    [navNoteKeys, existingNoteKeySet],
  );

  const editingNoteRows = useMemo(
    () => (editingNoteKey ? getRowsForNote(rows, editingNoteKey) : []),
    [rows, editingNoteKey],
  );

  const editingIndex = useMemo(
    () => (editingNoteKey ? activeNavKeys.indexOf(editingNoteKey) : -1),
    [activeNavKeys, editingNoteKey],
  );

  const activeFilterLabel = useMemo(() => {
    if (filter === 'todos') return null;
    return ROW_FILTERS.find((f) => f.value === filter)?.label ?? null;
  }, [filter]);

  const openNoteModal = useCallback(
    (row: DmedRow) => {
      const key = getNoteKey(row);
      const snapshot = getUniqueNoteKeys(visibleRows);
      setNavNoteKeys(snapshot.includes(key) ? snapshot : [key]);
      setEditingNoteKey(key);
    },
    [visibleRows],
  );

  // Referência estável para as linhas memoizadas: a função muda a cada edição
  // (depende de visibleRows), mas as linhas não precisam ser redesenhadas por isso.
  const openNoteModalRef = useRef(openNoteModal);
  useEffect(() => {
    openNoteModalRef.current = openNoteModal;
  }, [openNoteModal]);
  const openNoteModalStable = useCallback((row: DmedRow) => openNoteModalRef.current(row), []);

  const closeNoteModal = useCallback(() => {
    setEditingNoteKey(null);
    setNavNoteKeys([]);
  }, []);

  const handleNavigateNote = useCallback(
    (delta: -1 | 1) => {
      if (!editingNoteKey) return;
      const idx = activeNavKeys.indexOf(editingNoteKey);
      if (idx < 0) return;
      const nextIdx = idx + delta;
      if (nextIdx >= 0 && nextIdx < activeNavKeys.length) {
        setEditingNoteKey(activeNavKeys[nextIdx]);
      }
    },
    [editingNoteKey, activeNavKeys],
  );

  const handleUpdateSharedField = useCallback(
    <K extends SharedNoteField>(field: K, value: DmedRow[K]) => {
      if (!editingNoteKey) return;
      if (onMutateRows) {
        onMutateRows((prev) =>
          prev.map((row) => (getNoteKey(row) === editingNoteKey ? { ...row, [field]: value } : row)),
        );
      } else {
        for (const row of editingNoteRows) {
          onUpdateRow(row.id, field, value);
        }
      }
    },
    [editingNoteKey, editingNoteRows, onMutateRows, onUpdateRow],
  );

  const handleUpdateRowField = useCallback(
    <K extends RowOnlyField>(rowId: string, field: K, value: DmedRow[K]) => {
      onUpdateRow(rowId, field, value);
    },
    [onUpdateRow],
  );

  const handleAddDependent = useCallback(() => {
    if (!editingNoteKey || !onMutateRows) return;
    onMutateRows((prev) => addDependentRowToNote(prev, editingNoteKey));
  }, [editingNoteKey, onMutateRows]);

  const handleAddTitularRow = useCallback(() => {
    if (!editingNoteKey || !onMutateRows) return;
    onMutateRows((prev) => addTitularRowToNote(prev, editingNoteKey));
  }, [editingNoteKey, onMutateRows]);

  const handleSplitAmongDependents = useCallback(() => {
    if (!editingNoteKey || !onMutateRows) return;
    onMutateRows((prev) => splitNoteAmongDependents(prev, editingNoteKey));
  }, [editingNoteKey, onMutateRows]);

  const handleSplitAmongAll = useCallback(() => {
    if (!editingNoteKey || !onMutateRows) return;
    onMutateRows((prev) => splitNoteAmongAll(prev, editingNoteKey));
  }, [editingNoteKey, onMutateRows]);

  const handleAllocateRemainderToTitular = useCallback(() => {
    if (!editingNoteKey || !onMutateRows) return;
    onMutateRows((prev) => allocateRemainderToTitular(prev, editingNoteKey));
  }, [editingNoteKey, onMutateRows]);

  const handleAddRow = () => {
    // Keep the new blank row visible
    setFilter('todos');
    onAddRow();
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-col gap-3 pb-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle>
              Grade de conferência{' '}
              <span className="font-normal text-slate-500">
                {filter === 'todos'
                  ? `· ${rows.length} linha${rows.length === 1 ? '' : 's'}`
                  : `· ${visibleRows.length} de ${rows.length} linha${rows.length === 1 ? '' : 's'}`}
              </span>
            </CardTitle>
            {isDirty && <Badge variant="warning">Editado manualmente</Badge>}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label="Editar lote" className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={handleAddRow}>
                <Plus className="h-4 w-4" />
                Adicionar linha
              </Button>

              <Button
                variant="outline"
                size="sm"
                disabled={!hasFilesInMemory || isProcessing}
                onClick={onReprocess}
              >
                <RotateCcw className={cn('h-4 w-4', isProcessing && 'animate-spin')} />
                Reprocessar
              </Button>
            </div>

            <span aria-hidden="true" className="mx-1 hidden h-6 w-px bg-slate-200 sm:block" />

            <div role="group" aria-label="Exportar" className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={onExportAudit}>
                <FileSpreadsheet className="h-4 w-4" />
                Relatório Auditoria
              </Button>

              <Button variant="outline" size="sm" onClick={onExportCsv} disabled={rows.length === 0}>
                <Download className="h-4 w-4" />
                Exportar CSV
              </Button>

              <Button size="sm" onClick={onExportXlsx} disabled={rows.length === 0 || isExportingXlsx}>
                {isExportingXlsx ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
                {isExportingXlsx ? 'Gerando XLSX...' : 'Exportar XLSX'}
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-3">
          {exportError && (
            <Alert variant="destructive">
              <AlertDescription>{exportError}</AlertDescription>
            </Alert>
          )}

          <div
            role="group"
            aria-label="Filtrar linhas"
            className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-0.5 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden"
          >
            {ROW_FILTERS.map(({ value, label }) => {
              const active = filter === value;
              return (
                <Button
                  key={value}
                  type="button"
                  size="sm"
                  className="shrink-0"
                  variant={active ? 'default' : 'outline'}
                  aria-pressed={active}
                  onClick={() => setFilter(value)}
                >
                  {label} ({filterCounts[value]})
                </Button>
              );
            })}
          </div>

          <p className="text-xs text-slate-500 lg:hidden">
            Deslize a tabela para o lado para ver todas as colunas. Toque no número da nota para editá-la.
          </p>

          <div className="overflow-x-auto overscroll-x-contain rounded-lg border border-slate-200">
            <table className="w-full min-w-[1180px] table-fixed border-collapse text-left text-xs">
              {/* Fixed widths for figures; names share the remaining space */}
              <colgroup>
                <col className="w-[76px]" />
                <col className="w-[136px]" />
                <col />
                <col className="w-[112px]" />
                <col className="w-[104px]" />
                <col className="w-[136px]" />
                <col />
                <col className="w-[112px]" />
                <col className="w-[112px]" />
                <col className="w-[56px]" />
              </colgroup>
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                  <th className="px-3 py-2 font-medium">Nota</th>
                  <th className="px-3 py-2 font-medium">CPF Titular</th>
                  <th className="px-3 py-2 font-medium">Nome Titular</th>
                  <th className="px-3 py-2 text-right font-medium">Valor Titular</th>
                  <th className="px-3 py-2 font-medium">Nasc. Dep.</th>
                  <th className="px-3 py-2 font-medium">CPF Dep.</th>
                  <th className="px-3 py-2 font-medium">Nome Dep.</th>
                  <th className="px-3 py-2 text-right font-medium">Valor Dep.</th>
                  <th className="px-3 py-2 font-medium">Auditoria</th>
                  <th className="px-3 py-2 text-center font-medium">Ações</th>
                </tr>
              </thead>

              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-8 text-center text-sm text-slate-500">
                      Nenhuma linha na grade. Envie XMLs ou clique em &ldquo;Adicionar linha&rdquo;.
                    </td>
                  </tr>
                ) : visibleRows.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-8 text-center text-sm text-slate-500">
                      Nenhuma linha neste filtro.
                    </td>
                  </tr>
                ) : (
                  renderedRows.map((row) => (
                    <AuditGridRow
                      key={`${batchRevision}:${row.id}`}
                      row={row}
                      onUpdateRow={onUpdateRow}
                      onDeleteRow={onDeleteRow}
                      onOpenNote={openNoteModalStable}
                    />
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <NoteEditDialog
        open={Boolean(editingNoteKey && editingNoteRows.length > 0)}
        noteKey={editingNoteKey}
        noteRows={editingNoteRows}
        currentIndex={editingIndex}
        totalCount={activeNavKeys.length}
        activeFilterLabel={activeFilterLabel}
        onClose={closeNoteModal}
        onNavigate={handleNavigateNote}
        onUpdateSharedField={handleUpdateSharedField}
        onUpdateRowField={handleUpdateRowField}
        onAddDependent={handleAddDependent}
        onAddTitularRow={handleAddTitularRow}
        onDeleteRow={onDeleteRow}
        onSplitAmongDependents={handleSplitAmongDependents}
        onSplitAmongAll={handleSplitAmongAll}
        onAllocateRemainderToTitular={handleAllocateRemainderToTitular}
      />

      {issueCount > 0 && (
        <Card>
          <CardHeader className="p-4">
            <button
              type="button"
              aria-expanded={issuesOpen}
              onClick={() => setIssuesOpen((prev) => !prev)}
              className="-m-2 flex w-[calc(100%+1rem)] cursor-pointer items-center justify-between rounded-md p-2 text-left transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900/30"
            >
              <span className="text-sm font-medium text-slate-900">
                Notas ignoradas e erros ({issueCount})
              </span>
              <ChevronDown
                className={cn(
                  'h-4 w-4 text-slate-500 transition-transform duration-200',
                  issuesOpen && 'rotate-180',
                )}
              />
            </button>
          </CardHeader>

          {issuesOpen && (
            <CardContent className="space-y-3 p-4 pt-0 text-sm">
              {skipped.length > 0 && (
                <div className="space-y-1.5">
                  <h4 className="text-xs font-medium text-slate-500">
                    Notas ignoradas ({skipped.length})
                  </h4>
                  <ul className="space-y-1">
                    {skipped.map((entry, idx) => (
                      <li
                        key={`${entry.arquivo}:${entry.numeroCompleto}:${idx}`}
                        className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs"
                      >
                        <span className="font-medium text-slate-900">{entry.mensagem}</span>
                        <span className="text-slate-500">{entry.arquivo}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {errors.length > 0 && (
                <div className="space-y-1.5">
                  <h4 className="text-xs font-medium text-red-700">
                    Erros de leitura ({errors.length})
                  </h4>
                  <ul className="space-y-1">
                    {errors.map((err, idx) => (
                      <li
                        key={`${err.arquivo}:${idx}`}
                        className="rounded border border-red-200 bg-red-50 px-3 py-1.5 text-xs text-red-900"
                      >
                        <span className="font-medium">{err.arquivo}: </span>
                        <span>{err.erro}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </CardContent>
          )}
        </Card>
      )}
    </div>
  );
}
