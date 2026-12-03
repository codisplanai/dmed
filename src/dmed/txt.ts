import { digitsOnly, formatBrl, formatCpf, isValidCnpj, isValidCpf, normalizeAsciiUpper, parseBrDate } from '@/engine/br';
import type {
  BeneficiarioResumo,
  DeclaracaoInfo,
  DmedIssue,
  DmedTxtResult,
  ResponsavelResumo,
  SheetEntry,
} from './types';

/**
 * Gerador do arquivo de importação do PGD Dmed para declarante pessoa jurídica
 * prestadora de serviço de saúde, conforme o leiaute do Anexo Único do
 * ADE Cofis nº 27/2025 (PGD Dmed 2026). Registros: Dmed, RESPO, DECPJ, PSS,
 * RPPSS, BRPPSS e FIMDmed.
 */

/** Maior valor monetário aceito: 9 posições (7 inteiras + 2 decimais). */
export const MAX_VALOR_CENTS = 999_999_999;
export const LINE_BREAK = '\r\n';
/**
 * Último PGD Dmed publicado pela Receita cujo leiaute este gerador segue
 * (ADE Cofis nº 27/2025, PGD Dmed 2026). Atualizar quando sair o PGD Dmed 2027.
 */
export const PGD_DMED_PUBLICADO = 2026;
/** Cada PGD aceita os 6 anos-calendário anteriores ao ano-referência (Dmed 2026: 2020 a 2025). */
export const ANOS_CALENDARIO_ACEITOS = 6;

/** Anos-calendário que o PGD Dmed do ano-referência aceita (situação especial inclui o próprio ano). */
export function anosCalendarioAceitos(anoReferencia: number, situacaoEspecial: boolean): { min: number; max: number } {
  return {
    min: anoReferencia - ANOS_CALENDARIO_ACEITOS,
    max: situacaoEspecial ? anoReferencia : anoReferencia - 1,
  };
}

/** Texto alfanumérico: sem acentos, maiúsculo, sem pipe, espaços simples, cortado no tamanho do campo. */
export function textoCampo(value: string | undefined, max: number): string {
  if (!value) return '';
  return normalizeAsciiUpper(value.replace(/\|/g, ' ').replace(/[\r\n]+/g, ' '))
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/ {2,}/g, ' ')
    .trim()
    .slice(0, max)
    .trim();
}

/** Valor em centavos sem separadores e sem zeros à esquerda; zero vira campo vazio. */
export function valorCampo(cents: number | undefined): string {
  if (!cents) return '';
  return String(cents);
}

/** DD/MM/AAAA -> AAAAMMDD. */
export function dataCampo(br: string | undefined): string {
  if (!br) return '';
  const [d, m, y] = br.split('/');
  return `${y}${m}${d}`;
}

function registro(fields: string[]): string {
  return `${fields.map((f) => f.replace(/\|/g, '')).join('|')}|`;
}

/** Ano-calendário sugerido: a partir de outubro, o ano corrente; antes disso, o anterior. */
export function anoCalendarioSugerido(today: Date = new Date()): number {
  return today.getMonth() >= 9 ? today.getFullYear() : today.getFullYear() - 1;
}

function compareDigits(a: string | undefined, b: string | undefined): number {
  const x = a ?? '';
  const y = b ?? '';
  return x < y ? -1 : x > y ? 1 : 0;
}

