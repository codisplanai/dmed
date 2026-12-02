import { digitsOnly, formatCpf, isValidCpf, normalizeAsciiUpper, parseBrDate, parseBrMoneyCents } from './br';
import type { DiscriminacaoResult, ExtractedDependent, Flag } from './types';

interface MappedLine {
  orig: string;
  ascii: string;
  toOrig: number[];
}

interface SegmentBoundary {
  lineIdx: number;
  asciiOffset: number;
  owner: 'titular' | 'dependent';
  nome?: string;
  explicitTitular?: boolean;
}

interface ExtractedName {
  nome: string;
  startAscii: number;
  rawEndAscii: number;
  wordCount: number;
  hasTrailingConnector: boolean;
}

interface BlockFields {
  cpf?: string;
  validCpfs: string[];
  nascimento?: string;
  valorCents?: number;
  invalidCpfs: string[];
}

export const PERSON_NOUNS =
  'MENOR|MENORES|MENO|MENINO|MENINA|JOVEM|SENHORA|SENHOR|SRA|SR|PACIENTE|DEPENDENTE|FILHO|FILHA|BEBE|CRIANCA';

const ROLE_OR_SEP_TAIL = `(?:[.,:\\s-]+(?:(?:O|A|OS|AS)\\b[.,:\\s-]+)?(?:${PERSON_NOUNS})\\b[.,:\\s-]*|(?:[.,:\\s-]+(?:O|A|OS|AS)\\b)?[.,:\\s-]+)`;

const EXPLICIT_MARKER_RE = new RegExp(
  [
    `(?<titular>\\b(?:(?:ATENDIMENTO\\s+(?:PARA|DE|A)[.,:\\s-]+|CONSULTA\\s*-[.,:\\s-]*|PARA[.,:\\s-]+)(?:(?:O|A)\\b[.,:\\s-]+)?(?:TOMADOR(?:A)?|TITULAR)\\b|(?:TOMADOR(?:A)?|TITULAR)\\s*[:\\-]|(?<!\\bD[AO]\\s)(?:(?:O|A)[.,:\\s-]+)?TOMADOR(?:A)?\\b)[.,:\\s-]*)`,
    `(?<atendimento>\\bATENDIMENTO\\s+(?:PARA|DE|A)${ROLE_OR_SEP_TAIL})`,
    `(?<consulta>\\bCONSULTA\\s*-[.,:\\s-]*(?:(?:O|A|OS|AS)\\b[.,:\\s-]+)?(?:(?:${PERSON_NOUNS})\\b[.,:\\s-]*)?)`,
    `(?<label>\\b(?:PACIENTE|DEPENDENTE|DEP|BENEFICIARI[OA]|ATENDID[OA]|FILH[OA]|MENOR|REALIZAD[OA]S?\\s+(?:POR|EM|PARA))\\s*[:\\-][.,:\\s-]*)`,
    `(?<favor>\\b(?:EM|A)\\s+FAVOR\\s+D[EOA]S?${ROLE_OR_SEP_TAIL})`,
    `(?<para>\\bPARA${ROLE_OR_SEP_TAIL})`,
  ].join('|'),
  'g',
);

