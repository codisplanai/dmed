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
    <section aria-label="Resumo do processamento" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
      {items.map((item) => (
        <Card
          key={item.testId}
          data-testid={item.testId}
          className={cn('wide' in item && 'sm:col-span-2 lg:col-span-2')}
        >
          <CardHeader className="p-4 pb-1">
            <CardTitle className="text-[13px] font-normal text-slate-500">{item.label}</CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-1">
            <p className={cn('font-mono text-[28px] leading-none font-medium tabular-nums', item.accent)}>
              {item.value}
            </p>
          </CardContent>
        </Card>
      ))}
    </section>
  );
}
