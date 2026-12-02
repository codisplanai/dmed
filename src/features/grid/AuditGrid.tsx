import { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Download,
  FileSpreadsheet,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { parseBrMoneyCents } from '@/engine/br';
import { rowNeedsReview } from '@/engine/flags';
import type { BatchError, DmedRow, Flag, SkipEntry } from '@/engine/types';
import { DMED_FIELD_LABELS } from '@/export/defaultTemplate';
import { cn } from '@/lib/utils';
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
  onAddRow: () => void;
  onDeleteRow: (id: string) => void;
  onReprocess: () => void;
  onExportXlsx: () => void;
  onExportCsv: () => void;
  onExportAudit: () => void;
}

const FLAG_DETAILS: Record<Flag, { label: string; description: string }> = {
  so_nome: {
    label: 'Só nome',
    description: 'Dependente identificado apenas pelo nome, sem CPF nem data de nascimento.',
  },
  cpf_invalido: {
    label: 'CPF inválido',
    description: 'CPF encontrado na discriminação falhou na validação de dígitos verificadores.',
  },
  rateio_diferenca: {
    label: 'Diferença para titular',
    description: 'Diferença entre o total da nota e a soma dos dependentes alocada ao titular.',
  },
  valor_total_atribuido: {
    label: 'Valor total atribuído',
    description: 'Valor total da nota atribuído ao único dependente sem valor explícito.',
  },
  multiplos_sem_valor: {
    label: 'Múltiplos sem valor',
    description: 'Vários dependentes sem valor individual; valor total mantido no titular para revisão.',
  },
  valores_parciais: {
    label: 'Valores parciais',
    description: 'Apenas parte dos dependentes possuía valor informado na discriminação.',
  },
  soma_excede_total: {
    label: 'Soma excede total',
    description: 'A soma dos valores extraídos da discriminação superou o valor total da NFS-e.',
  },
  rateio_igual: {
    label: 'Rateio igual',
    description:
      'Dependentes com o mesmo serviço e sem valor individual: total da nota dividido igualmente.',
  },
  consultar_emitente: {
    label: 'Consultar emitente',
    description:
      'Dependentes com serviços diferentes e sem valor individual: confirmar valores com o emitente da nota.',
  },
  evidencia_nao_vinculada: {
    label: 'Possível dependente',
    description:
      'CPF ou data de nascimento encontrado na discriminação sem dependente vinculado; conferir texto original.',
  },
};

function formatMoneyDraft(cents: number | undefined): string {
  if (cents === undefined) return '';
  return (cents / 100).toFixed(2).replace('.', ',');
}

/** Display format with thousand separators, e.g. 1.270,00 */
function formatMoneyDisplay(cents: number | undefined): string {
  if (cents === undefined) return '';
  return (cents / 100).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/** Grid cells read as table text until hovered or focused. */
const CELL_INPUT_CLASS =
  'h-8 border-transparent bg-transparent px-2 hover:border-slate-200 focus-visible:border-slate-300 focus-visible:bg-white focus-visible:ring-2 focus-visible:ring-slate-900/10 focus-visible:ring-offset-0';
const MONO_CELL_CLASS = 'font-mono text-[13px] tabular-nums';

function MoneyCellInput({
  valueCents,
  ariaLabel,
  onCommit,
}: {
  valueCents: number | undefined;
  ariaLabel: string;
  onCommit: (cents: number | undefined) => void;
}) {
  const [isFocused, setIsFocused] = useState(false);
  const [draft, setDraft] = useState(() => formatMoneyDisplay(valueCents));

  useEffect(() => {
    if (!isFocused) {
      setDraft(formatMoneyDisplay(valueCents));
    }
  }, [valueCents, isFocused]);

  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const next = event.target.value;
    setDraft(next);
    if (next.trim() === '') {
      if (valueCents !== undefined) {
        onCommit(undefined);
      }
      return;
    }
    const parsed = parseBrMoneyCents(next);
    if (parsed !== undefined && parsed !== valueCents) {
      onCommit(parsed);
    }
  };

  const handleBlur = () => {
    setIsFocused(false);
    const trimmed = draft.trim();
    if (trimmed === '') {
      if (valueCents !== undefined) {
        onCommit(undefined);
      }
      setDraft('');
      return;
    }
    const parsed = parseBrMoneyCents(trimmed);
    if (parsed !== undefined) {
      if (parsed !== valueCents) {
        onCommit(parsed);
      }
      setDraft(formatMoneyDisplay(parsed));
    } else {
      setDraft(formatMoneyDisplay(valueCents));
    }
  };

  return (
    <Input
      type="text"
      inputMode="decimal"
      aria-label={ariaLabel}
      value={draft}
      onFocus={() => {
        setIsFocused(true);
        setDraft(formatMoneyDraft(valueCents));
      }}
      onChange={handleChange}
      onBlur={handleBlur}
      className={cn(CELL_INPUT_CLASS, MONO_CELL_CLASS, 'text-right')}
    />
  );
}

function RequiredTextCellInput({
  value,
  ariaLabel,
  className,
  onCommit,
}: {
  value: string;
  ariaLabel: string;
  className?: string;
  onCommit: (next: string) => void;
}) {
  return (
    <Input
      type="text"
      aria-label={ariaLabel}
      value={value}
      title={value || undefined}
      onChange={(e) => onCommit(e.target.value)}
      onBlur={(e) => {
        const trimmed = e.target.value.trim();
        if (trimmed !== value) {
          onCommit(trimmed);
        }
      }}
      className={cn(CELL_INPUT_CLASS, className)}
    />
  );
}