/** Valida os dados do declarante/responsável que não vêm da planilha. */
export function validarDeclaracao(info: DeclaracaoInfo, today: Date = new Date()): DmedIssue[] {
  const issues: DmedIssue[] = [];
  const err = (campo: keyof DeclaracaoInfo, mensagem: string) => issues.push({ nivel: 'erro', campo, mensagem });
  const warn = (campo: keyof DeclaracaoInfo, mensagem: string) => issues.push({ nivel: 'aviso', campo, mensagem });

  const ref = info.anoReferencia;
  const refMax = today.getFullYear() + 1;
  if (!Number.isInteger(ref) || ref < PGD_DMED_PUBLICADO || ref > refMax) {
    err('anoReferencia', `Escolha o programa PGD Dmed entre ${PGD_DMED_PUBLICADO} e ${refMax}.`);
  } else {
    const { min, max } = anosCalendarioAceitos(ref, info.situacaoEspecial);
    if (!Number.isInteger(info.anoCalendario) || info.anoCalendario < min || info.anoCalendario > max) {
      err(
        'anoCalendario',
        `O PGD Dmed ${ref} aceita ano-calendário de ${min} a ${max}` +
          (info.situacaoEspecial ? '' : ` (${ref} só em situação especial)`) +
          `. Para ano-calendário ${info.anoCalendario}, use o PGD Dmed ${info.anoCalendario + 1}.`,
      );
    } else if (info.anoCalendario > today.getFullYear()) {
      err('anoCalendario', `Ano-calendário ${info.anoCalendario} ainda não começou.`);
    }
    if (ref > PGD_DMED_PUBLICADO) {
      warn(
        'anoReferencia',
        `O PGD Dmed ${ref} ainda não foi publicado pela Receita; o PGD Dmed ${PGD_DMED_PUBLICADO} recusa este arquivo ("Ano referência não permitido"). ` +
          `O arquivo segue o leiaute do Dmed ${PGD_DMED_PUBLICADO}: importe-o no PGD Dmed ${ref} quando sair e, se o leiaute mudar, gere de novo.`,
      );
    }
  }

  if (!isValidCnpj(info.cnpj)) err('cnpj', 'CNPJ do declarante inválido.');
  if (!textoCampo(info.nomeEmpresarial, 150)) err('nomeEmpresarial', 'Informe o nome empresarial do declarante.');
  if (!isValidCpf(info.cpfResponsavelCnpj)) err('cpfResponsavelCnpj', 'CPF do responsável perante o CNPJ inválido.');
  const cnes = digitsOnly(info.cnes ?? '');
  if (cnes && cnes.length !== 7) err('cnes', 'O CNES tem 7 dígitos.');

  if (!isValidCpf(info.respoCpf)) err('respoCpf', 'CPF do responsável pelo preenchimento inválido.');
  if (!textoCampo(info.respoNome, 60)) err('respoNome', 'Informe o nome do responsável pelo preenchimento.');
  if (digitsOnly(info.respoDdd).length !== 2) err('respoDdd', 'O DDD tem 2 dígitos.');
  const tel = digitsOnly(info.respoTelefone);
  if (tel.length < 8 || tel.length > 9) err('respoTelefone', 'Telefone deve ter 8 ou 9 dígitos (sem o DDD).');
  const ramal = digitsOnly(info.respoRamal ?? '');
  if (ramal.length > 6) err('respoRamal', 'Ramal tem no máximo 6 dígitos.');
  const fax = digitsOnly(info.respoFax ?? '');
  if (fax && (fax.length < 8 || fax.length > 9)) err('respoFax', 'Fax deve ter 8 ou 9 dígitos (sem o DDD).');
  const email = (info.respoEmail ?? '').trim();
  if (email.length > 50) err('respoEmail', 'E-mail tem no máximo 50 caracteres.');
  else if (email && !/^[^\s@|]+@[^\s@|]+\.[^\s@|]+$/.test(email)) err('respoEmail', 'E-mail inválido.');

  if (info.retificadora) {
    const recibo = digitsOnly(info.numeroRecibo ?? '');
    if (recibo && recibo.length !== 12) err('numeroRecibo', 'O número do recibo tem 12 dígitos.');
    if (!recibo) {
      warn('numeroRecibo', 'Retificadora sem número do recibo: só é aceita se a transmissão for com assinatura digital (certificado).');
    }
  }

  if (info.situacaoEspecial) {
    const data = info.dataEvento ? parseBrDate(info.dataEvento) : undefined;
    if (!data) err('dataEvento', 'Informe a data do evento da situação especial (DD/MM/AAAA).');
    else if (Number(data.slice(6)) !== info.anoCalendario) {
      err('dataEvento', 'A data do evento deve estar no ano-calendário da declaração.');
    }
  }
  return issues;
}