const LINE_START_TRIGGER_RE =
  /^[ ,:(-]*(?:(?:D\/?N|NASC(?:ID[OA](?:\([OA]\))?|\w*)|CPF)\b|D\.N\.?(?![A-Z])|\d{3}\.\d{3}\.\d{3}-\d{2}(?!\d))/;

const REVERSE_ANCHOR_RE =
  /\b(?:D\/?N|NASC(?:ID[OA](?:\([OA]\))?|\w*)|CPF)\b|\bD\.N\.?(?![A-Z])|(?<!\d)\d{3}\.\d{3}\.\d{3}-\d{2}(?!\d)/g;

const PROF_PREFIX_RE =
  /(?:\*?\b(?:DR|DRA|COM|MEDICO|MEDICA|PEDIATRA|GASTROPEDIATRA|DOUTOR|DOUTORA|CRO|CRP)\b|\bMEDICO\(A\))/;

const IMMEDIATE_PROF_PREFIX_RE =
  /(?:(?:\*?\b(?:DR|DRA|DOUTOR|DOUTORA|COM|GASTROPEDIATRA|CRO|CRP)\b|\bMEDICO\(A\)|(?<!\b(?:CONSULTA|ATENDIMENTO|SERVICO|SERVICOS|CLINICA|EXAME)\s)\b(?:MEDICO|MEDICA|PEDIATRA)\b)[.\s]*|\bPRESTAD[OA]S?\s+POR[\s:.-]*)$/;

const COUNCIL_TERM_RE = /\b(?:CRM|RQE|RQN|CRO|CRP)\b/;
const COUNCIL_SAFE_BREAK_RE =
  /(?:\b(?:DN|D\/N|NASC\w*|CPF|CONSULTA|COM)\b|\bD\.N\.?(?![A-Z])|R\s?\$)/;

export const CPF_RE =
  /\bCPF\b[.: \t\n-]*(\d(?:[ \t.-]?\d){10})(?!\d)|(?<!\d)(\d{3}\.\d{3}\.\d{3}-\d{2})(?!\d)/gi;

export const DN_RE =
  /\b(?:D\/?N|D\.N\.|NASC(?:ID[OA](?:\([OA]\))?|\w*)(?:\s+EM)?)[.: \t\n-]*(\d{1,2}[\/\-.]\d{1,2}[\/\-.](?:\d{4}|\d{2}))(?![\d\/.-])/gi;

export const GENERIC_DATE_RE = /(?<!\d)\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}(?!\d)/g;
export const COUNCIL_SPAN_RE =
  /\b(?:CRM|RQE|RQN|CRO|CRP)\b[.: \t\/-]*[A-Z]{0,2}[.: \t\/-]*\d+(?:\s*\/\s*\d+)*/gi;

export const MONEY_RE =
  /(?:R\s?\$\s*(\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2}|\d{1,3}(?:\.\d{3})*(?![\d.,])|\d+(?![\d.,])))|(?<![\d\/.,-])(\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})(?![\d\/.,%-])/gi;

const LEADING_ARTICLES = new Set(['DE', 'DA', 'DO', 'DOS', 'DAS', 'E', 'A', 'O', 'OS', 'AS']);
const TRAILING_CONNECTORS = new Set(['DE', 'DA', 'DO', 'DOS', 'DAS', 'E', 'A', 'O']);

