import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import {
  ABRASF_10_PREFIXED_XML,
  ABRASF_202_BOM_XML,
  MALFORMED_XML,
  NACIONAL_CANCEL_EVENT_XML,
  NACIONAL_VALID_XML,
  SUBSTITUTED_BASE_310_XML,
  SUBSTITUTING_313_XML,
} from '../__fixtures__/nfseSamples';
import { expandUploadedFiles, processBatchFiles, processBatchInputs } from '../batch';

const REVIEW_FLAG_XML = `<?xml version="1.0" encoding="UTF-8"?>
<CompNfse xmlns="http://www.abrasf.org.br/nfse.xsd">
  <Nfse>
    <InfNfse>
      <Numero>202600000000900</Numero>
      <DeclaracaoPrestacaoServico>
        <InfDeclaracaoPrestacaoServico>
          <Servico>
            <Valores><ValorServicos>200.00</ValorServicos></Valores>
            <Discriminacao>CONSULTA; PACIENTE: LUCAS TESTE</Discriminacao>
          </Servico>
          <Tomador>
            <IdentificacaoTomador><CpfCnpj><Cpf>52998224725</Cpf></CpfCnpj></IdentificacaoTomador>
            <RazaoSocial>MARIA CLARA TESTE</RazaoSocial>
          </Tomador>
        </InfDeclaracaoPrestacaoServico>
      </DeclaracaoPrestacaoServico>
    </InfNfse>
  </Nfse>
</CompNfse>`;

describe('processBatchInputs', () => {
  it('computes stats, handles cross-file substitution and cancel events, and collects XML errors', () => {
    const result = processBatchInputs([
      { name: 'nota202.xml', content: ABRASF_202_BOM_XML }, // 95050 cents, 1 dep with value=950.50 -> 0 flags
      { name: 'nota10.xml', content: ABRASF_10_PREFIXED_XML }, // 42000 cents, 0 deps -> 0 flags
      { name: 'nacional.xml', content: NACIONAL_VALID_XML }, // canceled by cancel.xml
      { name: 'cancel.xml', content: NACIONAL_CANCEL_EVENT_XML },
      { name: 'base310.xml', content: SUBSTITUTED_BASE_310_XML }, // substituted by sub313.xml
      { name: 'sub313.xml', content: SUBSTITUTING_313_XML }, // 55000 cents, 0 deps -> 0 flags
      { name: 'review.xml', content: REVIEW_FLAG_XML }, // 20000 cents, 1 dep without value -> valor_total_atribuido + so_nome
      { name: 'broken.xml', content: MALFORMED_XML },
    ]);

    expect(result.errors).toHaveLength(1);
    expect(result.errors[0].arquivo).toBe('broken.xml');
    expect(result.skipped.map((s) => s.nota).sort()).toEqual(['310', '42']);
    expect(result.stats).toEqual({
      arquivosLidos: 8,
      notasValidas: 4,
      notasIgnoradas: 2,
      linhasComRevisao: 1,
      valorTotalCents: 95050 + 42000 + 55000 + 20000,
    });
    expect(result.rows).toHaveLength(4);
    const row8 = result.rows.find((r) => r.nota === '8');
    expect(row8).toMatchObject({
      nomeDependente: 'ANA PAULA',
      cpfDependente: '111.444.777-35',
      valorDependenteCents: 95050,
      flags: [],
    });
    expect(row8?.valorTitularCents).toBeUndefined();
  });

  it('does not count solo valor_total_atribuido in stats.linhasComRevisao', () => {
    const soloAutoXml = REVIEW_FLAG_XML.replace(
      'CONSULTA; PACIENTE: LUCAS TESTE',
      'CONSULTA; PACIENTE: LUCAS TESTE CPF 111.444.777-35 DN 01/02/2020',
    );
    const result = processBatchInputs([{ name: 'solo.xml', content: soloAutoXml }]);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].flags).toEqual(['valor_total_atribuido']);
    expect(result.stats.linhasComRevisao).toBe(0);
  });

  it('flags titular row for review when a non-tomador CPF cannot be linked to any dependent', () => {
    const unlinkedXml = REVIEW_FLAG_XML.replace(
      'CONSULTA; PACIENTE: LUCAS TESTE',
      'CONSULTA MEDICA CPF 111.444.777-35',
    );
    const result = processBatchInputs([{ name: 'unlinked.xml', content: unlinkedXml }]);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].nomeDependente).toBeUndefined();
    expect(result.rows[0].flags).toContain('evidencia_nao_vinculada');
    expect(result.stats.linhasComRevisao).toBe(1);
  });
});