interface ResponsavelAcc {
  cpf: string;
  nomes: string[];
  valorProprioCents: number;
  beneficiarios: Map<string, BeneficiarioResumo & { nomes: string[] }>;
}

/** Valida as linhas da planilha e agrupa por responsável (titular) e beneficiário (dependente). */
export function agruparPlanilha(
  entries: SheetEntry[],
  anoCalendario: number,
): { responsaveis: ResponsavelResumo[]; issues: DmedIssue[] } {
  const issues: DmedIssue[] = [];
  const err = (linha: number, mensagem: string) => issues.push({ nivel: 'erro', linha, mensagem });
  const warn = (linha: number | undefined, mensagem: string) => issues.push({ nivel: 'aviso', linha, mensagem });
  const fimAno = `${anoCalendario}1231`;
  const porCpf = new Map<string, ResponsavelAcc>();

  for (const e of entries) {
    let linhaOk = true;
    const nomeTit = textoCampo(e.nomeTitular, 60);
    if (!e.cpfTitular) {
      err(e.linha, 'CPF do titular (responsável pelo pagamento) em branco.');
      linhaOk = false;
    } else if (!isValidCpf(e.cpfTitular)) {
      err(e.linha, `CPF do titular inválido: ${formatCpf(e.cpfTitular)}.`);
      linhaOk = false;
    }
    if (!nomeTit) {
      err(e.linha, 'Nome do titular em branco.');
      linhaOk = false;
    }

    const temDependente = Boolean(e.nomeDependente || e.cpfDependente || e.nascDependente || e.valorDependenteCents);
    const vt = e.valorTitularCents ?? 0;
    const vd = e.valorDependenteCents ?? 0;

    if (vt < 0) {
      err(e.linha, 'Valor do titular negativo.');
      linhaOk = false;
    }
    if (vt > MAX_VALOR_CENTS) {
      err(e.linha, `Valor do titular acima do máximo do leiaute (${formatBrl(MAX_VALOR_CENTS)}).`);
      linhaOk = false;
    }
    if (!temDependente && vt === 0) {
      err(e.linha, 'Linha sem valor: informe o valor pago pelo titular ou apague a linha.');
      linhaOk = false;
    }

    let beneficiario: (BeneficiarioResumo & { nomes: string[] }) | undefined;
    if (temDependente) {
      const nomeDep = textoCampo(e.nomeDependente, 60);
      if (!nomeDep) {
        err(e.linha, 'Dependente sem nome.');
        linhaOk = false;
      }
      if (e.cpfDependente && !isValidCpf(e.cpfDependente)) {
        err(e.linha, `CPF do dependente inválido: ${formatCpf(e.cpfDependente)}.`);
        linhaOk = false;
      }
      if (e.cpfDependente && e.cpfDependente === e.cpfTitular) {
        err(e.linha, 'CPF do dependente igual ao do titular. Lance o valor na coluna do titular.');
        linhaOk = false;
      }
      const nasc = dataCampo(e.nascDependente);
      if (!e.cpfDependente && !nasc) {
        err(e.linha, 'Dependente sem CPF precisa da data de nascimento.');
        linhaOk = false;
      }
      if (nasc && nasc > fimAno) {
        err(e.linha, `Data de nascimento do dependente (${e.nascDependente}) posterior ao ano-calendário.`);
        linhaOk = false;
      }
      if (vd <= 0) {
        err(e.linha, 'Valor do dependente em branco ou zerado.');
        linhaOk = false;
      }
      if (vd > MAX_VALOR_CENTS) {
        err(e.linha, `Valor do dependente acima do máximo do leiaute (${formatBrl(MAX_VALOR_CENTS)}).`);
        linhaOk = false;
      }
      beneficiario = {
        cpf: e.cpfDependente || undefined,
        // Com CPF, a data é opcional no leiaute; mantemos quando informada.
        nascimento: nasc || undefined,
        nome: nomeDep,
        nomes: [nomeDep],
        valorCents: vd,
      };
    }

    if (!linhaOk) continue;

    let acc = porCpf.get(e.cpfTitular);
    if (!acc) {
      acc = { cpf: e.cpfTitular, nomes: [], valorProprioCents: 0, beneficiarios: new Map() };
      porCpf.set(e.cpfTitular, acc);
    }
    acc.nomes.push(nomeTit);
    acc.valorProprioCents += vt;

    if (beneficiario) {
      const key = beneficiario.cpf ? `cpf:${beneficiario.cpf}` : `sem:${beneficiario.nascimento}:${beneficiario.nome}`;
      const prev = acc.beneficiarios.get(key);
      if (prev) {
        prev.valorCents += beneficiario.valorCents;
        prev.nomes.push(beneficiario.nome);
        if (!prev.nascimento && beneficiario.nascimento) prev.nascimento = beneficiario.nascimento;
        else if (beneficiario.nascimento && prev.nascimento !== beneficiario.nascimento) {
          warn(e.linha, `Dependente ${beneficiario.nome} com datas de nascimento diferentes; mantida a primeira.`);
        }
      } else {
        acc.beneficiarios.set(key, beneficiario);
      }
    }
  }

  const responsaveis: ResponsavelResumo[] = [];
  for (const acc of porCpf.values()) {
    const nome = maisFrequente(acc.nomes);
    if (new Set(acc.nomes).size > 1) {
      warn(undefined, `CPF ${formatCpf(acc.cpf)} aparece com nomes diferentes (${[...new Set(acc.nomes)].join(' / ')}); usado "${nome}".`);
    }
    const beneficiarios = [...acc.beneficiarios.values()].map(({ nomes, ...b }) => {
      const nomeB = maisFrequente(nomes);
      if (new Set(nomes).size > 1) {
        warn(undefined, `Dependente de ${nome} aparece com nomes diferentes (${[...new Set(nomes)].join(' / ')}); usado "${nomeB}".`);
      }
      return { ...b, nome: nomeB };
    });
    for (const b of beneficiarios) {
      if (b.valorCents > MAX_VALOR_CENTS) {
        issues.push({ nivel: 'erro', mensagem: `Soma paga a ${b.nome} passa do máximo do leiaute (${formatBrl(MAX_VALOR_CENTS)}).` });
      }
    }
    if (acc.valorProprioCents > MAX_VALOR_CENTS) {
      issues.push({ nivel: 'erro', mensagem: `Soma paga por ${nome} passa do máximo do leiaute (${formatBrl(MAX_VALOR_CENTS)}).` });
    }
    beneficiarios.sort((a, b) => compareDigits(a.cpf, b.cpf) || compareDigits(a.nascimento, b.nascimento) || a.nome.localeCompare(b.nome));
    responsaveis.push({ cpf: acc.cpf, nome, valorProprioCents: acc.valorProprioCents, beneficiarios });
  }
  responsaveis.sort((a, b) => compareDigits(a.cpf, b.cpf));
  return { responsaveis, issues };
}

