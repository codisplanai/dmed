# Dmed NFS-e PWA — Design Spec

Data: 2026-12-02 · Status: aprovado em conversa, aguardando revisão escrita

## 1. Objetivo
PWA que lê XMLs de NFS-e (ABRASF 1.0, 2.0x e NFS-e Nacional) 100% no navegador, extrai titular/dependentes/valores e preenche a planilha-modelo Dmed da empresa (xlsx preservando layout, ou csv). Supabase guarda apenas cadastros (empresas, modelos, mapeamentos) e metadados de lotes. Nenhum XML ou dado de paciente sai do navegador.

Critério de sucesso: o lote real de exemplo (9 notas NAPE, `planilhadmedparateste.zip`) gera as linhas esperadas da seção 6 sem edição manual, exceto as notas sinalizadas.

## 2. Stack
- Vite + React + TypeScript + Tailwind + shadcn/ui; react-router.
- vite-plugin-pwa (registerType autoUpdate, precache só do app shell, manifest pt-BR, ícones 192/512/maskable).
- Parsing: DOMParser nativo (testes: Vitest + jsdom).
- Zip de entrada: jszip.
- Escrita xlsx preservando modelo: **ExcelJS** (SheetJS CE não preserva estilos). Leitura de cabeçalhos de modelo, CSV e relatório de auditoria: **SheetJS (xlsx)**.
- Supabase JS client; app funciona sem `.env` (cadastros desativados, modelo padrão embutido).

## 3. Estrutura
```
supabase/ config.toml, migrations/20261202000000_init.sql, seed.sql
public/ pwa-192.png, pwa-512.png, maskable-512.png, favicon.svg
src/engine/  types.ts xml.ts nfse.ts filters.ts discriminacao.ts allocate.ts br.ts batch.ts __tests__/ __fixtures__/
src/export/  template.ts csv.ts audit.ts defaultTemplate.ts
src/lib/     supabase.ts utils.ts
src/components/ui/ (shadcn)  src/features/{upload,grid,companies,templates,auth}
src/App.tsx src/main.tsx
```
`src/engine` é TS puro (sem React), toda regra de negócio vive lá.

## 4. Motor de extração

### 4.1 Leitura XML (`xml.ts`, `nfse.ts`)
- Busca por `localName`, ignorando namespace. Um arquivo pode conter N notas (`ListaNfse`, `CompNfse` múltiplos, `NFSe`).
- `NfseDoc`: `{ fileName, numeroCompleto, numero (curto), tomador: { tipo: 'CPF'|'CNPJ'|null, doc, nome }, valorTotal, discriminacao (bruta), cancelada: boolean, substituiNumero?: string, chaveAcesso?: string, layout: 'abrasf'|'nacional' }`.
- Mapeamento de campos (primeiro encontrado):
  - Número: `InfNfse/Numero` (filho direto) | `nNFSe`.
  - Tomador: elemento `Tomador` | `TomadorServico` | `toma`; dentro: `Cpf`/`CPF` → CPF, `Cnpj`/`CNPJ` → CNPJ; nome `RazaoSocial` | `NomeRazaoSocial` | `xNome`.
  - Valor total: `Servico/Valores/ValorServicos` | `vServPrest/vServ` (decimal com ponto).
  - Discriminação: `Discriminacao` | `xDescServ`.
  - Chave: `ChaveAcesso` | atributo `Id` de `infNFSe` (sem prefixo `NFS`).
  - Substituição: `NfseSubstituida` (número da nota que esta substitui).
- Número curto: se 15 dígitos começando com `20` (ano + sequência), remove os 4 primeiros e zeros à esquerda (`202600000000008` → `8`); senão remove zeros à esquerda. Número completo fica no log de auditoria.

### 4.2 Filtros (`filters.ts`) — nota ignorada com motivo
Ordem de avaliação; primeiro que bater define o motivo:
1. **Cancelada**: existe `NfseCancelamento`, `Cancelamento` ou `ConfirmacaoCancelamento` na mesma `CompNfse`; ou `Situacao`/`SituacaoNfse`/`StatusNfse` = `2` ou contém "cancel"; ou `cStat` ∈ {101101, 102, 135, 155} quando vier em evento; ou arquivo de evento NFS-e Nacional (`pedRegEvento`/`evento` contendo `e101101` ou `tpEvento` 101101) cuja `chNFSe` = chave de uma nota do lote. O arquivo de evento em si não gera linha nem conta como nota.
2. **Substituída**: nota cujo número aparece em `NfseSubstituida` de outra nota do lote, ou que contém `SubstituicaoNfse/NfseSubstituidora`. Motivo: `Substituída pela nota X`.
3. **Tomador CNPJ**: `tomador.tipo === 'CNPJ'`.
4. **Sem tomador CPF**: tomador ausente/sem documento → ignorada com motivo "Tomador sem CPF".
- XML inválido/não-NFS-e → entrada de erro no log ("Arquivo X: XML inválido").
- Mensagem padrão: `Nota {numero} ignorada: {motivo}`.