const NON_NAME_TERMS = new Set([
  'VACINA',
  'VACINAS',
  'VACINACAO',
  'DOSE',
  'DOSES',
  'DOSAGEM',
  'CONSULTA',
  'CONSULTAS',
  'RETORNO',
  'EXAME',
  'EXAMES',
  'PROCEDIMENTO',
  'PROCEDIMENTOS',
  'INFLUENZA',
  'PNEUMO',
  'PNEUMOCOCICA',
  'MENINGITE',
  'MENINGO',
  'MENINGOCOCICA',
  'ACWY',
  'HEXA',
  'HEXAVALENTE',
  'PENTA',
  'PENTAVALENTE',
  'TETRAVALENTE',
  'BIVALENTE',
  'QUADRIVALENTE',
  'NONAVALENTE',
  'ROTA',
  'ROTAVIRUS',
  'VIRUS',
  'TRIPLICE',
  'VIRAL',
  'HERPES',
  'ZOSTER',
  'ABRYSVO',
  'HPV',
  'HEPATITE',
  'FEBRE',
  'AMARELA',
  'BCG',
  'DTPA',
  'VARICELA',
  'DENGUE',
  'COVID',
  'VSR',
  'RSV',
  'REFERENTE',
  'SEGUNDA',
  'PRIMEIRA',
  'TERCEIRA',
  'REFORCO',
  'UNICA',
  'ANUAL',
  'MENSAL',
  'VALOR',
  'TOTAL',
  'SERVICO',
  'SERVICOS',
  'MEDICO',
  'MEDICA',
  'MEDICOS',
  'MEDICAS',
  'PRESTADO',
  'PRESTADOS',
  'PRESTADA',
  'PRESTADAS',
  'REALIZADO',
  'REALIZADOS',
  'REALIZADA',
  'REALIZADAS',
  'FAVOR',
  'ATENDIDO',
  'ATENDIDA',
  'PEDIATRA',
  'PEDIATRIA',
  'PEDIATRICO',
  'PEDIATRICA',
  'GASTROPEDIATRA',
  'GASTROPEDIATRIA',
  'PUERICULTURA',
  'CLINICA',
  'CLINICO',
  'ENFERMAGEM',
  'CRM',
  'RQE',
  'RQN',
  'CRO',
  'CRP',
  'DR',
  'DRA',
  'DOUTOR',
  'DOUTORA',
  'PROF',
  'COM',
  'PARA',
  'EM',
  'POR',
  'SEM',
  'SOB',
  'DN',
  'NASC',
  'NASCIMENTO',
  'NASCIDO',
  'NASCIDA',
  'DATA',
  'CPF',
  'CNPJ',
  'ATENDIMENTO',
  'BENEFICIARIO',
  'BENEFICIARIA',
  'PACIENTE',
  'PACIENTES',
  'DEPENDENTE',
  'DEPENDENTES',
  'DEP',
  'TITULAR',
  'TITULARES',
  'TOMADOR',
  'TOMADORA',
  'CLIENTES',
  'ADULTO',
  'ADULTOS',
  'GESTANTE',
  'GESTANTES',
  'IDOSO',
  'IDOSOS',
  'CRIANCAS',
  'BEBES',
  'BEBE',
  'CRIANCA',
  'MENOR',
  'MENORES',
  'MENO',
  'MENINO',
  'MENINA',
  'JOVEM',
  'SENHORA',
  'SENHOR',
  'SR',
  'SRA',
  'FILHOS',
  'FILHAS',
  'TODOS',
  'TODAS',
  'FINS',
  'IMPOSTO',
  'RENDA',
  'REEMBOLSO',
  'COMPROVACAO',
  'DEDUCAO',
  'IR',
  'IRPF',
  'DMED',
  'CONVENIO',
  'PARTICULAR',
  'PLANO',
  'SAUDE',
  'NOTA',
  'FISCAL',
  'NFSE',
  'RECIBO',
  'FATURA',
  'PAGAMENTO',
  'ORCAMENTO',
  'DESCONTO',
  'PARCELA',
  'PARCELADO',
  'CARTAO',
  'PIX',
  'BOLETO',
  'DINHEIRO',
  'DEBITO',
  'CREDITO',
  'APLICACAO',
  'AVALIACAO',
  'REALIZACAO',
  'IMUNIZACAO',
  'IMUNIZACOES',
  'PREVENCAO',
  'TRATAMENTO',
  'ACOMPANHAMENTO',
  'URGENCIA',
  'EMERGENCIA',
  'ROTINA',
  'NORMAL',
  'GERAL',
  'NAO',
  'INFORMADO',
  'INFORMADA',
  'EXCLUSIVO',
  'EXCLUSIVA',
  'USO',
  'VIA',
  'ORAL',
  'INTRAMUSCULAR',
  'SUBCUTANEA',
  'CONFORME',
  'JUNTO',
  'RECEITA',
  'HORAS',
  'MESES',
  'ANOS',
  'DUAS',
  'TRES',
  'QUATRO',
  'CINCO',
]);

function mapLine(rawLine: string): MappedLine | null {
  const orig = rawLine.normalize('NFC').replace(/[ \t\u00a0]+/g, ' ').trim();
  if (!orig) {
    return null;
  }

  let ascii = '';
  const toOrig: number[] = [];
  for (let i = 0; i < orig.length; i++) {
    const piece = orig[i]
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase();
    for (let j = 0; j < piece.length; j++) {
      ascii += piece[j];
      toOrig.push(i);
    }
  }
  toOrig.push(orig.length);

  return { orig, ascii, toOrig };
}