function maisFrequente(values: string[]): string {
  const count = new Map<string, number>();
  for (const v of values) count.set(v, (count.get(v) ?? 0) + 1);
  let best = values[0] ?? '';
  let bestN = 0;
  for (const [v, n] of count) {
    if (n > bestN) {
      best = v;
      bestN = n;
    }
  }
  return best;
}

/** Valida tudo e, sem erros, monta o conteúdo do arquivo .txt de importação do PGD Dmed. */
export function gerarDmedTxt(
  entries: SheetEntry[],
  info: DeclaracaoInfo,
  opts: { totalPlanilhaCents?: number; today?: Date } = {},
): DmedTxtResult {
  const issues: DmedIssue[] = [...validarDeclaracao(info, opts.today)];
  const { responsaveis, issues: planilhaIssues } = agruparPlanilha(entries, info.anoCalendario);
  issues.push(...planilhaIssues);

  if (entries.length === 0) {
    issues.push({ nivel: 'erro', mensagem: 'A planilha não tem nenhuma linha com dados.' });
  }

  const totalArquivoCents = responsaveis.reduce(
    (sum, r) => sum + r.valorProprioCents + r.beneficiarios.reduce((s, b) => s + b.valorCents, 0),
    0,
  );
  const totalPlanilhaCents =
    opts.totalPlanilhaCents ??
    entries.reduce((s, e) => s + (e.valorTitularCents ?? 0) + (e.valorDependenteCents ?? 0), 0);
  const beneficiarios = responsaveis.reduce((s, r) => s + r.beneficiarios.length, 0);
  const resumo = { responsaveis: responsaveis.length, beneficiarios, totalArquivoCents, totalPlanilhaCents };

  const hasErrors = issues.some((i) => i.nivel === 'erro');
  if (!hasErrors && totalArquivoCents !== totalPlanilhaCents) {
    issues.push({
      nivel: 'erro',
      mensagem: `O total do arquivo (${formatBrl(totalArquivoCents)}) não bate com o total da planilha (${formatBrl(totalPlanilhaCents)}).`,
    });
  }
  if (issues.some((i) => i.nivel === 'erro')) {
    return { issues, responsaveis, resumo };
  }

  const lines: string[] = [];
  lines.push(
    registro([
      'Dmed',
      String(info.anoReferencia),
      String(info.anoCalendario),
      info.retificadora ? 'S' : 'N',
      info.retificadora ? digitsOnly(info.numeroRecibo ?? '') : '',
      '',
    ]),
  );
  lines.push(
    registro([
      'RESPO',
      digitsOnly(info.respoCpf),
      textoCampo(info.respoNome, 60),
      digitsOnly(info.respoDdd),
      digitsOnly(info.respoTelefone),
      digitsOnly(info.respoRamal ?? ''),
      digitsOnly(info.respoFax ?? ''),
      (info.respoEmail ?? '').trim(),
    ]),
  );
  lines.push(
    registro([
      'DECPJ',
      digitsOnly(info.cnpj),
      textoCampo(info.nomeEmpresarial, 150),
      '1',
      '',
      digitsOnly(info.cnes ?? ''),
      digitsOnly(info.cpfResponsavelCnpj),
      info.situacaoEspecial ? 'S' : 'N',
      info.situacaoEspecial ? dataCampo(parseBrDate(info.dataEvento ?? '')) : '',
      '',
    ]),
  );
  lines.push(registro(['PSS']));
  for (const r of responsaveis) {
    lines.push(registro(['RPPSS', r.cpf, r.nome, valorCampo(r.valorProprioCents)]));
    for (const b of r.beneficiarios) {
      lines.push(registro(['BRPPSS', b.cpf ?? '', b.nascimento ?? '', b.nome, valorCampo(b.valorCents)]));
    }
  }
  lines.push(registro(['FIMDmed']));

  return { issues, responsaveis, resumo, txt: lines.join(LINE_BREAK) + LINE_BREAK };
}

/** Bytes do arquivo em ISO-8859-1 (o texto já sai só com ASCII, então é 1 byte por caractere). */
export function encodeDmedTxt(txt: string): Uint8Array {
  const out = new Uint8Array(txt.length);
  for (let i = 0; i < txt.length; i++) {
    const code = txt.charCodeAt(i);
    out[i] = code < 256 ? code : 0x3f;
  }
  return out;
}

/** Nome sugerido: DMED_<CNPJ>_<ano-calendário>.txt */
export function dmedTxtFilename(info: Pick<DeclaracaoInfo, 'cnpj' | 'anoCalendario' | 'retificadora'>): string {
  return `DMED_${digitsOnly(info.cnpj)}_${info.anoCalendario}${info.retificadora ? '_RETIFICADORA' : ''}.txt`;
}