describe('expandUploadedFiles & processBatchFiles', () => {
  it('expands XMLs inside ZIP while silently ignoring __MACOSX, directories, .pdf, and non-XML files', async () => {
    const zip = new JSZip();
    zip.folder('notas');
    zip.file('notas/abrasf.xml', ABRASF_202_BOM_XML);
    zip.file('notas/review.XML', REVIEW_FLAG_XML);
    zip.file('notas/comprovante.pdf', 'pdf-bytes');
    zip.file('__MACOSX/notas/._abrasf.xml', 'garbage');
    zip.file('nested/__MACOSX/foo.xml', ABRASF_10_PREFIXED_XML);

    const zipBytes = await zip.generateAsync({ type: 'arraybuffer' });
    const zipFile = new File([zipBytes], 'lote.zip', { type: 'application/zip' });
    const directXml = new File([ABRASF_10_PREFIXED_XML], 'avulsa.xml', { type: 'text/xml' });
    const ignoredPdf = new File(['%PDF-1.4'], 'resumo.pdf', { type: 'application/pdf' });

    const expanded = await expandUploadedFiles([zipFile, directXml, ignoredPdf]);
    expect(expanded.errors).toEqual([]);
    expect(expanded.inputs.map((i) => i.name).sort()).toEqual([
      'avulsa.xml',
      'notas/abrasf.xml',
      'notas/review.XML',
    ]);

    const result = await processBatchFiles([zipFile, directXml, ignoredPdf]);
    expect(result.errors).toEqual([]);
    expect(result.stats).toEqual({
      arquivosLidos: 3,
      notasValidas: 3,
      notasIgnoradas: 0,
      linhasComRevisao: 1,
      valorTotalCents: 95050 + 20000 + 42000,
    });
  });

  it('reports corrupt zip in errors without aborting valid XML files', async () => {
    const corruptZip = new File([new Uint8Array([1, 2, 3, 4, 5])], 'corrompido.zip', {
      type: 'application/zip',
    });
    const validXml = new File([ABRASF_10_PREFIXED_XML], 'valida.xml', { type: 'text/xml' });

    const result = await processBatchFiles([corruptZip, validXml]);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0].arquivo).toBe('corrompido.zip');
    expect(result.stats.notasValidas).toBe(1);
    expect(result.stats.valorTotalCents).toBe(42000);
  });

  it('applies parser settings: same-service dependents split the total, default keeps original', () => {
    const xml = REVIEW_FLAG_XML.replace(
      'CONSULTA; PACIENTE: LUCAS TESTE',
      'VACINAS PARA OS MENORES; LUCAS TESTE DN 01/02/2020; PNEUMO 20V; LIA TESTE DN 03/04/2021; PNEUMO 20V',
    ).replace('200.00', '200.01');
    const inputs = [{ name: 'multi.xml', content: xml }];

    const original = processBatchInputs(inputs);
    expect(original.rows).toHaveLength(3);
    expect(original.rows[0].valorTitularCents).toBe(20001);

    const split = processBatchInputs(inputs, { dividirMultiplosDependentes: true });
    expect(split.rows.map((r) => [r.nomeDependente, r.valorDependenteCents])).toEqual([
      ['LUCAS TESTE', 10001],
      ['LIA TESTE', 10000],
    ]);
    expect(split.stats.valorTotalCents).toBe(20001);
  });
});
