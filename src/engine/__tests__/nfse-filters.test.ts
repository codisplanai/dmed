import { describe, expect, it } from 'vitest';
import {
  ABRASF_10_PREFIXED_XML,
  ABRASF_202_BOM_XML,
  CANCELED_BY_SITUACAO_2_AND_CNPJ_XML,
  CANCELED_BY_STATUS_TEXT_XML,
  CANCELED_BY_TAG_XML,
  INLINE_SUBSTITUIDA_XML,
  MALFORMED_XML,
  MISSING_TOMADOR_CPF_XML,
  MULTI_NOTE_LISTA_XML,
  NACIONAL_CANCEL_EVENT_TPEVENTO_XML,
  NACIONAL_CANCEL_EVENT_XML,
  NACIONAL_VALID_XML,
  NON_NFSE_XML,
  SUBSTITUTED_BASE_310_XML,
  SUBSTITUTING_313_XML,
  TOMADOR_CNPJ_XML,
} from '../__fixtures__/nfseSamples';
import { filterNfseDocs } from '../filters';
import { parseNfseXml } from '../nfse';
import {
  getDirectChild,
  getElementsByLocalName,
  getFirstDescendant,
  getFirstText,
  parseXmlDocument,
} from '../xml';

describe('xml helpers (namespace-agnostic & BOM-safe)', () => {
  it('strips UTF-8 BOM and parses XML with default namespace', () => {
    const doc = parseXmlDocument(ABRASF_202_BOM_XML);
    expect(doc).not.toBeNull();
    const infNfse = getFirstDescendant(doc!, ['InfNfse']);
    expect(infNfse).not.toBeNull();
    const numeroEl = getDirectChild(infNfse!, ['Numero']);
    expect(numeroEl?.textContent?.trim()).toBe('202600000000008');
  });

  it('finds elements ignoring namespace prefixes like ns2:', () => {
    const doc = parseXmlDocument(ABRASF_10_PREFIXED_XML);
    expect(doc).not.toBeNull();
    expect(getElementsByLocalName(doc!, 'CompNfse')).toHaveLength(1);
    expect(getFirstText(doc!, ['RazaoSocial', 'NomeRazaoSocial'])).toBe('JOAO PEDRO TESTE');
  });

  it('returns null for malformed or empty XML', () => {
    expect(parseXmlDocument(MALFORMED_XML)).toBeNull();
    expect(parseXmlDocument('')).toBeNull();
    expect(parseXmlDocument('\uFEFF   ')).toBeNull();
  });
});

