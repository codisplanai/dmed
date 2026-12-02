import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DmedRow } from '@/engine/types';
import { AuditGrid, type AuditGridProps } from '../AuditGrid';

function row(overrides: Partial<DmedRow>): DmedRow {
  return {
    id: 'r',
    nota: '1',
    numeroCompleto: '1',
    cpfTitular: '529.982.247-25',
    nomeTitular: 'TITULAR',
    flags: [],
    discriminacao: '',
    arquivo: 'a.xml',
    ...overrides,
  };
}

const INITIAL_ROWS: DmedRow[] = [
  row({ id: 'ok', nomeTitular: 'ANA OK', valorTitularCents: 1000 }),
  row({ id: 'rev', nomeTitular: 'BIA REVISAR', valorTitularCents: 1000, flags: ['so_nome'] }),
  row({
    id: 'vaz',
    nomeTitular: 'CAIO VAZIO',
    nomeDependente: 'DEP',
    nascDependente: '01/01/2020',
    flags: ['multiplos_sem_valor'],
  }),
];

function Harness({ onExportCsv }: { onExportCsv: AuditGridProps['onExportCsv'] }) {
  const [rows, setRows] = useState(INITIAL_ROWS);
  return (
    <AuditGrid
      batchRevision={1}
      rows={rows}
      skipped={[]}
      errors={[]}
      isDirty={false}
      hasFilesInMemory={false}
      isProcessing={false}
      isExportingXlsx={false}
      exportError={null}
      onUpdateRow={(id, field, value) =>
        setRows((prev) => prev.map((r) => (r.id === id ? { ...r, [field]: value } : r)))
      }
      onAddRow={() => {}}
      onDeleteRow={() => {}}
      onReprocess={() => {}}
      onExportXlsx={() => {}}
      onExportCsv={onExportCsv}
      onExportAudit={() => {}}
    />
  );
}

function visibleTitulares(): string[] {
  return screen
    .getAllByLabelText(/nome do titular/i)
    .map((el) => (el as HTMLInputElement).value);
}

describe('AuditGrid filters', () => {
  afterEach(cleanup);

  it('shows counts, filters rows, keeps export unfiltered and drops fixed rows from "vazias"', async () => {
    const user = userEvent.setup();
    const onExportCsv = vi.fn();
    render(<Harness onExportCsv={onExportCsv} />);

    const bar = screen.getByRole('group', { name: /filtrar linhas/i });
    expect(within(bar).getByRole('button', { name: /todos \(3\)/i })).toHaveAttribute('aria-pressed', 'true');
    expect(within(bar).getByRole('button', { name: /revisar \(2\)/i })).toBeInTheDocument();
    expect(within(bar).getByRole('button', { name: /ok \(1\)/i })).toBeInTheDocument();
    expect(within(bar).getByRole('button', { name: /informações vazias \(1\)/i })).toBeInTheDocument();
    expect(visibleTitulares()).toEqual(['ANA OK', 'BIA REVISAR', 'CAIO VAZIO']);

    await user.click(within(bar).getByRole('button', { name: /revisar/i }));
    expect(visibleTitulares()).toEqual(['BIA REVISAR', 'CAIO VAZIO']);
    expect(screen.getByText(/2 de 3 linhas/i)).toBeInTheDocument();

    await user.click(within(bar).getByRole('button', { name: /^ok/i }));
    expect(visibleTitulares()).toEqual(['ANA OK']);

    await user.click(screen.getByRole('button', { name: /exportar csv/i }));
    expect(onExportCsv).toHaveBeenCalledTimes(1);

    await user.click(within(bar).getByRole('button', { name: /informações vazias/i }));
    expect(visibleTitulares()).toEqual(['CAIO VAZIO']);

    const valorDep = screen.getByLabelText(/valor do serviço \(dependente\)/i);
    await user.type(valorDep, '500,00');
    await user.tab();

    expect(screen.queryAllByLabelText(/nome do titular/i)).toHaveLength(0);
    expect(screen.getByText(/nenhuma linha neste filtro/i)).toBeInTheDocument();
    expect(within(bar).getByRole('button', { name: /informações vazias \(0\)/i })).toBeInTheDocument();
  });

  it('renders solo valor_total_atribuido row as OK without review flag styling', () => {
    const soloRow = row({
      id: 'solo',
      nomeTitular: 'SOLO OK',
      nomeDependente: 'DEP',
      cpfDependente: '111.444.777-35',
      valorDependenteCents: 1000,
      flags: ['valor_total_atribuido'],
    });
    render(
      <AuditGrid
        batchRevision={1}
        rows={[soloRow]}
        skipped={[]}
        errors={[]}
        isDirty={false}
        hasFilesInMemory={false}
        isProcessing={false}
        isExportingXlsx={false}
        exportError={null}
        onUpdateRow={() => {}}
        onAddRow={() => {}}
        onDeleteRow={() => {}}
        onReprocess={() => {}}
        onExportXlsx={() => {}}
        onExportCsv={() => {}}
        onExportAudit={() => {}}
      />,
    );

    const bar = screen.getByRole('group', { name: /filtrar linhas/i });
    expect(within(bar).getByRole('button', { name: /revisar \(0\)/i })).toBeInTheDocument();
    expect(within(bar).getByRole('button', { name: /^ok \(1\)/i })).toBeInTheDocument();

    const bodyRow = screen.getAllByRole('row')[1];
    expect(bodyRow).toHaveAttribute('data-flagged', 'false');
    expect(within(bodyRow).getByText('OK')).toBeInTheDocument();
  });

  it('opens the audit popover with original discrimination when clicking OK on a clean row', async () => {
    const user = userEvent.setup();
    const okRow = row({
      id: 'clean',
      nota: '1328',
      numeroCompleto: '2026000001328',
      valorTitularCents: 48000,
      discriminacao: 'CONSULTA PEDIATRICA ORIGINAL',
      arquivo: 'nota-1328.xml',
      flags: [],
    });

    render(
      <AuditGrid
        batchRevision={1}
        rows={[okRow]}
        skipped={[]}
        errors={[]}
        isDirty={false}
        hasFilesInMemory={false}
        isProcessing={false}
        isExportingXlsx={false}
        exportError={null}
        onUpdateRow={() => {}}
        onAddRow={() => {}}
        onDeleteRow={() => {}}
        onReprocess={() => {}}
        onExportXlsx={() => {}}
        onExportCsv={() => {}}
        onExportAudit={() => {}}
      />,
    );

    const bodyRow = screen.getAllByRole('row')[1];
    expect(bodyRow).toHaveAttribute('data-flagged', 'false');

    await user.click(within(bodyRow).getByRole('button', { name: /auditoria da nota 1328/i }));

    expect(await screen.findByText('Nota 1328 (2026000001328)')).toBeInTheDocument();
    expect(screen.getByText('Arquivo: nota-1328.xml')).toBeInTheDocument();
    expect(screen.getByText('CONSULTA PEDIATRICA ORIGINAL')).toBeInTheDocument();
  });
});
