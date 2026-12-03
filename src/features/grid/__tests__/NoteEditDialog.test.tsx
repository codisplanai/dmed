import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import type { DmedRow } from '@/engine/types';
import { AuditGrid } from '../AuditGrid';

function makeRow(overrides: Partial<DmedRow>): DmedRow {
  return {
    id: 'r',
    nota: '10',
    numeroCompleto: '2026000000010',
    cpfTitular: '529.982.247-25',
    nomeTitular: 'MARIA TITULAR',
    flags: [],
    discriminacao: 'CONSULTA ORIGINAL',
    arquivo: 'nota-10.xml',
    ...overrides,
  };
}

function GridHarness({ initialRows }: { initialRows: DmedRow[] }) {
  const [rows, setRows] = useState(initialRows);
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
      onMutateRows={(updater) => setRows(updater)}
      onAddRow={() => {}}
      onDeleteRow={(id) => setRows((prev) => prev.filter((r) => r.id !== id))}
      onReprocess={() => {}}
      onExportXlsx={() => {}}
      onExportCsv={() => {}}
      onExportAudit={() => {}}
    />
  );
}

describe('AuditGrid hover audit + NoteEditDialog', () => {
  afterEach(cleanup);

  it('shows audit popover on hover and opens edit modal on click of status or nota number', async () => {
    const user = userEvent.setup();
    const okRow = makeRow({
      id: 'n1:0',
      nota: '1328',
      numeroCompleto: '2026000001328',
      valorTitularCents: 48000,
      valorNotaCents: 48000,
      discriminacao: 'CONSULTA PEDIATRICA ORIGINAL',
      arquivo: 'nota-1328.xml',
    });

    render(<GridHarness initialRows={[okRow]} />);

    const auditBtn = screen.getByRole('button', { name: /auditoria da nota 1328/i });
    await user.hover(auditBtn);

    expect(await screen.findByText('CONSULTA PEDIATRICA ORIGINAL')).toBeInTheDocument();
    expect(screen.queryByLabelText('Número da Nota')).not.toBeInTheDocument();

    // Clicking audit button opens modal
    await user.click(auditBtn);
    const dialog = await screen.findByRole('dialog', { name: /nota 1328/i });
    expect(within(dialog).getByText('CONSULTA PEDIATRICA ORIGINAL')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Número da Nota')).toHaveValue('1328');

    // Close and open via clicking the Nota button in the grid
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: /nota 1328/i })).not.toBeInTheDocument();

    const notaBtn = screen.getByRole('button', { name: /editar nota 1328/i });
    await user.click(notaBtn);
    expect(await screen.findByRole('dialog', { name: /nota 1328/i })).toBeInTheDocument();
  });

  it('edits all lines of a multi-dependent note together with auto-save and split quick actions', async () => {
    const user = userEvent.setup();
    const multiRows: DmedRow[] = [
      makeRow({
        id: 'n2:0',
        nota: '200',
        numeroCompleto: '2026000000200',
        arquivo: 'nota-200.xml',
        valorTitularCents: 10000,
        valorNotaCents: 10000,
        flags: ['multiplos_sem_valor'],
        discriminacao: 'VACINAS LUCAS E SOFIA',
      }),
      makeRow({
        id: 'n2:1',
        nota: '200',
        numeroCompleto: '2026000000200',
        arquivo: 'nota-200.xml',
        nomeDependente: 'LUCAS',
        valorNotaCents: 10000,
        flags: ['multiplos_sem_valor'],
        discriminacao: 'VACINAS LUCAS E SOFIA',
      }),
      makeRow({
        id: 'n2:2',
        nota: '200',
        numeroCompleto: '2026000000200',
        arquivo: 'nota-200.xml',
        nomeDependente: 'SOFIA',
        valorNotaCents: 10000,
        flags: ['multiplos_sem_valor'],
        discriminacao: 'VACINAS LUCAS E SOFIA',
      }),
    ];

    render(<GridHarness initialRows={multiRows} />);

    await user.click(screen.getAllByRole('button', { name: /editar nota 200/i })[0]);
    const dialog = await screen.findByRole('dialog');

    // Shows both dependents together in the same modal
    const depInputs = within(dialog).getAllByLabelText('Nome do Dependente');
    expect(depInputs).toHaveLength(2);
    expect(depInputs[0]).toHaveValue('LUCAS');
    expect(depInputs[1]).toHaveValue('SOFIA');

    // Shared titular name edit auto-saves to every row of the note
    const titularInput = within(dialog).getByLabelText('Nome do Titular');
    await user.clear(titularInput);
    await user.type(titularInput, 'MARIA ATUALIZADA');

    // Quick action: divide total among dependents -> 50,00 each, removes titular row
    await user.click(within(dialog).getByRole('button', { name: /dividir p\/ dependentes/i }));

    const depValues = within(dialog).getAllByLabelText('Valor do Serviço (Dependente)');
    expect(depValues[0]).toHaveValue('50,00');
    expect(depValues[1]).toHaveValue('50,00');
    expect(within(dialog).queryByLabelText('Valor do Serviço (Titular)')).not.toBeInTheDocument();

    // Close modal and verify auto-saved grid state (2 rows, synced titular name, split values)
    await user.keyboard('{Escape}');
    const gridTitulares = screen.getAllByLabelText('Nome do Titular');
    expect(gridTitulares).toHaveLength(2);
    expect(gridTitulares.every((el) => (el as HTMLInputElement).value === 'MARIA ATUALIZADA')).toBe(
      true,
    );
  });

  it('supports remainder-to-titular, adding a dependent, and quick calculator inside modal', async () => {
    const user = userEvent.setup();
    const rows: DmedRow[] = [
      makeRow({
        id: 'n3:0',
        nota: '300',
        numeroCompleto: '2026000000300',
        arquivo: 'nota-300.xml',
        nomeDependente: 'PEDRO',
        valorDependenteCents: 30000,
        valorNotaCents: 50000,
      }),
    ];

    render(<GridHarness initialRows={rows} />);
    await user.click(screen.getByRole('button', { name: /editar nota 300/i }));
    const dialog = await screen.findByRole('dialog');

    // Allocate remainder (200,00) to titular
    await user.click(within(dialog).getByRole('button', { name: /restante p\/ titular/i }));
    expect(within(dialog).getByLabelText('Valor do Serviço (Titular)')).toHaveValue('200,00');

    // Add another dependent
    await user.click(within(dialog).getByRole('button', { name: /adicionar dependente/i }));
    expect(within(dialog).getAllByLabelText('Nome do Dependente')).toHaveLength(2);

    // Quick calculator
    await user.click(within(dialog).getByRole('button', { name: /calculadora/i }));
    const calcInput = within(dialog).getByLabelText(/expressão da calculadora/i);
    await user.type(calcInput, '150,50 + 49,50{Enter}');
    expect(within(dialog).getByTestId('calc-result')).toHaveTextContent('200,00');
  });

  it('navigates between filtered notes with only ArrowUp/ArrowDown and ignores ArrowLeft/ArrowRight', async () => {
    const user = userEvent.setup();
    const rows: DmedRow[] = [
      makeRow({
        id: 'ok:0',
        nota: '101',
        numeroCompleto: '101',
        arquivo: '101.xml',
        nomeTitular: 'ANA OK',
        valorTitularCents: 10000,
        flags: [],
      }),
      makeRow({
        id: 'rev1:0',
        nota: '102',
        numeroCompleto: '102',
        arquivo: '102.xml',
        nomeTitular: 'BIA REVISAR',
        valorTitularCents: 20000,
        flags: ['so_nome'],
      }),
      makeRow({
        id: 'rev1:1',
        nota: '102',
        numeroCompleto: '102',
        arquivo: '102.xml',
        nomeTitular: 'BIA REVISAR',
        nomeDependente: 'DEP BIA',
        flags: ['so_nome'],
      }),
      makeRow({
        id: 'rev2:0',
        nota: '103',
        numeroCompleto: '103',
        arquivo: '103.xml',
        nomeTitular: 'CARLOS REVISAR',
        valorTitularCents: 30000,
        flags: ['cpf_invalido'],
      }),
    ];

    render(<GridHarness initialRows={rows} />);

    // Activate Revisar filter (notes 102 and 103 only; 102 has 2 rows but counts as 1 note)
    const bar = screen.getByRole('group', { name: /filtrar linhas/i });
    await user.click(within(bar).getByRole('button', { name: /revisar/i }));

    await user.click(screen.getAllByRole('button', { name: /editar nota 102/i })[0]);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/1 de 2 · Revisar/)).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Nome do Titular')).toHaveValue('BIA REVISAR');

    // ArrowRight / ArrowLeft must NOT navigate notes
    await user.keyboard('{ArrowRight}');
    expect(within(dialog).getByLabelText('Nome do Titular')).toHaveValue('BIA REVISAR');
    await user.keyboard('{ArrowLeft}');
    expect(within(dialog).getByLabelText('Nome do Titular')).toHaveValue('BIA REVISAR');

    // ArrowDown moves to note 103 (skips duplicate row of 102 and skips filtered-out 101)
    await user.keyboard('{ArrowDown}');
    expect(within(dialog).getByText(/2 de 2 · Revisar/)).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Nome do Titular')).toHaveValue('CARLOS REVISAR');

    // ArrowUp moves back to note 102
    await user.keyboard('{ArrowUp}');
    expect(within(dialog).getByText(/1 de 2 · Revisar/)).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Nome do Titular')).toHaveValue('BIA REVISAR');
  });

  it('keeps note open while editing under Informações vazias filter without vanishing mid-edit', async () => {
    const user = userEvent.setup();
    const rows: DmedRow[] = [
      makeRow({
        id: 'v1:0',
        nota: '401',
        numeroCompleto: '401',
        arquivo: '401.xml',
        nomeDependente: 'DEP VAZIO',
        nascDependente: '01/01/2020',
        valorNotaCents: 50000,
      }),
    ];

    render(<GridHarness initialRows={rows} />);
    const bar = screen.getByRole('group', { name: /filtrar linhas/i });
    await user.click(within(bar).getByRole('button', { name: /informações vazias/i }));

    await user.click(screen.getByRole('button', { name: /editar nota 401/i }));
    const dialog = await screen.findByRole('dialog');

    const valorDep = within(dialog).getByLabelText('Valor do Serviço (Dependente)');
    await user.type(valorDep, '500,00');
    await user.tab();

    // Modal stays open on note 401 so user isn't kicked out mid-edit
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Valor do Serviço (Dependente)')).toHaveValue('500,00');
  });
});