### 4.3 Discriminação (`discriminacao.ts`)
Normalização: literais `\s\n`, `\n`, `\r\n`, `|` e `;` viram quebra de linha; espaços múltiplos colapsados; comparação feita em versão sem acento e maiúscula, mas nomes retornados como no texto (trim, espaços simples).

Segmentação em **blocos de paciente** por marcadores (regex, case-insensitive, sem acento):
- `PARA (O|A|OS|AS)? (MENOR|MENORES|MENO|MENINO|MENINA|JOVEM|SENHORA|SENHOR|SRA|SR|PACIENTE|DEPENDENTE|FILHO|FILHA|BEBE|CRIANCA)?[ ,:-]*` seguido de nome.
- `PACIENTE[:\-]`, `DEPENDENTE[:\-]`, `ATENDIMENTO (PARA|DE|A)`, `BENEFICIARIO[:\-]`, `CONSULTA\s*-\s*` + nome.
- Linha que começa com nome (≥2 palavras, sem termo de procedimento) imediatamente seguido de `DN`/`CPF` na mesma linha (ex.: nota 50 segunda criança sem novo "PARA").
- `PARA O TOMADOR` (ou nome igual ao tomador, comparação sem acento) → bloco do **titular**.
Texto antes do primeiro bloco = bloco "preâmbulo" (dono = titular).

Extração por bloco:
- **Nome**: palavras (letras, acentos, apóstrofo) após o marcador até encontrar: `DN`, `D/N`, `NASC`, `CPF`, `CRM`, quebra de linha, `R$`, número, ou palavra da lista de termos não-nome. Exige ≥1 palavra com ≥2 letras; descarta artigos/preposições soltos no fim. Termos não-nome (lista inicial, extensível): VACINA(S), DOSE, CONSULTA, RETORNO, EXAME, PROCEDIMENTO, INFLUENZA, PNEUMO, MENINGITE, MENINGO, ACWY, HEXA, PENTA, ROTA, ROTAVIRUS, VIRUS, TRIPLICE, VIRAL, HERPES, ZOSTER, ABRYSVO, HPV, HEPATITE, FEBRE, AMARELA, BCG, DTPA, VARICELA, DENGUE, COVID, REFERENTE, SEGUNDA, PRIMEIRA, TERCEIRA, REFORCO, VALOR, TOTAL, SERVICO(S), MEDICO, PEDIATRA, GASTROPEDIATRA, CRM, RQE, RQN.
- **Exclusão de profissional**: nome seguido em até 40 caracteres de `CRM`/`RQE`/`RQN`/`CRO`/`CRP`, ou precedido de `DR`, `DRA`, `COM`, `MEDICO(A)`, `PEDIATRA`, `*PEDIATRA` → não é paciente.
- **CPF**: `CPF[.:\s]*` + 11 dígitos com separadores `.`, `-`, espaço (ex.: `095.933.329-01`, `136 442 365 00`, `CPF.099.626.775-13`). Também 11 dígitos formatados sem rótulo. Valida DV; inválido → campo vazio + flag `cpf_invalido` (texto bruto na auditoria). Saída formatada `000.000.000-00`.
- **DN**: `(DN|D/N|D\.N\.|NASC\w*|NASCIDO\(A\)? EM)[.:\s]*` + `DD/MM/AAAA` ou `DD/MM/AA` (aceita `-` e `.` como separador). AA → 20AA se ≤ ano atual 2 dígitos, senão 19AA. Data inválida → vazio. Saída `DD/MM/AAAA`.
- **Valores**: `R\s?\$\s*` + número BR; ou número BR com exatamente 2 decimais após vírgula (`500,00`, `1.270,00`) não precedido de `/` ou dígito-ponto-de-data. Nunca contar números de CRM, CPF, datas. Soma de todos os valores do bloco = valor do dono.
- Dependente detectado com só nome → flag `so_nome`.
- Dedupe: mesmo nome normalizado em dois blocos → fundir (somar valores, preencher CPF/DN faltantes).

Resultado: `{ titularValor?: number (soma preâmbulo + blocos do titular), dependentes: [{ nome, cpf?, nascimento?, valor?, trecho }] }`.

