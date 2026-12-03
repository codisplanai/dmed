import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatBrl } from '@/engine/br';
import type { BatchStats } from '@/engine/types';
import { cn } from '@/lib/utils';

export interface SummaryCardsProps {
  stats: BatchStats;
  liveReviewCount: number;
}

export function SummaryCards({ stats, liveReviewCount }: SummaryCardsProps) {
  const items = [
    {
      testId: 'summary-xmls-lidos',
      label: 'XMLs lidos',
      value: String(stats.arquivosLidos),
      accent: 'text-slate-900',
    },
    {
      testId: 'summary-notas-validas',
      label: 'Notas válidas (CPF)',
      value: String(stats.notasValidas),
      accent: 'text-slate-900',
    },
    {
      testId: 'summary-notas-ignoradas',
      label: 'Notas ignoradas',
      value: String(stats.notasIgnoradas),
      accent: 'text-slate-900',
    },
    {
      testId: 'summary-revisao',
      label: 'Revisão sugerida',
      value: String(liveReviewCount),
      accent: liveReviewCount > 0 ? 'text-amber-700' : 'text-slate-900',
      highlight: liveReviewCount > 0,
    },
    {
      testId: 'summary-valor-total',
      label: 'Valor total',
      value: formatBrl(stats.valorTotalCents),
      accent: 'text-slate-900',
      wide: true,
    },
  ] as const;

  return (
    <section
      aria-label="Resumo do processamento"
      className="animate-rise-in grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-6"
    >
      {items.map((item) => (
        <Card
          key={item.testId}
          data-testid={item.testId}
          className={cn(
            'transition-colors',
            'wide' in item && 'col-span-2',
            'highlight' in item && item.highlight && 'border-amber-200 bg-amber-50',
          )}
        >
          <CardHeader className="p-3 pb-1 sm:p-4 sm:pb-1">
            <CardTitle className="text-xs font-normal tracking-normal text-slate-500 sm:text-[13px]">
              {item.label}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-3 pt-1 sm:p-4 sm:pt-1">
            <p
              className={cn(
                'font-mono text-2xl leading-none font-medium tabular-nums sm:text-[28px]',
                item.accent,
              )}
            >
              {item.value}
            </p>
          </CardContent>
        </Card>
      ))}
    </section>
  );
}