describe('parseNfseXml', () => {
  it('parses ABRASF 2.02 with BOM, picking InfNfse direct Numero instead of Endereco/Numero', () => {
    const res = parseNfseXml(ABRASF_202_BOM_XML, 'abrasf202.xml');
    expect(res.error).toBeUndefined();
    expect(res.cancelEventKeys).toEqual([]);
    expect(res.docs).toHaveLength(1);
    expect(res.docs[0]).toEqual({
      fileName: 'abrasf202.xml',
      numeroCompleto: '202600000000008',
      numero: '8',
      prestadorCnpj: '11222333000181',
      tomador: {
        tipo: 'CPF',
        doc: '52998224725',
        nome: 'MARIA CLARA TESTE',
      },
      valorTotalCents: 95050,
      discriminacao: 'CONSULTA MEDICA; DEP: ANA PAULA (CPF 111.444.777-35) 950,50',
      cancelada: false,
      substituiNumero: undefined,
      substituidaPor: undefined,
      chaveAcesso: undefined,
      layout: 'abrasf',
    });
  });

  it('parses ABRASF 1.0 prefixed XML and falls back to ValorLiquidoNfse', () => {
    const res = parseNfseXml(ABRASF_10_PREFIXED_XML, 'abrasf10.xml');
    expect(res.error).toBeUndefined();
    expect(res.docs).toHaveLength(1);
    expect(res.docs[0]).toMatchObject({
      fileName: 'abrasf10.xml',
      numeroCompleto: '00001045',
      numero: '1045',
      prestadorCnpj: '12345678000195',
      tomador: {
        tipo: 'CPF',
        doc: '11144477735',
        nome: 'JOAO PEDRO TESTE',
      },
      valorTotalCents: 42000,
      discriminacao: 'ATENDIMENTO CLINICO',
      cancelada: false,
      layout: 'abrasf',
    });
  });

  it('parses NFS-e Nacional XML stripping NFS prefix from infNFSe Id', () => {
    const res = parseNfseXml(NACIONAL_VALID_XML, 'nacional.xml');
    expect(res.error).toBeUndefined();
    expect(res.docs).toHaveLength(1);
    expect(res.docs[0]).toEqual({
      fileName: 'nacional.xml',
      numeroCompleto: '42',
      numero: '42',
      prestadorCnpj: '11222333000181',
      tomador: {
        tipo: 'CPF',
        doc: '12345678909',
        nome: 'CARLOS EDUARDO TESTE',
      },
      valorTotalCents: 38025,
      discriminacao: 'SESSAO DE TERAPIA',
      cancelada: false,
      substituiNumero: undefined,
      substituidaPor: undefined,
      chaveAcesso: '2928703221122233300018100000000000004226011234567890',
      layout: 'nacional',
    });
  });

  it('parses multi-note ListaNfse XML into multiple NfseDoc entries', () => {
    const res = parseNfseXml(MULTI_NOTE_LISTA_XML, 'lote.xml');
    expect(res.error).toBeUndefined();
    expect(res.docs).toHaveLength(2);
    expect(res.docs.map((d) => d.numero)).toEqual(['101', '102']);
  });

  it('parses Nacional cancel events (e101101 or tpEvento=101101) with 0 docs and 0 errors', () => {
    const res1 = parseNfseXml(NACIONAL_CANCEL_EVENT_XML, 'evt1.xml');
    expect(res1.error).toBeUndefined();
    expect(res1.docs).toEqual([]);
    expect(res1.cancelEventKeys).toEqual(['2928703221122233300018100000000000004226011234567890']);

    const res2 = parseNfseXml(NACIONAL_CANCEL_EVENT_TPEVENTO_XML, 'evt2.xml');
    expect(res2.error).toBeUndefined();
    expect(res2.docs).toEqual([]);
    expect(res2.cancelEventKeys).toEqual(['2928703221122233300018100000000000004226011234567890']);
  });

  it('shortens 13-digit 20xx-prefixed InfNfse Numero while preserving numeroCompleto', () => {
    const xml13 = ABRASF_202_BOM_XML.replace('202600000000008', '2026000001313');
    const res = parseNfseXml(xml13, '1313.xml');
    expect(res.error).toBeUndefined();
    expect(res.docs).toHaveLength(1);
    expect(res.docs[0].numeroCompleto).toBe('2026000001313');
    expect(res.docs[0].numero).toBe('1313');
  });

  it('returns "Arquivo X: XML inválido" for malformed or non-NFSe XML', () => {
    const malformed = parseNfseXml(MALFORMED_XML, 'quebrado.xml');
    expect(malformed.docs).toEqual([]);
    expect(malformed.error).toBe('Arquivo quebrado.xml: XML inválido');

    const nonNfse = parseNfseXml(NON_NFSE_XML, 'outro.xml');
    expect(nonNfse.docs).toEqual([]);
    expect(nonNfse.error).toBe('Arquivo outro.xml: XML inválido');
  });
});