### 4.4 Rateio (`allocate.ts`) — gera `DmedRow[]`
`DmedRow`: `{ id, nota, cpfTitular, nomeTitular, valorTitular?: number, nascDependente?, cpfDependente?, nomeDependente?, valorDependente?: number, flags: Flag[], discriminacao, arquivo }`. Valores em centavos internamente (inteiros) para evitar erro de ponto flutuante.
Sejam T = valor total, D = dependentes, S = soma dos valores conhecidos de D.
- **A** D vazio → 1 linha titular, valorTitular = T. (Valores do preâmbulo são ignorados para o rateio.)
- **B** todos de D com valor e S ≤ T → 1 linha por dependente (repete CPF/nome titular, valorDependente = valor, valorTitular vazio). Se T − S > 0 → linha adicional do titular com valorTitular = T − S, flag `rateio_diferenca`. Se S = T, sem linha de titular.
- **C1** |D| = 1 e sem valor → dependente recebe T, flag `valor_total_atribuido`.
- **C2** |D| ≥ 2 e nenhum com valor → 1 linha titular com T + 1 linha por dependente sem valor; todas com flag `multiplos_sem_valor`.
- **Misto** alguns com valor, outros não → com valor recebem o seu; sem valor ficam vazios; T − S vai ao titular (se > 0); todas flag `valores_parciais`.
- **S > T** → descarta valores individuais e aplica C1/C2; flag `soma_excede_total`.
- Campos ausentes sempre vazios (nunca "N/A", zeros, placeholders).
- Linha do titular: colunas de dependente vazias.

### 4.5 Lote (`batch.ts`)
Entrada: `File[]` (xml e zip; zip expandido, só `.xml`, ignora `__MACOSX`). Saída: `{ rows, skipped: SkipEntry[], errors, stats: { arquivosLidos, notasValidas, notasIgnoradas, linhasComRevisao, valorTotal } }`. valorTotal = soma de T das notas válidas. Notas duplicadas (mesma chave ou mesmo número+prestador) → mantém a primeira, ignora repetidas com motivo "Duplicada".

## 5. Exportação
- Campos mapeáveis: `nota`, `cpf_titular`, `nome_titular`, `valor_titular`, `nasc_dependente`, `cpf_dependente`, `nome_dependente`, `valor_dependente`.
- **Modelo padrão embutido** (layout Nape): cabeçalho linha 4, dados a partir da linha 5; A=NFS, B=CPF TITULAR, C=NOME TITULAR, D=VALOR (titular), E=DT NASC.DEP., F=CPF/DEP., G=NOME DEPENDENTE, H=VALOR (dependente). Sem modelo, gera workbook novo com esse cabeçalho.
- **xlsx (ExcelJS)**: carrega o arquivo modelo, escreve só valores nas células mapeadas a partir de `data_start_row`, mantém estilo da célula/coluna existente; valores como número com `numFmt '#,##0.00'` apenas se a célula não tiver formato; CPF e datas como texto. Preserva abas ocultas, larguras, cabeçalho.
- **csv (SheetJS)**: separador `;`, decimal vírgula (`1270,00`), UTF-8 com BOM, cabeçalho = rótulos do modelo.
- **Auditoria**: xlsx com abas "Ignoradas" (arquivo, nota, número completo, motivo), "Revisão" (nota, flags, trecho da discriminação), "Erros".
- Nome do arquivo: `Dmed_{empresa}_{AAAA-MM-DD}.xlsx`.

## 6. Resultado esperado no lote de exemplo (valores em R$)
| Nota | Linhas |
|---|---|
| 8 | titular 1.270,00 (sem dependente; valores do preâmbulo ignorados) |
| 9 | dependente PAOLA… DN 18/05/1999 CPF 095.933.329-01 = 1.900,00 (C1, flag) |
| 11 | dependente DAVI… DN 26/12/2019 CPF 117.750.715-37 = 480,00 (C1, flag); médica ADELINA não é dependente |
| 48 | MICHI… DN 05/05/2025 = 500,00; MAYUMI… DN 11/03/2016 CPF 099.626.775-13 = 500,00 |
| 50 | titular 1.140,00 + MARIA CECILIA… e MARIA LUISA… sem valor (C2, flag) |
| 72 | VALENTINA… CPF 088.321.185-80 = 770,00; MARIA LINDA… DN 07/11/2024 = 160,00 |
| 228 | ELZA AMORIM SOUZA DN 19/04/1959 CPF 389.538.385-68 = 950,00 (C1, flag) |
| 238 | titular 1.900,00 ("PARA O TOMADOR") |
| 313 | GABRIELA… 140,00; GABRIEL BORGES SOUSA 1.390,00; LARA BORGES SOUSA 140,00; titular 140,00 (diferença) |
Totais: 9 lidas, 9 válidas, 0 ignoradas, valor total 11.380,00.

