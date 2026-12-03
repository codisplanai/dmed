import { useEffect, useState } from 'react';
import { Input } from '@/components/ui/input';
import { parseBrMoneyCents } from '@/engine/br';
import type { Flag } from '@/engine/types';
import { cn } from '@/lib/utils';

export const FLAG_DETAILS: Record<Flag, { label: string; description: string }> = {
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

export function formatMoneyDraft(cents: number | undefined): string {
  if (cents === undefined) return '';
  return (cents / 100).toFixed(2).replace('.', ',');
}

/** Display format with thousand separators, e.g. 1.270,00 */
export function formatMoneyDisplay(cents: number | undefined): string {
  if (cents === undefined) return '';
  return (cents / 100).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/** Grid cells read as table text until hovered or focused. */
export const CELL_INPUT_CLASS =
  'h-8 border-transparent bg-transparent px-2 shadow-none hover:border-slate-200 focus-visible:border-slate-300 focus-visible:bg-white focus-visible:ring-2 focus-visible:ring-slate-900/10 focus-visible:ring-offset-0';
export const MONO_CELL_CLASS = 'font-mono text-[13px] tabular-nums';

export function MoneyCellInput({
  valueCents,
  ariaLabel,
  placeholder,
  className,
  onCommit,
}: {
  valueCents: number | undefined;
  ariaLabel: string;
  placeholder?: string;
  className?: string;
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
      placeholder={placeholder}
      value={draft}
      onFocus={() => {
        setIsFocused(true);
        setDraft(formatMoneyDraft(valueCents));
      }}
      onChange={handleChange}
      onBlur={handleBlur}
      className={cn(CELL_INPUT_CLASS, MONO_CELL_CLASS, 'text-right', className)}
    />
  );
}

export function RequiredTextCellInput({
  value,
  ariaLabel,
  placeholder,
  className,
  onCommit,
}: {
  value: string;
  ariaLabel: string;
  placeholder?: string;
  className?: string;
  onCommit: (next: string) => void;
}) {
  return (
    <Input
      type="text"
      aria-label={ariaLabel}
      placeholder={placeholder}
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

export function OptionalTextCellInput({
  value,
  ariaLabel,
  placeholder,
  className,
  onCommit,
}: {
  value: string | undefined;
  ariaLabel: string;
  placeholder?: string;
  className?: string;
  onCommit: (next: string | undefined) => void;
}) {
  return (
    <Input
      type="text"
      aria-label={ariaLabel}
      placeholder={placeholder}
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

