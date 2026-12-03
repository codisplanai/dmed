import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { processBatchInputs, processBatchInputsAsync } from '@/engine/batch';
import {
  ABRASF_202_BOM_XML,
  MULTI_NOTE_LISTA_XML,
  NACIONAL_VALID_XML,
} from '@/engine/__fixtures__/nfseSamples';
import type { DmedRow } from '@/engine/types';
import { AuditGrid } from '@/features/grid/AuditGrid';

const listCompaniesMock = vi.fn();

vi.mock('@/features/companies/companiesApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/companies/companiesApi')>();
  return { ...actual, listCompanies: () => listCompaniesMock() };
});

const { CompaniesPage } = await import('@/features/companies/CompaniesPage');

function company(id: string, razaoSocial: string) {
  return {
    id,
    ownerId: 'u1',
    cnpj: '11222333000181',
    razaoSocial,
    padraoXml: 'auto' as const,
    settings: { dividirMultiplosDependentes: false },
    dmedDeclarante: {},
  };
}

function makeRows(count: number): DmedRow[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `r${i}`,
    nota: String(i + 1),
    numeroCompleto: String(i + 1),
    cpfTitular: '529.982.247-25',
    nomeTitular: `TITULAR ${i + 1}`,
    valorTitularCents: 1000,
    flags: [],
    discriminacao: '',
    arquivo: 'a.xml',
  }));
}

function GridHarness({ count }: { count: number }) {
  const [rows, setRows] = useState(() => makeRows(count));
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
      onAddRow={() => setRows((prev) => [...prev, ...makeRows(1).map((r) => ({ ...r, id: 'novo' }))])}
      onDeleteRow={() => {}}
      onReprocess={() => {}}
      onExportXlsx={() => {}}
      onExportCsv={() => {}}
      onExportAudit={() => {}}
    />
  );
}

describe('otimizações de performance', () => {
  afterEach(() => {
    cleanup();
    listCompaniesMock.mockReset();
  });

  it('processBatchInputsAsync gives exactly the same result as the synchronous pipeline', async () => {
    const inputs = [ABRASF_202_BOM_XML, MULTI_NOTE_LISTA_XML, NACIONAL_VALID_XML].map(
      (content, i) => ({ name: `f${i}.xml`, content }),
    );
    expect(await processBatchInputsAsync(inputs)).toEqual(processBatchInputs(inputs));
  });

  it('AuditGrid shows the first rows at once and then renders every row of a large batch', { timeout: 20000 }, async () => {
    render(<GridHarness count={450} />);
    expect(screen.getAllByLabelText('Nome do Titular').length).toBeLessThan(450);
    await waitFor(() => expect(screen.getAllByLabelText('Nome do Titular')).toHaveLength(450), {
      timeout: 10000,
    });
    expect(screen.getByDisplayValue('TITULAR 450')).toBeInTheDocument();
  });

  it('AuditGrid keeps editing a row working with memoized rows', async () => {
    const user = userEvent.setup();
    render(<GridHarness count={3} />);
    const input = screen.getByDisplayValue('TITULAR 2');
    await user.clear(input);
    await user.type(input, 'NOVO NOME');
    expect(screen.getByDisplayValue('NOVO NOME')).toBeInTheDocument();
    expect(screen.getByDisplayValue('TITULAR 1')).toBeInTheDocument();
  });

  it('CompaniesPage shows the list it already has without a loading state, then refreshes silently', async () => {
    listCompaniesMock.mockResolvedValue([company('c1', 'Clínica A'), company('c2', 'Clínica B')]);
    render(<CompaniesPage initialCompanies={[company('c1', 'Clínica A')]} />);
    expect(screen.getByText('Clínica A')).toBeInTheDocument();
    expect(screen.queryByText(/Carregando empresas/i)).not.toBeInTheDocument();
    expect(await screen.findByText('Clínica B')).toBeInTheDocument();
    expect(listCompaniesMock).toHaveBeenCalledTimes(1);
  });
});
