import { digitsOnly, formatShortNfseNumber, parseXmlMoneyCents } from './br';
import type { NfseDoc } from './types';
import {
  getDirectChild,
  getElementsByLocalName,
  getFirstDescendant,
  getFirstText,
  parseXmlDocument,
} from './xml';

const CANCELED_CSTAT = new Set(['101101', '102', '135', '155']);
const CANCEL_STATUS_TAGS = ['Situacao', 'SituacaoNfse', 'StatusNfse'] as const;

function isInsideAncestor(el: Element, ancestorLocalName: string): boolean {
  let current = el.parentElement;
  while (current) {
    if (current.localName === ancestorLocalName) {
      return true;
    }
    current = current.parentElement;
  }
  return false;
}

function isContainerCanceled(container: Element): boolean {
  if (
    getFirstDescendant(container, [
      'NfseCancelamento',
      'Cancelamento',
      'ConfirmacaoCancelamento',
    ]) !== null
  ) {
    return true;
  }

  for (const tag of CANCEL_STATUS_TAGS) {
    for (const el of getElementsByLocalName(container, tag)) {
      const val = el.textContent?.trim() ?? '';
      if (val === '2' || /cancel/i.test(val)) {
        return true;
      }
    }
  }

  return getElementsByLocalName(container, 'cStat').some((el) =>
    CANCELED_CSTAT.has(el.textContent?.trim() ?? ''),
  );
}

function extractPrestadorCnpj(container: Element): string {
  for (const tag of ['PrestadorServico', 'Prestador', 'emit']) {
    for (const el of getElementsByLocalName(container, tag)) {
      const raw = getFirstText(el, ['Cnpj', 'CNPJ']);
      const digits = raw ? digitsOnly(raw) : '';
      if (digits) {
        return digits;
      }
    }
  }
  return '';
}

function parseContainer(container: Element, fileName: string): NfseDoc {
  const infNfseAbrasf = getFirstDescendant(container, ['InfNfse']);
  const infNfseNacional = getFirstDescendant(container, ['infNFSe']);
  const layout: 'abrasf' | 'nacional' =
    container.localName === 'NFSe' || infNfseNacional !== null ? 'nacional' : 'abrasf';

  const numeroCompleto = infNfseAbrasf
    ? (getDirectChild(infNfseAbrasf, ['Numero'])?.textContent?.trim() ?? '')
    : infNfseNacional
      ? (getDirectChild(infNfseNacional, ['nNFSe'])?.textContent?.trim() ??
        getFirstText(container, ['nNFSe']) ??
        '')
      : (getFirstText(container, ['nNFSe']) ?? '');

  const prestadorDigits = extractPrestadorCnpj(container);

  const tomadorEl = getFirstDescendant(container, ['Tomador', 'TomadorServico', 'toma']);
  const cpfRaw = tomadorEl ? getFirstText(tomadorEl, ['Cpf', 'CPF']) : undefined;
  const cnpjRaw = tomadorEl ? getFirstText(tomadorEl, ['Cnpj', 'CNPJ']) : undefined;
  const cpfDigits = cpfRaw ? digitsOnly(cpfRaw) : '';
  const cnpjDigits = cnpjRaw ? digitsOnly(cnpjRaw) : '';
  const tomadorTipo = cpfDigits ? 'CPF' : cnpjDigits ? 'CNPJ' : null;
  const tomadorDoc = cpfDigits || cnpjDigits || undefined;
  const tomadorNome = tomadorEl
    ? (getFirstText(tomadorEl, ['RazaoSocial', 'NomeRazaoSocial', 'xNome']) ?? '')
    : '';

  const rawValor =
    getFirstText(container, ['ValorServicos', 'vServ']) ??
    getFirstText(container, ['ValorLiquidoNfse']);
  const valorTotalCents = rawValor ? (parseXmlMoneyCents(rawValor) ?? 0) : 0;

  const chaveTag = getFirstText(container, ['ChaveAcesso']);
  const idAttr = infNfseNacional?.getAttribute('Id')?.trim();
  const chaveAcesso = chaveTag || (idAttr ? idAttr.replace(/^NFS/i, '') : undefined);

  const subEl = getFirstDescendant(container, ['SubstituicaoNfse']);
  const substituidaPor = subEl
    ? getFirstText(subEl, ['NfseSubstituidora'])
    : getFirstText(container, ['NfseSubstituidora']);

  return {
    fileName,
    numeroCompleto,
    numero: formatShortNfseNumber(numeroCompleto),
    prestadorCnpj: prestadorDigits || undefined,
    tomador: {
      tipo: tomadorTipo,
      doc: tomadorDoc,
      nome: tomadorNome,
    },
    valorTotalCents,
    discriminacao: getFirstText(container, ['Discriminacao', 'xDescServ']) ?? '',
    cancelada: isContainerCanceled(container),
    substituiNumero: getFirstText(container, ['NfseSubstituida']),
    substituidaPor,
    chaveAcesso,
    layout,
  };
}

/** Parse an ABRASF 1.0/2.0x or NFS-e Nacional XML (notes or Nacional cancel event). */
export function parseNfseXml(
  xml: string,
  fileName: string,
): { docs: NfseDoc[]; cancelEventKeys: string[]; error?: string } {
  const doc = parseXmlDocument(xml);
  if (!doc) {
    return { docs: [], cancelEventKeys: [], error: `Arquivo ${fileName}: XML inválido` };
  }

  const hasEventNode =
    getElementsByLocalName(doc, 'pedRegEvento').length > 0 ||
    getElementsByLocalName(doc, 'evento').length > 0;

  if (hasEventNode) {
    const isCancelEvent =
      getElementsByLocalName(doc, 'e101101').length > 0 ||
      getElementsByLocalName(doc, 'tpEvento').some(
        (el) => el.textContent?.trim() === '101101',
      );
    if (isCancelEvent) {
      const cancelEventKeys = getElementsByLocalName(doc, 'chNFSe')
        .map((el) => el.textContent?.trim().replace(/^NFS/i, '') ?? '')
        .filter(Boolean);
      return { docs: [], cancelEventKeys };
    }
  }

  const containers = [
    ...getElementsByLocalName(doc, 'CompNfse'),
    ...getElementsByLocalName(doc, 'Nfse').filter((el) => !isInsideAncestor(el, 'CompNfse')),
    ...getElementsByLocalName(doc, 'NFSe').filter(
      (el) => !isInsideAncestor(el, 'CompNfse') && !isInsideAncestor(el, 'NFSe'),
    ),
  ];

  if (containers.length === 0) {
    return { docs: [], cancelEventKeys: [], error: `Arquivo ${fileName}: XML inválido` };
  }

  return {
    docs: containers.map((container) => parseContainer(container, fileName)),
    cancelEventKeys: [],
  };
}