function OptionalTextCellInput({
  value,
  ariaLabel,
  className,
  onCommit,
}: {
  value: string | undefined;
  ariaLabel: string;
  className?: string;
  onCommit: (next: string | undefined) => void;
}) {
  return (
    <Input
      type="text"
      aria-label={ariaLabel}
      value={value ?? ''}
      title={value || undefined}
      onChange={(e) => {
        const raw = e.target.value;
        onCommit(raw === '' ? undefined : raw);
      }}
      onBlur={(e) => {
        const trimmed = e.target.value.trim();
        const normalized = trimmed === '' ? undefined : trimmed;
        if (normalized !== value) {
          onCommit(normalized);
        }
      }}
      className={cn(CELL_INPUT_CLASS, className)}
    />
  );
}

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

  // A new batch always starts unfiltered
  useEffect(() => {
    setFilter('todos');
  }, [batchRevision]);

  const filterCounts = useMemo(() => countByFilter(rows), [rows]);
  const visibleRows = useMemo(
    () => (filter === 'todos' ? rows : rows.filter((row) => matchesRowFilter(row, filter))),
    [rows, filter],
  );

  const handleAddRow = () => {
    // Keep the new blank row visible
    setFilter('todos');
    onAddRow();
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-col gap-3 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle>
              Grade de Conferência DMED (
              {filter === 'todos'
                ? `${rows.length} linha${rows.length === 1 ? '' : 's'}`
                : `${visibleRows.length} de ${rows.length} linha${rows.length === 1 ? '' : 's'}`}
              )
            </CardTitle>
            {isDirty && <Badge variant="warning">Editado manualmente</Badge>}
          </div>

          <div className="flex flex-wrap items-center gap-2">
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
              <RotateCcw className="h-4 w-4" />
              Reprocessar
            </Button>

            <Button variant="outline" size="sm" onClick={onExportAudit}>
              <FileSpreadsheet className="h-4 w-4" />
              Relatório Auditoria
            </Button>

            <Button variant="outline" size="sm" onClick={onExportCsv} disabled={rows.length === 0}>
              <Download className="h-4 w-4" />
              Exportar CSV
            </Button>

            <Button size="sm" onClick={onExportXlsx} disabled={rows.length === 0 || isExportingXlsx}>
              <Download className="h-4 w-4" />
              {isExportingXlsx ? 'Gerando XLSX...' : 'Exportar XLSX'}
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-3">
          {exportError && (
            <Alert variant="destructive">
              <AlertDescription>{exportError}</AlertDescription>
            </Alert>
          )}

          <div role="group" aria-label="Filtrar linhas" className="flex flex-wrap gap-2">
            {ROW_FILTERS.map(({ value, label }) => {
              const active = filter === value;
              return (
                <Button
                  key={value}
                  type="button"
                  size="sm"
                  variant={active ? 'default' : 'outline'}
                  aria-pressed={active}
                  onClick={() => setFilter(value)}
                >
                  {label} ({filterCounts[value]})
                </Button>
              );
            })}
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full min-w-[1180px] table-fixed border-collapse text-left text-xs">
              {/* Fixed widths for figures; names share the remaining space */}
              <colgroup>
                <col className="w-[72px]" />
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
                  visibleRows.map((row) => {
                    const needsReview = rowNeedsReview(row);
                    return (
                      <tr
                        key={`${batchRevision}:${row.id}`}
                        data-flagged={needsReview ? 'true' : 'false'}
                        className={cn(
                          'border-b border-l-2 border-slate-100 bg-white transition-colors last:border-b-0 hover:bg-slate-50',
                          needsReview ? 'border-l-amber-400' : 'border-l-transparent',
                        )}
                      >
                        <td className="px-1 py-1">
                          <RequiredTextCellInput
                            ariaLabel={DMED_FIELD_LABELS.nota}
                            value={row.nota}
                            onCommit={(val) => onUpdateRow(row.id, 'nota', val)}
                            className={MONO_CELL_CLASS}
                          />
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
                          <Popover>
                            <PopoverTrigger asChild>
                              <button
                                type="button"
                                aria-label={
                                  needsReview
                                    ? `Revisar auditoria da nota ${row.nota || row.id}`
                                    : `Conferir auditoria da nota ${row.nota || row.id}`
                                }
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
                            </PopoverTrigger>
                            <PopoverContent className="space-y-3 text-xs">
                              <div className="space-y-0.5 border-b border-slate-200 pb-2">
                                <p className="font-medium text-slate-900">
                                  Nota {row.nota || '—'}
                                  {row.numeroCompleto && row.numeroCompleto !== row.nota
                                    ? ` (${row.numeroCompleto})`
                                    : ''}
                                </p>
                                <p className="truncate text-slate-500">
                                  Arquivo: {row.arquivo || 'Linha manual'}
                                </p>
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
                  })
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {issueCount > 0 && (
        <Card>
          <CardHeader className="p-4">
            <button
              type="button"
              aria-expanded={issuesOpen}
              onClick={() => setIssuesOpen((prev) => !prev)}
              className="flex w-full cursor-pointer items-center justify-between text-left"
            >
              <span className="text-sm font-medium text-slate-900">
                Notas ignoradas e erros ({issueCount})
              </span>
              {issuesOpen ? (
                <ChevronUp className="h-4 w-4 text-slate-500" />
              ) : (
                <ChevronDown className="h-4 w-4 text-slate-500" />
              )}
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