function normalizeLines(raw: string): MappedLine[] {
  const withBreaks = raw
    .replace(/\\s\\n/gi, '\n')
    .replace(/\\r\\n/g, '\n')
    .replace(/\\n/g, '\n')
    .replace(/\r\n?/g, '\n')
    .replace(/[|;]/g, '\n');

  const mapped: MappedLine[] = [];
  for (const part of withBreaks.split('\n')) {
    const line = mapLine(part);
    if (line) {
      mapped.push(line);
    }
  }
  return mapped;
}

function extractNameAt(line: MappedLine, startAscii: number): ExtractedName | null {
  const s = line.ascii;
  let pos = startAscii;
  while (pos < s.length && s[pos] === ' ') {
    pos++;
  }

  const tokens: Array<{ text: string; start: number; end: number }> = [];
  while (pos < s.length) {
    const rest = s.slice(pos);
    if (/^(?:R\s?\$|D\s*\/\s*N\b|D\.N(?:\.(?![A-Z])|(?![A-Z])))/.test(rest)) {
      break;
    }

    const wordMatch = rest.match(/^([A-Z]+(?:['’-][A-Z]+)*)(?=$|[^A-Z'’-])/);
    if (!wordMatch) {
      break;
    }

    const word = wordMatch[1];
    const wordEnd = pos + word.length;
    if (wordEnd < s.length && s[wordEnd] === '$') {
      break;
    }
    if (NON_NAME_TERMS.has(word)) {
      break;
    }

    tokens.push({ text: word, start: pos, end: wordEnd });
    pos = wordEnd;

    if (pos < s.length && s[pos] === ' ') {
      pos++;
    } else {
      break;
    }
  }

  while (tokens.length > 0 && LEADING_ARTICLES.has(tokens[0].text)) {
    tokens.shift();
  }

  let hasTrailingConnector = false;
  while (tokens.length > 0 && TRAILING_CONNECTORS.has(tokens[tokens.length - 1].text)) {
    tokens.pop();
    hasTrailingConnector = true;
  }

  if (tokens.length === 0) {
    return null;
  }
  if (!tokens.some((t) => t.text.replace(/[^A-Z]/g, '').length >= 2)) {
    return null;
  }

  const first = tokens[0];
  const last = tokens[tokens.length - 1];
  const nome = line.orig.slice(line.toOrig[first.start], line.toOrig[last.end]).trim();
  if (!nome) {
    return null;
  }

  return {
    nome,
    startAscii: first.start,
    rawEndAscii: last.end,
    wordCount: tokens.length,
    hasTrailingConnector,
  };
}

/** Extract a person name immediately preceding an anchor (CPF/DN) within [minAscii, anchorAscii). */
function extractNameBefore(
  line: MappedLine,
  minAscii: number,
  anchorAscii: number,
): ExtractedName | null {
  const s = line.ascii;
  let end = anchorAscii;
  while (end > minAscii && /[ ,:(\/.-]/.test(s[end - 1])) {
    end--;
  }
  if (end <= minAscii) {
    return null;
  }

  const tokens: Array<{ text: string; start: number; end: number }> = [];
  let pos = end;
  while (pos > minAscii) {
    let start = pos;
    while (start > minAscii && /[A-Z'’-]/.test(s[start - 1])) {
      start--;
    }
    const word = s.slice(start, pos);
    if (!/^[A-Z]+(?:['’-][A-Z]+)*$/.test(word) || NON_NAME_TERMS.has(word)) {
      break;
    }

    tokens.unshift({ text: word, start, end: pos });
    pos = start;

    if (pos > minAscii && s[pos - 1] === ' ') {
      pos--;
    } else {
      break;
    }
  }

  while (tokens.length > 0 && LEADING_ARTICLES.has(tokens[0].text)) {
    tokens.shift();
  }

  let hasTrailingConnector = false;
  while (tokens.length > 0 && TRAILING_CONNECTORS.has(tokens[tokens.length - 1].text)) {
    tokens.pop();
    hasTrailingConnector = true;
  }

  if (tokens.length === 0) {
    return null;
  }
  if (!tokens.some((t) => t.text.replace(/[^A-Z]/g, '').length >= 2)) {
    return null;
  }

  const first = tokens[0];
  const last = tokens[tokens.length - 1];
  const nome = line.orig.slice(line.toOrig[first.start], line.toOrig[last.end]).trim();
  if (!nome) {
    return null;
  }

  return {
    nome,
    startAscii: first.start,
    rawEndAscii: last.end,
    wordCount: tokens.length,
    hasTrailingConnector,
  };
}

function hasTrailingCouncilTerm(line: MappedLine, nameEndAscii: number): boolean {
  const after = line.ascii.slice(nameEndAscii, nameEndAscii + 40);
  const councilMatch = after.match(COUNCIL_TERM_RE);
  if (councilMatch && councilMatch.index !== undefined) {
    const between = after.slice(0, councilMatch.index);
    if (!COUNCIL_SAFE_BREAK_RE.test(between)) {
      return true;
    }
  }
  return false;
}

function isProfessionalCandidate(
  line: MappedLine,
  markerStartAscii: number,
  nameStartAscii: number,
  nameEndAscii: number,
): boolean {
  const prefix = line.ascii.slice(markerStartAscii, nameStartAscii);
  if (PROF_PREFIX_RE.test(prefix)) {
    return true;
  }
  return hasTrailingCouncilTerm(line, nameEndAscii);
}

function isReverseAnchoredProfessional(line: MappedLine, candidate: ExtractedName): boolean {
  return (
    IMMEDIATE_PROF_PREFIX_RE.test(line.ascii.slice(0, candidate.startAscii)) ||
    hasTrailingCouncilTerm(line, candidate.rawEndAscii)
  );
}

function findReverseAnchorBoundaries(
  line: MappedLine,
  lineIdx: number,
  gapStart: number,
  gapEnd: number,
  normTomador: string,
): SegmentBoundary[] {
  const boundaries: SegmentBoundary[] = [];
  if (gapEnd <= gapStart) {
    return boundaries;
  }

  let windowStart = gapStart;
  REVERSE_ANCHOR_RE.lastIndex = gapStart;
  let anchorMatch: RegExpExecArray | null;
  while ((anchorMatch = REVERSE_ANCHOR_RE.exec(line.ascii)) !== null) {
    if (anchorMatch.index >= gapEnd) {
      break;
    }
    const candidate = extractNameBefore(line, windowStart, anchorMatch.index);
    if (
      candidate &&
      candidate.wordCount >= 2 &&
      !candidate.hasTrailingConnector &&
      !isReverseAnchoredProfessional(line, candidate)
    ) {
      boundaries.push(createPatientBoundary(lineIdx, candidate.startAscii, candidate.nome, normTomador));
    }
    windowStart = anchorMatch.index + anchorMatch[0].length;
    REVERSE_ANCHOR_RE.lastIndex = windowStart;
  }

  return boundaries;
}

function createPatientBoundary(
  lineIdx: number,
  asciiOffset: number,
  nome: string,
  normTomador: string,
): SegmentBoundary {
  const isTomador = normTomador !== '' && normalizeAsciiUpper(nome) === normTomador;
  return {
    lineIdx,
    asciiOffset,
    owner: isTomador ? 'titular' : 'dependent',
    ...(isTomador ? {} : { nome }),
  };
}

function findLineBoundaries(
  lines: MappedLine[],
  lineIdx: number,
  normTomador: string,
): { boundaries: SegmentBoundary[]; skipNextLine: boolean } {
  const line = lines[lineIdx];
  const boundaries: SegmentBoundary[] = [];
  let skipNextLine = false;
  let cursor = 0;

  while (cursor < line.ascii.length) {
    EXPLICIT_MARKER_RE.lastIndex = cursor;
    const match = EXPLICIT_MARKER_RE.exec(line.ascii);
    const gapEnd = match ? match.index : line.ascii.length;

    boundaries.push(...findReverseAnchorBoundaries(line, lineIdx, cursor, gapEnd, normTomador));

    if (!match || !match.groups) {
      break;
    }

    const markerStart = match.index;
    const markerEnd = markerStart + match[0].length;

    if (match.groups.titular) {
      boundaries.push({
        lineIdx,
        asciiOffset: markerStart,
        owner: 'titular',
        explicitTitular: true,
      });
      const titularName = extractNameAt(line, markerEnd);
      cursor = titularName ? titularName.rawEndAscii : markerEnd;
      continue;
    }

    let extracted = extractNameAt(line, markerEnd);
    let nameLine = line;
    let nameStart = markerEnd;

    if (
      !extracted &&
      match.groups.label &&
      line.ascii.slice(markerEnd).trim() === '' &&
      lineIdx + 1 < lines.length
    ) {
      const nextLine = lines[lineIdx + 1];
      EXPLICIT_MARKER_RE.lastIndex = 0;
      const nextHasMarker = EXPLICIT_MARKER_RE.test(nextLine.ascii);
      if (!nextHasMarker) {
        const nextExtracted = extractNameAt(nextLine, 0);
        if (nextExtracted) {
          extracted = nextExtracted;
          nameLine = nextLine;
          nameStart = 0;
          skipNextLine = true;
        }
      }
    }

    if (
      extracted &&
      !isProfessionalCandidate(
        nameLine,
        nameLine === line ? markerStart : 0,
        nameStart,
        extracted.rawEndAscii,
      )
    ) {
      boundaries.push(createPatientBoundary(lineIdx, markerStart, extracted.nome, normTomador));
      cursor = nameLine === line ? extracted.rawEndAscii : line.ascii.length;
    } else {
      cursor = markerEnd;
    }
  }

  return { boundaries, skipNextLine };
}

function segmentBlocks(
  lines: MappedLine[],
  normTomador: string,
): Array<{ owner: 'titular' | 'dependent'; nome?: string; text: string; explicitTitular?: boolean }> {
  const boundaries: SegmentBoundary[] = [];
  const lineHasBoundary = new Set<number>();
  for (let i = 0; i < lines.length; i++) {
    const { boundaries: lineBounds, skipNextLine } = findLineBoundaries(lines, i, normTomador);
    if (
      lineBounds.length === 0 &&
      i > 0 &&
      !lineHasBoundary.has(i - 1) &&
      LINE_START_TRIGGER_RE.test(lines[i].ascii)
    ) {
      const prevLine = lines[i - 1];
      const candidate = extractNameBefore(prevLine, 0, prevLine.ascii.length);
      if (
        candidate &&
        candidate.wordCount >= 2 &&
        !candidate.hasTrailingConnector &&
        !isReverseAnchoredProfessional(prevLine, candidate)
      ) {
        boundaries.push(
          createPatientBoundary(i - 1, candidate.startAscii, candidate.nome, normTomador),
        );
        lineHasBoundary.add(i - 1);
      }
    }
    if (lineBounds.length > 0) {
      boundaries.push(...lineBounds);
      lineHasBoundary.add(i);
    }
    if (skipNextLine) {
      lineHasBoundary.add(i + 1);
      i++;
    }
  }

  const sliceSpan = (
    startLine: number,
    startOrigCol: number,
    endLine: number,
    endOrigCol: number,
  ): string => {
    const parts: string[] = [];
    for (let l = startLine; l <= endLine; l++) {
      const from = l === startLine ? startOrigCol : 0;
      const to = l === endLine ? endOrigCol : lines[l].orig.length;
      const chunk = lines[l].orig.slice(from, to).trim();
      if (chunk) {
        parts.push(chunk);
      }
    }
    return parts.join('\n');
  };

  if (boundaries.length === 0) {
    return [
      {
        owner: 'titular',
        text: lines.map((l) => l.orig).join('\n'),
      },
    ];
  }

  const blocks: Array<{
    owner: 'titular' | 'dependent';
    nome?: string;
    text: string;
    explicitTitular?: boolean;
  }> = [];
  const first = boundaries[0];
  const preambleText = sliceSpan(
    0,
    0,
    first.lineIdx,
    lines[first.lineIdx].toOrig[first.asciiOffset],
  );
  if (preambleText) {
    blocks.push({ owner: 'titular', text: preambleText });
  }

  for (let i = 0; i < boundaries.length; i++) {
    const curr = boundaries[i];
    const next = boundaries[i + 1];
    const startCol = lines[curr.lineIdx].toOrig[curr.asciiOffset];
    const endLine = next ? next.lineIdx : lines.length - 1;
    const endCol = next ? lines[next.lineIdx].toOrig[next.asciiOffset] : lines[endLine].orig.length;
    const text = sliceSpan(curr.lineIdx, startCol, endLine, endCol);
    blocks.push({
      owner: curr.owner,
      nome: curr.nome,
      text,
      ...(curr.explicitTitular ? { explicitTitular: true } : {}),
    });
  }

  return blocks;
}

function maskRange(chars: string[], start: number, end: number): void {
  for (let i = start; i < end; i++) {
    chars[i] = ' ';
  }
}

function maskMatches(text: string, chars: string[], regex: RegExp): void {
  regex.lastIndex = 0;
  for (const match of text.matchAll(regex)) {
    const start = match.index ?? 0;
    maskRange(chars, start, start + match[0].length);
  }
}

function extractBlockFields(text: string): BlockFields {
  const chars = text.split('');
  let cpf: string | undefined;
  const validCpfs: string[] = [];
  const invalidCpfs: string[] = [];
  const seenInvalid = new Set<string>();

  CPF_RE.lastIndex = 0;
  for (const match of text.matchAll(CPF_RE)) {
    const rawCpf = (match[1] ?? match[2] ?? '').trim();
    const start = match.index ?? 0;
    maskRange(chars, start, start + match[0].length);
    if (!rawCpf) {
      continue;
    }
    if (isValidCpf(rawCpf)) {
      const formatted = formatCpf(rawCpf);
      validCpfs.push(formatted);
      if (!cpf) {
        cpf = formatted;
      }
    } else if (!seenInvalid.has(rawCpf)) {
      seenInvalid.add(rawCpf);
      invalidCpfs.push(rawCpf);
    }
  }

  let nascimento: string | undefined;
  DN_RE.lastIndex = 0;
  for (const match of text.matchAll(DN_RE)) {
    const start = match.index ?? 0;
    maskRange(chars, start, start + match[0].length);
    const parsed = parseBrDate(match[1]);
    if (parsed && !nascimento) {
      nascimento = parsed;
    }
  }

  maskMatches(text, chars, GENERIC_DATE_RE);
  maskMatches(text, chars, COUNCIL_SPAN_RE);

  const maskedText = chars.join('');
  let valorSum = 0;
  let hasValor = false;
  MONEY_RE.lastIndex = 0;
  for (const match of maskedText.matchAll(MONEY_RE)) {
    const rawNum = match[1] ?? match[2];
    if (!rawNum) {
      continue;
    }
    const cents = parseBrMoneyCents(rawNum);
    if (cents !== undefined) {
      valorSum += cents;
      hasValor = true;
    }
  }

  return {
    cpf,
    validCpfs,
    nascimento,
    valorCents: hasValor ? valorSum : undefined,
    invalidCpfs,
  };
}

function buildDependent(nome: string, trecho: string, fields: BlockFields): ExtractedDependent {
  const flags: Flag[] = [];
  if (fields.invalidCpfs.length > 0) {
    flags.push('cpf_invalido');
  }
  if (!fields.cpf && !fields.nascimento) {
    flags.push('so_nome');
  }

  return {
    nome,
    cpf: fields.cpf,
    nascimento: fields.nascimento,
    valorCents: fields.valorCents,
    trecho,
    flags,
    ...(fields.invalidCpfs.length > 0 ? { invalidCpfs: fields.invalidCpfs } : {}),
  };
}

function mergeDependent(
  existing: ExtractedDependent,
  incoming: ExtractedDependent,
): ExtractedDependent {
  const cpf = existing.cpf ?? incoming.cpf;
  const nascimento = existing.nascimento ?? incoming.nascimento;
  const valorCents =
    existing.valorCents !== undefined && incoming.valorCents !== undefined
      ? existing.valorCents + incoming.valorCents
      : (existing.valorCents ?? incoming.valorCents);

  const invalidCpfs = Array.from(
    new Set([...(existing.invalidCpfs ?? []), ...(incoming.invalidCpfs ?? [])]),
  );

  const flags = new Set<Flag>([
    ...existing.flags.filter((f) => f !== 'so_nome'),
    ...incoming.flags.filter((f) => f !== 'so_nome'),
  ]);
  if (!cpf && !nascimento) {
    flags.add('so_nome');
  }

  const trecho =
    incoming.trecho && incoming.trecho !== existing.trecho
      ? `${existing.trecho}\n${incoming.trecho}`
      : existing.trecho;

  return {
    nome: existing.nome,
    cpf,
    nascimento,
    valorCents,
    trecho,
    flags: Array.from(flags),
    ...(invalidCpfs.length > 0 ? { invalidCpfs } : {}),
  };
}

/** Parse a free-text NFS-e Discriminacao into titular value and extracted dependents. */
export function parseDiscriminacao(
  raw: string,
  tomadorNome: string,
  tomadorCpf?: string,
): DiscriminacaoResult {
  const lines = normalizeLines(raw);
  if (lines.length === 0) {
    return { titularValorCents: undefined, dependentes: [] };
  }

  const normTomador = normalizeAsciiUpper(tomadorNome);
  const tomadorCpfDigits = tomadorCpf ? digitsOnly(tomadorCpf) : '';
  const normTomadorCpf = tomadorCpfDigits.length === 11 ? tomadorCpfDigits : '';
  const blocks = segmentBlocks(lines, normTomador);

  let titularValorSum = 0;
  let hasTitularValor = false;
  let hasUnlinkedEvidence = false;
  const titularInvalidCpfs = new Set<string>();
  const dependentByKey = new Map<string, ExtractedDependent>();

  for (const block of blocks) {
    const fields = extractBlockFields(block.text);
    const matchesTomadorCpf =
      normTomadorCpf !== '' && fields.cpf !== undefined && digitsOnly(fields.cpf) === normTomadorCpf;

    if (block.owner === 'titular' || !block.nome || matchesTomadorCpf) {
      if (fields.valorCents !== undefined) {
        titularValorSum += fields.valorCents;
        hasTitularValor = true;
      }
      const hasOtherValidCpf = normTomadorCpf
        ? fields.validCpfs.some((c) => digitsOnly(c) !== normTomadorCpf)
        : !block.explicitTitular && fields.validCpfs.length > 0;
      for (const inv of fields.invalidCpfs) {
        titularInvalidCpfs.add(inv);
      }
      if (
        hasOtherValidCpf ||
        fields.invalidCpfs.length > 0 ||
        (!block.explicitTitular && !matchesTomadorCpf && fields.nascimento !== undefined)
      ) {
        hasUnlinkedEvidence = true;
      }
      continue;
    }

    const dep = buildDependent(block.nome, block.text, fields);
    const key = normalizeAsciiUpper(dep.nome);
    const existing = dependentByKey.get(key);
    dependentByKey.set(key, existing ? mergeDependent(existing, dep) : dep);
  }

  return {
    titularValorCents: hasTitularValor ? titularValorSum : undefined,
    dependentes: Array.from(dependentByKey.values()),
    ...(hasUnlinkedEvidence ? { titularFlags: ['evidencia_nao_vinculada'] as Flag[] } : {}),
    ...(titularInvalidCpfs.size > 0 ? { titularInvalidCpfs: Array.from(titularInvalidCpfs) } : {}),
  };
}