describe('filterNfseDocs', () => {
  it('skips Tomador CNPJ and Tomador sem CPF with exact messages', () => {
    const docs = [
      ...parseNfseXml(ABRASF_202_BOM_XML, 'valid.xml').docs,
      ...parseNfseXml(TOMADOR_CNPJ_XML, 'cnpj.xml').docs,
      ...parseNfseXml(MISSING_TOMADOR_CPF_XML, 'semcpf.xml').docs,
    ];

    const result = filterNfseDocs(docs, new Set());
    expect(result.valid).toHaveLength(1);
    expect(result.valid[0].numero).toBe('8');
    expect(result.skipped).toEqual([
      {
        arquivo: 'cnpj.xml',
        nota: '201',
        numeroCompleto: '202600000000201',
        motivo: 'Tomador CNPJ',
        mensagem: 'Nota 201 ignorada: Tomador CNPJ',
      },
      {
        arquivo: 'semcpf.xml',
        nota: '202',
        numeroCompleto: '202600000000202',
        motivo: 'Tomador sem CPF',
        mensagem: 'Nota 202 ignorada: Tomador sem CPF',
      },
    ]);
  });

  it('skips canceled notes by tag, Situacao=2, StatusNfse, and Nacional cancel event', () => {
    const nac = parseNfseXml(NACIONAL_VALID_XML, 'nac.xml');
    const evt = parseNfseXml(NACIONAL_CANCEL_EVENT_XML, 'evt.xml');
    const docs = [
      ...parseNfseXml(CANCELED_BY_TAG_XML, 'tag.xml').docs,
      ...parseNfseXml(CANCELED_BY_SITUACAO_2_AND_CNPJ_XML, 'sit2.xml').docs,
      ...parseNfseXml(CANCELED_BY_STATUS_TEXT_XML, 'status.xml').docs,
      ...nac.docs,
    ];

    const result = filterNfseDocs(docs, new Set(evt.cancelEventKeys));
    expect(result.valid).toEqual([]);
    expect(result.skipped.map((s) => s.mensagem)).toEqual([
      'Nota 203 ignorada: Cancelada',
      'Nota 204 ignorada: Cancelada',
      'Nota 205 ignorada: Cancelada',
      'Nota 42 ignorada: Cancelada',
    ]);
  });

  it('marks Nacional note with cStat in {101101, 102, 135, 155} as Cancelada', () => {
    const canceledNacXml = NACIONAL_VALID_XML.replace('<cStat>100</cStat>', '<cStat>102</cStat>');
    const docs = parseNfseXml(canceledNacXml, 'nac-cstat.xml').docs;
    expect(docs[0].cancelada).toBe(true);
    const result = filterNfseDocs(docs, new Set());
    expect(result.valid).toEqual([]);
    expect(result.skipped[0].mensagem).toBe('Nota 42 ignorada: Cancelada');
  });

  it('gives Cancelada priority over Tomador CNPJ and Substituída priority over Tomador CNPJ', () => {
    const canceledCnpjDocs = parseNfseXml(CANCELED_BY_SITUACAO_2_AND_CNPJ_XML, 'prio.xml').docs;
    const res1 = filterNfseDocs(canceledCnpjDocs, new Set());
    expect(res1.skipped[0].motivo).toBe('Cancelada');
    expect(res1.skipped[0].mensagem).toBe('Nota 204 ignorada: Cancelada');

    const subAndCnpjDoc = {
      ...parseNfseXml(TOMADOR_CNPJ_XML, 'sub-cnpj.xml').docs[0],
      substituidaPor: '313',
    };
    const res2 = filterNfseDocs([subAndCnpjDoc], new Set());
    expect(res2.skipped[0].motivo).toBe('Substituída pela nota 313');
  });

  it('skips substituted notes (via NfseSubstituida or inline SubstituicaoNfse) and keeps substituting note', () => {
    const docs = [
      ...parseNfseXml(SUBSTITUTED_BASE_310_XML, '310.xml').docs,
      ...parseNfseXml(INLINE_SUBSTITUIDA_XML, '311.xml').docs,
      ...parseNfseXml(SUBSTITUTING_313_XML, '313.xml').docs,
    ];

    const result = filterNfseDocs(docs, new Set());
    expect(result.valid.map((d) => d.numero)).toEqual(['313']);
    expect(result.skipped).toEqual([
      {
        arquivo: '310.xml',
        nota: '310',
        numeroCompleto: '202600000000310',
        motivo: 'Substituída pela nota 313',
        mensagem: 'Nota 310 ignorada: Substituída pela nota 313',
      },
      {
        arquivo: '311.xml',
        nota: '311',
        numeroCompleto: '202600000000311',
        motivo: 'Substituída pela nota 313',
        mensagem: 'Nota 311 ignorada: Substituída pela nota 313',
      },
    ]);
  });

  it('deduplicates by chaveAcesso or prestadorCnpj + numeroCompleto, keeping first', () => {
    const nac1 = parseNfseXml(NACIONAL_VALID_XML, 'nac1.xml').docs[0];
    const nac2 = {
      ...parseNfseXml(NACIONAL_VALID_XML, 'nac2.xml').docs[0],
      numeroCompleto: '999',
      numero: '999',
    };
    const abrasf1 = parseNfseXml(ABRASF_202_BOM_XML, 'a1.xml').docs[0];
    const abrasf2 = parseNfseXml(ABRASF_202_BOM_XML, 'a2.xml').docs[0];
    const otherPrestadorSameNum = {
      ...abrasf1,
      fileName: 'a3.xml',
      prestadorCnpj: '12345678000195',
    };

    const result = filterNfseDocs(
      [nac1, nac2, abrasf1, abrasf2, otherPrestadorSameNum],
      new Set(),
    );

    expect(result.valid.map((d) => d.fileName)).toEqual(['nac1.xml', 'a1.xml', 'a3.xml']);
    expect(result.skipped).toEqual([
      {
        arquivo: 'nac2.xml',
        nota: '999',
        numeroCompleto: '999',
        motivo: 'Duplicada',
        mensagem: 'Nota 999 ignorada: Duplicada',
      },
      {
        arquivo: 'a2.xml',
        nota: '8',
        numeroCompleto: '202600000000008',
        motivo: 'Duplicada',
        mensagem: 'Nota 8 ignorada: Duplicada',
      },
    ]);
  });

  it('extracts prestadorCnpj from InfDeclaracaoPrestacaoServico/Prestador when PrestadorServico lacks IdentificacaoPrestador and deduplicates accurately', () => {
    const buildAbrasf204NoIdXml = (cnpj: string, razao: string) => `<?xml version="1.0" encoding="UTF-8"?>
<CompNfse xmlns="http://www.abrasf.org.br/nfse.xsd">
  <Nfse versao="2.04">
    <InfNfse>
      <Numero>202600000000501</Numero>
      <PrestadorServico>
        <RazaoSocial>${razao}</RazaoSocial>
      </PrestadorServico>
      <DeclaracaoPrestacaoServico>
        <InfDeclaracaoPrestacaoServico>
          <Prestador>
            <CpfCnpj><Cnpj>${cnpj}</Cnpj></CpfCnpj>
          </Prestador>
          <Servico>
            <Valores><ValorServicos>300.00</ValorServicos></Valores>
            <Discriminacao>ATENDIMENTO MEDICO</Discriminacao>
          </Servico>
          <Tomador>
            <IdentificacaoTomador><CpfCnpj><Cpf>52998224725</Cpf></CpfCnpj></IdentificacaoTomador>
            <RazaoSocial>PACIENTE TESTE</RazaoSocial>
          </Tomador>
        </InfDeclaracaoPrestacaoServico>
      </DeclaracaoPrestacaoServico>
    </InfNfse>
  </Nfse>
</CompNfse>`;

    const docA = parseNfseXml(
      buildAbrasf204NoIdXml('11.222.333/0001-81', 'CLINICA ALPHA'),
      'nota-a.xml',
    ).docs[0];
    const docB = parseNfseXml(
      buildAbrasf204NoIdXml('11.222.333/0001-81', 'CLINICA ALPHA'),
      'nota-b.xml',
    ).docs[0];
    const docOtherPrestador = parseNfseXml(
      buildAbrasf204NoIdXml('99.888.777/0001-66', 'CLINICA BETA'),
      'nota-c.xml',
    ).docs[0];

    expect(docA.prestadorCnpj).toBe('11222333000181');
    expect(docOtherPrestador.prestadorCnpj).toBe('99888777000166');

    const filtered = filterNfseDocs([docA, docB, docOtherPrestador], new Set());
    expect(filtered.valid.map((d) => d.fileName)).toEqual(['nota-a.xml', 'nota-c.xml']);
    expect(filtered.skipped).toEqual([
      {
        arquivo: 'nota-b.xml',
        nota: '501',
        numeroCompleto: '202600000000501',
        motivo: 'Duplicada',
        mensagem: 'Nota 501 ignorada: Duplicada',
      },
    ]);
  });
});