## 7. Supabase
Migration `supabase/migrations/20261202000000_init.sql`:
- `companies(id uuid pk default gen_random_uuid(), owner_id uuid not null default auth.uid() references auth.users on delete cascade, cnpj text not null check (cnpj ~ '^\d{14}$'), razao_social text not null, nome_fantasia text, municipio text, uf char(2), padrao_xml text not null default 'auto' check in ('auto','abrasf_1','abrasf_2','nacional'), created_at, updated_at, unique(owner_id, cnpj))`.
- `spreadsheet_templates(id, owner_id uuid null default auth.uid(), company_id uuid null references companies on delete cascade, name text not null, storage_path text, file_type text check in ('xlsx','csv'), sheet_name text, header_row int not null default 1, data_start_row int not null default 2, created_at, updated_at)`. owner_id null = global.
- `column_mappings(id, template_id uuid not null references spreadsheet_templates on delete cascade, field text not null check in (8 campos), column_letter text not null check (column_letter ~ '^[A-Z]{1,3}$'), header_label text, unique(template_id, field))`.
- `processing_batches(id, owner_id default auth.uid(), company_id null, template_id null, total_files int, valid_notes int, skipped_notes int, flagged_rows int, total_value numeric(14,2), created_at)` — sem dados de paciente.
- Trigger `updated_at`.
- RLS habilitado em todas. companies/processing_batches: all where `owner_id = auth.uid()`. spreadsheet_templates: select `owner_id = auth.uid() or owner_id is null`; insert/update/delete `owner_id = auth.uid()`; company_id, se informado, deve pertencer ao usuário (check via `exists`). column_mappings: select se template visível; escrita se template `owner_id = auth.uid()`.
- Storage: bucket privado `templates`; policies em `storage.objects` para `bucket_id='templates' and (storage.foldername(name))[1] = auth.uid()::text` (select/insert/update/delete).
- `seed.sql`: modelo global "Dmed padrão (Nape)" + 8 mapeamentos da seção 5.
- Ambiente local: `npx supabase start` (requer Docker, ainda não instalado). App sem `.env` → cadastros mostram aviso "Supabase não configurado".

## 8. Interface
- **/ Processar**: seletores Empresa/Modelo; dropzone (xml/zip, múltiplos); 5 cards (XMLs lidos, Notas válidas, Ignoradas, Revisão sugerida, Valor total BRL); grade editável inline (todas as células; adicionar/remover linha; "Reprocessar" refaz a partir dos arquivos mantidos em memória, descartando edições após confirmação); linha com flag = borda/badge amarela + popover com motivos e `<Discriminacao>` original; painel colapsável "Notas ignoradas"; botões Exportar XLSX, CSV, Auditoria.
- **/empresas**: tabela + dialog CRUD; CNPJ com máscara e validação de DV.
- **/modelos**: upload xlsx/csv → Storage `{uid}/{uuid}.{ext}`; detecção da linha de cabeçalho (primeira linha nas 20 primeiras com ≥3 rótulos conhecidos: NFS, NOTA, CPF, NOME, VALOR, NASC, DEP); De/Para: para cada campo, select de coluna exibindo `Letra — rótulo`; pré-mapeamento por similaridade; duas colunas "VALOR" resolvidas por posição (primeira = titular, segunda = dependente).
- **Auth**: e-mail/senha Supabase, exigido só em /empresas e /modelos.
- Valores exibidos em BRL (`Intl.NumberFormat('pt-BR', {style:'currency', currency:'BRL'})`).

## 9. Testes
- Vitest + jsdom. TDD no motor.
- Fixtures sintéticas (nomes e CPFs fictícios com DV válido) reproduzindo os padrões reais: titular puro com itens valorados; dependente completo (nome+DN+CPF); dependente só nome (`Paciente: Maria Silva`, `Consulta - Lucas`); rateio de diferença com "PARA O TOMADOR"; múltiplos dependentes sem valor; misto; soma > total; tomador CNPJ; cancelada (ABRASF `NfseCancelamento` e evento Nacional 101101); substituída; nacional (`NFSe/infNFSe/DPS/infDPS/toma/CPF`, `xDescServ`, `vServ`); profissional com CRM não vira dependente; CPF inválido; DN `DD/MM/AA`.
- Teste de integração opcional (`describe.skipIf(!existsSync(zip))`) contra `planilhadmedparateste.zip`, verificando contagens e valores da seção 6 (sem asserts sobre nomes no código commitado além de iniciais/valores).
- Exportação: teste que preenche o modelo padrão e relê com ExcelJS conferindo células D/H e preservação de cabeçalho.

## 10. Fora de escopo
Regex configurável por município; OCR de PDF; envio de XML a servidor; multiusuário/organização; geração do arquivo .txt oficial da Dmed.
