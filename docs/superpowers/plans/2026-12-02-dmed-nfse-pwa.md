# Dmed NFS-e PWA Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Construir um PWA 100% local-first em React + TypeScript que extrai dados fiscais/pacientes de XMLs de NFS-e (ABRASF 1.0/2.0x e Nacional), aplica rateio Dmed com conferência auditável inline, exporta preservando planilhas-modelo (ExcelJS/SheetJS) e integra cadastros opcionais via Supabase.

**Architecture:** `src/engine/` contém todo o domínio em TypeScript puro (leitura XML agnóstica a namespace, filtros de lote, parser determinístico de `<Discriminacao>`, rateio em centavos inteiros e expansão de `.zip`). `src/export/` preenche modelos `.xlsx` via ExcelJS (preservando estilos/abas ocultas) e gera CSV/auditoria via SheetJS. `src/features/` fornece o dashboard de processamento (funciona offline e sem Supabase) e cadastros autenticados (`/empresas`, `/modelos`) respaldados por migrations SQL com RLS por `owner_id`.

**Tech Stack:** Vite, React 19, TypeScript, Tailwind CSS v4 (`@tailwindcss/vite`), shadcn/ui (Radix + Lucide), `react-router-dom`, `vite-plugin-pwa`, `jszip`, `exceljs`, `xlsx` (SheetJS), `@supabase/supabase-js`, Vitest + jsdom + React Testing Library.

**Spec:** [docs/superpowers/specs/2026-12-02-dmed-nfse-design.md](../specs/2026-12-02-dmed-nfse-design.md)

## Global Constraints
- Processamento 100% client-side: nenhum XML ou dado de paciente sai do navegador (exceto metadados numéricos opcionais em `processing_batches`).
- Campos ausentes ficam sempre em branco (`undefined` no modelo, célula vazia na planilha) — nunca `"N/A"`, `"000.000.000-00"` ou placeholders.
- Aritmética monetária interna em centavos inteiros (`number` inteiro) para evitar erro de ponto flutuante.
- Escrita `.xlsx` preservando modelo usa **ExcelJS**; leitura de cabeçalhos, `.csv` (`;` + vírgula decimal + UTF-8 BOM) e auditoria usam **SheetJS**.
- App funciona sem `.env` do Supabase (cadastros exibem aviso "Supabase não configurado"; tela `/` usa modelo padrão embutido layout Nape ou `.xlsx` carregado localmente na sessão).
- `planilhadmedparateste.zip` nunca entra no git nem tem PII copiado para código/testes commitados.

## Review Focus
1. **XML com UTF-8 BOM ou namespaces (`ns2:Nfse`, `xmlns`)**: busca apenas por `localName`, removendo BOM antes do `DOMParser` (testado na Task 3).
2. **Literal `\s\n` e diferença de acentuação no nome do Tomador**: `PARA O TOMADOR JOAO SILVA` deve bater com Tomador `JOÃO SILVA` e `\s\n` literal vira quebra de linha (testado na Task 4).
3. **Números que não são dinheiro (`CRM 13671`, `PNEUMO 20V`, datas `05/05/2025`, CPF) vs valores `R $ 770,00` e `500,00` solto**: parser ignora códigos/datas/CPFs e soma apenas valores monetários reais (testado na Task 4).
4. **Planilha-modelo com milhares de linhas vazias pré-formatadas e abas ocultas (como `Nape 2026-2027.xlsx` com 4.713 linhas e 3 abas ocultas)**: ExcelJS deve escrever via `sheet.getRow(dataStartRow + i)` — nunca `sheet.addRow` — preservando estilos e abas ocultas (testado na Task 6).
5. **Edição inline na grade antes de exportar e ação "Reprocessar"**: exportação serializa o estado editado da grade (mantendo células apagadas vazias) e "Reprocessar" restaura a partir dos arquivos mantidos em memória após confirmação (testado na Task 7).

---

## File Map

- Config/PWA: `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `.env.example`, `public/{favicon.svg,pwa-192.png,pwa-512.png,maskable-512.png}`
- Supabase: `supabase/config.toml`, `supabase/migrations/20261202000000_init.sql`, `supabase/seed.sql`, `src/lib/supabase.ts`
- Engine: `src/engine/{types.ts,br.ts,xml.ts,nfse.ts,filters.ts,discriminacao.ts,allocate.ts,batch.ts}` + `__fixtures__/nfseSamples.ts` + `__tests__/{br,nfse-filters,discriminacao,allocate,batch,real-zip.integration}.test.ts`
- Export: `src/export/{defaultTemplate.ts,headers.ts,template.ts,csv.ts,audit.ts,download.ts}` + `__tests__/export.test.ts`
- UI: `src/lib/utils.ts`, `src/components/ui/*`, `src/components/Layout.tsx`, `src/features/upload/{UploadPanel.tsx,SummaryCards.tsx,ProcessPage.tsx}`, `src/features/grid/AuditGrid.tsx`, `src/features/auth/AuthGate.tsx`, `src/features/companies/{companiesApi.ts,CompaniesPage.tsx}`, `src/features/templates/{templatesApi.ts,TemplatesPage.tsx}`, `src/App.tsx`, `src/main.tsx`

---

### Task 1: Project Scaffold, PWA Config, Vitest & Supabase Schema

**Files:**
- Create: `package.json`, `tsconfig.json`, `tsconfig.app.json`, `tsconfig.node.json`, `vite.config.ts`, `vitest.config.ts`, `index.html`, `.env.example`
- Create: `public/favicon.svg`, `public/pwa-192.png`, `public/pwa-512.png`, `public/maskable-512.png`
- Create: `src/index.css`, `src/main.tsx`, `src/App.tsx`, `src/lib/utils.ts`, `src/lib/supabase.ts`
- Create: `supabase/config.toml`, `supabase/migrations/20261202000000_init.sql`, `supabase/seed.sql`
- Test: `src/lib/__tests__/supabase.test.ts`

**Interfaces:**
- Produces:
  - `src/lib/utils.ts`: `cn(...inputs: ClassValue[]): string`
  - `src/lib/supabase.ts`: `supabase: SupabaseClient | null`, `isSupabaseConfigured(): boolean`, `createSupabaseClient(url?: string, anonKey?: string): SupabaseClient | null`

- [ ] **Step 1: Initialize Vite + React + TS project and install dependencies**
  Create `package.json` (scripts: `dev`, `build`, `preview`, `typecheck` = `tsc --noEmit`, `test` = `vitest run`, `test:watch` = `vitest`) and install:
  - Runtime: `react`, `react-dom`, `react-router-dom`, `lucide-react`, `clsx`, `tailwind-merge`, `class-variance-authority`, `@radix-ui/react-dialog`, `@radix-ui/react-popover`, `@radix-ui/react-select`, `@radix-ui/react-label`, `@radix-ui/react-slot`, `jszip`, `exceljs`, `xlsx`, `@supabase/supabase-js`
  - Dev: `vite`, `@vitejs/plugin-react`, `vite-plugin-pwa`, `tailwindcss`, `@tailwindcss/vite`, `typescript`, `@types/react`, `@types/react-dom`, `vitest`, `jsdom`, `@testing-library/react`, `@testing-library/jest-dom`, `@testing-library/user-event`
  Configure path alias `@` -> `./src` in `tsconfig.json`, `tsconfig.app.json`, `vite.config.ts`, and `vitest.config.ts` (environment: `jsdom`, setupFiles: `src/test/setup.ts`).

- [ ] **Step 2: Configure PWA (`vite.config.ts`) and generate static icons**
  Configure `VitePWA({ registerType: 'autoUpdate', workbox: { globPatterns: ['**/*.{js,css,html,svg,png,ico}'] }, manifest: { name: 'Dmed NFS-e — Extrator Fiscal', short_name: 'Dmed NFS-e', lang: 'pt-BR', start_url: '/', display: 'standalone', background_color: '#ffffff', theme_color: '#0f172a', icons: [...] } })`.
  Generate minimal crisp medical/fiscal SVG favicon and valid PNG icons (`192x192`, `512x512`, `maskable-512.png`) in `public/`.

- [ ] **Step 3: Create Supabase local config, SQL migration with RLS, and seed**
  - `supabase/config.toml`: project_id `dmed-nfse`, standard local ports (api 54321, db 54322, studio 54323).
  - `supabase/migrations/20261202000000_init.sql`:
    - Function `set_updated_at()` + triggers on `companies`, `spreadsheet_templates`.
    - Tables: `companies`, `spreadsheet_templates`, `column_mappings`, `processing_batches` with exact columns, constraints, and unique indexes from Spec Section 7.
    - Enable RLS on all 4 tables + policies:
      - `companies`, `processing_batches`: `FOR ALL USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid())`.
      - `spreadsheet_templates`: `SELECT` when `owner_id = auth.uid() OR owner_id IS NULL`; `INSERT/UPDATE/DELETE` when `owner_id = auth.uid()` and (`company_id IS NULL` OR `EXISTS (SELECT 1 FROM companies c WHERE c.id = company_id AND c.owner_id = auth.uid())`).
      - `column_mappings`: `SELECT` when parent template visible (`owner_id = auth.uid() OR owner_id IS NULL`); `INSERT/UPDATE/DELETE` when parent template `owner_id = auth.uid()`.
    - Storage bucket `templates` (`public = false`) inserted into `storage.buckets` (`ON CONFLICT DO NOTHING`) + `storage.objects` policies restricting `select/insert/update/delete` to `bucket_id = 'templates' AND (storage.foldername(name))[1] = auth.uid()::text`.
  - `supabase/seed.sql`: idempotent insert of global template `"Dmed padrão (Nape)"` (`owner_id = NULL`, `company_id = NULL`, `file_type = 'xlsx'`, `header_row = 4`, `data_start_row = 5`) and its 8 `column_mappings` (`A`..`H`).
  - `.env.example`: `VITE_SUPABASE_URL=` and `VITE_SUPABASE_ANON_KEY=`.

- [ ] **Step 4: Write failing test for `createSupabaseClient`**
  ```ts
  // src/lib/__tests__/supabase.test.ts
  import { describe, it, expect } from 'vitest';
  import { createSupabaseClient } from '@/lib/supabase';

  describe('createSupabaseClient', () => {
    it('returns null when env vars are missing or blank', () => {
      expect(createSupabaseClient(undefined, undefined)).toBeNull();
      expect(createSupabaseClient('', 'key')).toBeNull();
      expect(createSupabaseClient('https://example.supabase.co', '')).toBeNull();
    });

    it('returns client when url and anon key are provided', () => {
      const client = createSupabaseClient('https://example.supabase.co', 'anon-key');
      expect(client).not.toBeNull();
    });
  });
  ```
  Run: `npx vitest run src/lib/__tests__/supabase.test.ts` -> Expected: FAIL (module not found).

- [ ] **Step 5: Implement `src/lib/supabase.ts`, `src/lib/utils.ts`, and minimal `App.tsx`/`main.tsx`**
  Implement `createSupabaseClient`, `supabase`, `isSupabaseConfigured`, `cn`, Tailwind CSS entry `src/index.css` (with shadcn CSS custom properties), and placeholder `App.tsx`.

- [ ] **Step 6: Verify tests, typecheck, and PWA production build**
  Run:
  - `npx vitest run` -> PASS
  - `npm run typecheck` -> exit 0
  - `npm run build` -> exit 0; verify `dist/sw.js` and `dist/manifest.webmanifest` exist.

- [ ] **Step 7: Commit**
  ```bash
  git add package.json package-lock.json tsconfig*.json vite.config.ts vitest.config.ts index.html .env.example public src supabase
  git commit -m "chore: scaffold Vite PWA, Vitest e schema Supabase"
  ```

---

### Task 2: Core Domain Types & Brazilian Formatters/Validators (`types.ts`, `br.ts`)

**Files:**
- Create: `src/engine/types.ts`
- Create: `src/engine/br.ts`
- Test: `src/engine/__tests__/br.test.ts`

**Interfaces:**
- Produces (`src/engine/types.ts`):
  - `DmedField = 'nota' | 'cpf_titular' | 'nome_titular' | 'valor_titular' | 'nasc_dependente' | 'cpf_dependente' | 'nome_dependente' | 'valor_dependente'`
  - `Flag = 'so_nome' | 'cpf_invalido' | 'rateio_diferenca' | 'valor_total_atribuido' | 'multiplos_sem_valor' | 'valores_parciais' | 'soma_excede_total'`
  - `NfseDoc = { fileName: string; numeroCompleto: string; numero: string; prestadorCnpj?: string; tomador: { tipo: 'CPF' | 'CNPJ' | null; doc?: string; nome: string }; valorTotalCents: number; discriminacao: string; cancelada: boolean; substituiNumero?: string; substituidaPor?: string; chaveAcesso?: string; layout: 'abrasf' | 'nacional' }`
  - `ExtractedDependent = { nome: string; cpf?: string; nascimento?: string; valorCents?: number; trecho: string; flags: Flag[]; invalidCpfs?: string[] }`
  - `DiscriminacaoResult = { titularValorCents?: number; dependentes: ExtractedDependent[] }`
  - `DmedRow = { id: string; nota: string; numeroCompleto: string; cpfTitular: string; nomeTitular: string; valorTitularCents?: number; nascDependente?: string; cpfDependente?: string; nomeDependente?: string; valorDependenteCents?: number; flags: Flag[]; discriminacao: string; arquivo: string; invalidCpfs?: string[] }`
  - `SkipEntry = { arquivo: string; nota: string; numeroCompleto: string; motivo: string; mensagem: string }`
  - `BatchError = { arquivo: string; erro: string }`
  - `BatchStats = { arquivosLidos: number; notasValidas: number; notasIgnoradas: number; linhasComRevisao: number; valorTotalCents: number }`
  - `BatchResult = { rows: DmedRow[]; skipped: SkipEntry[]; errors: BatchError[]; stats: BatchStats }`
  - `ColumnMapping = { field: DmedField; columnLetter: string; headerLabel?: string }`
  - `TemplateConfig = { id?: string; name: string; fileType: 'xlsx' | 'csv'; sheetName?: string; headerRow: number; dataStartRow: number; mappings: ColumnMapping[] }`
- Produces (`src/engine/br.ts`):
  - `digitsOnly(raw: string): string`
  - `isValidCpf(raw: string): boolean`
  - `formatCpf(raw: string): string`
  - `isValidCnpj(raw: string): boolean`
  - `formatCnpj(raw: string): string`
  - `parseBrDate(raw: string, refYear?: number): string | undefined`
  - `parseBrMoneyCents(raw: string): number | undefined`
  - `parseXmlMoneyCents(raw: string): number | undefined`
  - `formatBrl(cents: number): string`
  - `formatCsvMoney(cents: number): string`
  - `formatShortNfseNumber(full: string): string`
  - `normalizeAsciiUpper(text: string): string`

- [ ] **Step 1: Write failing tests in `src/engine/__tests__/br.test.ts`**
  Cover:
  - `isValidCpf`: valid synthetic CPFs (`52998224725`, `11144477735`), formatted (`529.982.247-25`, `529 982 247 25`), invalid check digit (`52998224726`), repeated digits (`11111111111`), wrong length.
  - `isValidCnpj` & `formatCnpj`: valid (`11222333000181` -> `11.222.333/0001-81`), invalid DV, repeated digits.
  - `parseBrDate`: `18/05/1999`, `05-05-2025`, `11.03.2016`, 2-digit year with `refYear=2026` (`15/03/21` -> `15/03/2021`, `19/04/59` -> `19/04/1959`, `01/01/26` -> `01/01/2026`), invalid calendar dates (`31/02/2025`, `29/02/2025`, `32/01/2020`) -> `undefined`, leap year `29/02/2024` -> `29/02/2024`.
  - `parseBrMoneyCents`: `770,00` -> `77000`, `1.270,50` -> `127050`, `500,00` -> `50000`, `0,00` -> `0`, invalid -> `undefined`.
  - `parseXmlMoneyCents`: `1270` -> `127000`, `950.5` -> `95050`, `38.10` -> `3810`, `1,270.00` invalid or handled cleanly.
  - `formatShortNfseNumber`: `202600000000008` -> `8`, `202600000000313` -> `313`, `00001045` -> `1045`, `0` -> `0`.
  - `normalizeAsciiUpper`: `'João  Pedro — Atenção'` -> `'JOAO PEDRO — ATENCAO'`.
  - `formatCsvMoney(127050)` -> `'1270,50'`.

- [ ] **Step 2: Run test to verify it fails**
  Run: `npx vitest run src/engine/__tests__/br.test.ts` -> Expected: FAIL.

- [ ] **Step 3: Implement `src/engine/types.ts` and `src/engine/br.ts`**
  Standard Receita Federal modulo-11 algorithms for CPF and CNPJ; integer cent rounding via `Math.round(Number(normalized) * 100)`; strict calendar date verification using UTC `Date`.

- [ ] **Step 4: Run tests to verify pass**
  Run: `npx vitest run src/engine/__tests__/br.test.ts` -> Expected: PASS.

- [ ] **Step 5: Commit**
  ```bash
  git add src/engine/types.ts src/engine/br.ts src/engine/__tests__/br.test.ts
  git commit -m "feat(engine): tipos do dominio e utilitarios BR"
  ```

---

### Task 3: Namespace-Agnostic XML Reader, NFSe Parser & Exclusion Filters (`xml.ts`, `nfse.ts`, `filters.ts`)

**Files:**
- Create: `src/engine/xml.ts`
- Create: `src/engine/nfse.ts`
- Create: `src/engine/filters.ts`
- Create: `src/engine/__fixtures__/nfseSamples.ts`
- Test: `src/engine/__tests__/nfse-filters.test.ts`

**Interfaces:**
- Consumes: `NfseDoc`, `SkipEntry` (`types.ts`), `digitsOnly`, `formatShortNfseNumber`, `parseXmlMoneyCents` (`br.ts`)
- Produces:
  - `src/engine/xml.ts`: `parseXmlDocument(xml: string): Document | null`, `getElementsByLocalName(root: Document | Element, localName: string): Element[]`, `getFirstDescendant(root: Document | Element, localNames: string[]): Element | null`, `getDirectChild(parent: Element, localNames: string[]): Element | null`, `getFirstText(root: Document | Element, localNames: string[]): string | undefined`
  - `src/engine/nfse.ts`: `parseNfseXml(xml: string, fileName: string): { docs: NfseDoc[]; cancelEventKeys: string[]; error?: string }`
  - `src/engine/filters.ts`: `filterNfseDocs(docs: NfseDoc[], cancelEventKeys: Set<string>): { valid: NfseDoc[]; skipped: SkipEntry[] }`

- [ ] **Step 1: Create synthetic fixtures (`src/engine/__fixtures__/nfseSamples.ts`) and failing tests (`nfse-filters.test.ts`)**
  Synthetic XML builders (all fictitious names and valid-DV synthetic CPFs/CNPJs):
  - ABRASF 2.02 (with default `xmlns="http://www.abrasf.org.br/nfse.xsd"` and UTF-8 BOM `\uFEFF`, `CompNfse/Nfse/InfNfse/DeclaracaoPrestacaoServico/.../Tomador`).
  - ABRASF 1.0 (prefixed `ns2:CompNfse`, `TomadorServico`, `IdentificacaoTomador`).
  - NFS-e Nacional (`NFSe/infNFSe` with `Id="NFS2928703..."`, `nNFSe`, `DPS/infDPS/toma/CPF`, `xNome`, `serv/cServ/xDescServ`, `valores/vServPrest/vServ`).
  - Multi-note XML (`ListaNfse` containing 2 `CompNfse`).
  - Tomador CNPJ note.
  - Missing tomador CPF note.
  - Canceled notes: ABRASF `<NfseCancelamento>` sibling inside `<CompNfse>`, `<Situacao>2</Situacao>`, `<StatusNfse>Cancelada</StatusNfse>`.
  - Nacional cancel event (`evento`/`pedRegEvento` with `<e101101>` and `<chNFSe>`) matching a Nacional NFSe in the same batch; verify the event itself produces 0 docs, 0 errors, and marks the matching note as `Nota X ignorada: Cancelada`.
  - Substituted note: Note 313 with `<NfseSubstituida>202600000000310</NfseSubstituida>` causes Note 310 in the same batch to be skipped with `Nota 310 ignorada: Substituída pela nota 313`; Note 313 stays valid. Also inline `<SubstituicaoNfse><NfseSubstituidora>313</NfseSubstituidora></SubstituicaoNfse>`.
  - Duplicate note (same `chaveAcesso` or same `prestadorCnpj + numeroCompleto`): keeps first, skips second with `Nota X ignorada: Duplicada`.
  - Malformed XML / non-NFSe XML (`<root><foo/></root>`): returns `error` `"Arquivo X: XML inválido"`.
  - Filter priority check: a note that is BOTH canceled and CNPJ reports reason `"Cancelada"`.

- [ ] **Step 2: Run test to verify it fails**
  Run: `npx vitest run src/engine/__tests__/nfse-filters.test.ts` -> Expected: FAIL.

- [ ] **Step 3: Implement `xml.ts`, `nfse.ts`, and `filters.ts`**
  - `xml.ts`: strip leading `\uFEFF`, use `new DOMParser().parseFromString(clean, 'application/xml')`, check `getElementsByLocalName(doc, 'parsererror').length > 0`, walk elements matching `el.localName === name` (case-sensitive first, or exact match list for `Cpf`/`CPF`).
  - `nfse.ts`: detect Nacional cancel event first (`pedRegEvento` / `evento` containing `e101101` or `tpEvento === '101101'`). Then find note containers: `CompNfse`, or standalone `Nfse` (not inside `CompNfse`), or `NFSe` (Nacional). Extract `numero` strictly from direct child `Numero` of `InfNfse` (so `<Endereco><Numero>` is never picked!) or `nNFSe`.
  - `filters.ts`: build `substitutedByMap` from `doc.substituiNumero` (indexed by both `numeroCompleto` and `formatShortNfseNumber`) and `seenKeys` set; evaluate rules in exact spec priority order.

- [ ] **Step 4: Run tests to verify pass**
  Run: `npx vitest run src/engine/__tests__/nfse-filters.test.ts` -> Expected: PASS.

- [ ] **Step 5: Commit**
  ```bash
  git add src/engine/xml.ts src/engine/nfse.ts src/engine/filters.ts src/engine/__fixtures__/nfseSamples.ts src/engine/__tests__/nfse-filters.test.ts
  git commit -m "feat(engine): parser XML ABRASF/Nacional e filtros de exclusao"
  ```

---

### Task 4: Intelligent `<Discriminacao>` Parser (`discriminacao.ts`)

**Files:**
- Create: `src/engine/discriminacao.ts`
- Test: `src/engine/__tests__/discriminacao.test.ts`

**Interfaces:**
- Consumes: `DiscriminacaoResult`, `ExtractedDependent`, `Flag` (`types.ts`), `isValidCpf`, `formatCpf`, `parseBrDate`, `parseBrMoneyCents`, `normalizeAsciiUpper` (`br.ts`)
- Produces:
  - `src/engine/discriminacao.ts`: `parseDiscriminacao(raw: string, tomadorNome: string): DiscriminacaoResult`

- [ ] **Step 1: Write failing tests in `src/engine/__tests__/discriminacao.test.ts`**
  Include synthetic cases reproducing every real & spec pattern:
  1. **Titular puro with priced items** (`VACINAS \s\n\s\nMENINGITE B R $ 770,00\s\n\s\nACWY R$ 500,00`, tomador `CARLOS ALBERTO LIMA`) -> `dependentes: []`, `titularValorCents: 127000`.
  2. **Single dependent with DN + CPF** (`VACINA ABRYSVO PARA  A  JOVEM CLARA NUNES ROCHA DN 18/05/1999 CPF 529.982.247-25`) -> 1 dependent `CLARA NUNES ROCHA`, DN `18/05/1999`, CPF `529.982.247-25`, `valorCents: undefined`, `flags: []`.
  3. **Doctor with CRM excluded** (`CONSULTA COM GASTROPEDIATRA HELENA COSTA DIAS CRM 13671 E RQN 7523 / 7718\s\n\s\nPARA O MENOR, PEDRO ALVES LIMA DN 26/12/2019 CPF 111.444.777-35`) -> 1 dependent `PEDRO ALVES LIMA` (NOT `HELENA COSTA DIAS`), no spurious money from CRM/RQN.
  4. **Two dependents with individual prices** (`VACINA PARA A MENOR ANA LIMA GOTO DN.05/05/2025\s\nACWY R$ 500,00\s\nPARA A MENOR BIA LIMA GOTO DN.11/03/2016 CPF.529.982.247-25\s\nACWY  500,00`) -> ANA (`valorCents: 50000`, `cpf: undefined`, `nascimento: '05/05/2025'`), BIA (`valorCents: 50000`, `cpf: '529.982.247-25'`, `nascimento: '11/03/2016'`).
  5. **Two dependents under plural header without prices** (`VACINAS PARA AS MENORES\s\nMARIA CLARA SILVA DN 10/04/2023 CPF 529.982.247-25\s\nPNEUMO 20V\s\nMARIA JULIA SILVA DN.21/08/2025 CPF. 111 444 777 35\s\nPNEUMO 20V`) -> 2 dependents, space-separated CPF formatted as `111.444.777-35`, neither gets money from `20V`.
  6. **Second dependent without repeated `PARA`** (note 72 shape: `VACINA PARA A MENOR, SOFIA SOUZA DN 30/03/2016 CPF 529.982.247-25\s\nMENINGO B R$ 770,00\s\n\s\nLARA SOUZA DN.07/11/2024\s\nTRIPLICE VIRAL R$ 160,00`) -> SOFIA 77000, LARA 16000.
  7. **`PARA A SENHORA ...`** -> detects dependent.
  8. **`PARA O TOMADOR`** (`REFERENTE A 2 (duas doses) DA VACINA HERPES ZOSTER PARA O TOMADOR`) -> `dependentes: []`.
  9. **Tomador + 3 dependents with typo `PARA O MENO` and summed items** (`VACINA PARA O TOMADOR JOAO SILVA INFLUENZA R$ 140,00\s\nVACINA PARA LUANA MELO DN.28/03/1993 CPF 529 982 247 25\s\nINFLUENZA R$ 140,00\s\nVACINA PARA O MENO LUCAS SILVA DN. 08/01/2026\s\nHEXA R$ 490,00\s\nPNEUMO 20V R$ 570,00\s\nROTA VIRUS R$ 330,00\s\nVACINA PARA A MENOR - ALICE SILVA DN. 03/05/2021\s\nINFLUENZA R$ 140,00`, tomador `JOÃO SILVA` with accent) -> `titularValorCents: 14000`, 3 dependents: LUANA (14000), LUCAS (139000), ALICE (14000).
  10. **Name-only patterns** (`Paciente: Maria Silva`, `Atendimento para João Pedro`, `Dependente: Ana`, `Consulta - Lucas`) -> detected with `flags: ['so_nome']`, `cpf: undefined`, `nascimento: undefined`.
  11. **Invalid CPF in description** (`Paciente: Pedro Rocha CPF 123.456.789-00 DN 01/02/2020`) -> `cpf: undefined`, `flags` includes `'cpf_invalido'`, `invalidCpfs` includes `'123.456.789-00'`.
  12. **2-digit year DN** (`Paciente: Enzo Lima DN 15/03/21`) -> `nascimento: '15/03/2021'`.
  13. **Dedupe repeated dependent** (two blocks for `LUCAS SILVA`, first with DN + 200,00, second with CPF + 300,00) -> merged into 1 dependent with DN, CPF, and `valorCents: 50000`.

- [ ] **Step 2: Run test to verify it fails**
  Run: `npx vitest run src/engine/__tests__/discriminacao.test.ts` -> Expected: FAIL.

- [ ] **Step 3: Implement `src/engine/discriminacao.ts`**
  Algorithm:
  1. Normalize text: replace `\\s\\n`, `\\n`, `\r\n`, `|`, `;` with `\n`; collapse horizontal whitespace per line; keep original casing for name extraction while running marker detection on an accent-stripped uppercase parallel string of identical character length (or index-mapped).
  2. Identify segment starts using ordered patterns:
     - `PARA O TOMADOR` / `PARA A TOMADORA` (titular block; optionally consumes tomador's own name right after).
     - `PARA\s+(?:O|A|OS|AS)?\s*(?:MENORES|MENOR|MENO|MENINO|MENINA|JOVEM|SENHORA|SENHOR|SRA\.?|SR\.?|PACIENTE|DEPENDENTE|FILHO|FILHA|BEBE|CRIANCA)?\s*[,:\-]*\s*` (note: if plural header like `PARA AS MENORES` is followed by newline before the first name, do not create an empty dependent; let the following `Name + DN/CPF` lines create blocks).
     - `(?:PACIENTE|DEPENDENTE|BENEFICIARIO)\s*[:\-]\s*`, `ATENDIMENTO\s+(?:PARA|DE|A)\s+`, `CONSULTA\s*-\s*`.
     - Line-start implicit patient: line beginning with ≥2 alphabetic words (none in non-name stop-list, not preceded by doctor markers) followed on the same line by `DN`/`D/N`/`NASC`/`CPF`.
  3. Reject any candidate whose name is preceded by `DR`/`DRA`/`COM`/`MEDICO`/`MEDICA`/`PEDIATRA`/`*PEDIATRA` or followed within 40 chars by `CRM`/`RQE`/`RQN`/`CRO`/`CRP`.
  4. Slice text between consecutive segment starts into blocks (preamble before first segment -> titular).
  5. Inside each block, extract:
     - **Name**: alphabetic tokens stopping at `DN`/`D/N`/`NASC`/`CPF`/`CRM`/`R$`, digit, newline, or stop-list token; trim trailing connectors (`DE`, `DA`, `DO`, `DOS`, `DAS`, `E`, `A`, `O`). If normalized name equals normalized `tomadorNome`, treat block as titular.
     - **CPF**: labeled `CPF[.:\s]*` + 11 digits with `.`/`-`/spaces, or unlabeled `\d{3}\.\d{3}\.\d{3}-\d{2}`. Validate with `isValidCpf`; invalid -> `cpf_invalido` + `invalidCpfs`. Mask matched CPF span before value extraction.
     - **DN**: `(?:DN|D\/N|D\.N\.|NASC\w*|NASCIDO\(A\)?\s+EM)[.:\s]*` + date token (`\d{2}[/.\-]\d{2}[/.\-]\d{2,4}`). Mask matched date span before value extraction.
     - **Values**: `R\s?\$\s*(\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})` OR standalone `(?<![\d/.-])(\d{1,3}(?:\.\d{3})*,\d{2})(?![\d/.-])` on the remaining text (after masking CPF, DN, and `CRM/RQE/RQN \d+`). Sum all matched values in the block.
  6. Merge blocks with identical normalized dependent name; set `so_nome` when `!cpf && !nascimento`.

- [ ] **Step 4: Run tests to verify pass**
  Run: `npx vitest run src/engine/__tests__/discriminacao.test.ts` -> Expected: PASS.

- [ ] **Step 5: Commit**
  ```bash
  git add src/engine/discriminacao.ts src/engine/__tests__/discriminacao.test.ts
  git commit -m "feat(engine): parser deterministico de discriminacao e dependentes"
  ```

---

### Task 5: Financial Allocation, Batch/Zip Processor & Optional Real-Zip Integration Test (`allocate.ts`, `batch.ts`)

**Files:**
- Create: `src/engine/allocate.ts`
- Create: `src/engine/batch.ts`
- Test: `src/engine/__tests__/allocate.test.ts`
- Test: `src/engine/__tests__/batch.test.ts`
- Test: `src/engine/__tests__/real-zip.integration.test.ts`

**Interfaces:**
- Consumes: `NfseDoc`, `DiscriminacaoResult`, `DmedRow`, `BatchResult`, `BatchError` (`types.ts`), `formatCpf` (`br.ts`), `parseNfseXml` (`nfse.ts`), `filterNfseDocs` (`filters.ts`), `parseDiscriminacao` (`discriminacao.ts`)
- Produces:
  - `src/engine/allocate.ts`: `allocateNfse(doc: NfseDoc, parsed: DiscriminacaoResult): DmedRow[]`
  - `src/engine/batch.ts`:
    - `BatchFileInput = { name: string; content: string }`
    - `processBatchInputs(inputs: BatchFileInput[]): BatchResult`
    - `expandUploadedFiles(files: File[]): Promise<{ inputs: BatchFileInput[]; errors: BatchError[] }>`
    - `processBatchFiles(files: File[]): Promise<BatchResult>`

- [ ] **Step 1: Write failing tests in `allocate.test.ts` and `batch.test.ts`**
  - `allocate.test.ts`:
    - Scenario A: no dependents -> 1 titular row with `valorTitularCents = T`, dependent fields `undefined`, no flags (even if `titularValorCents` in preamble differs).
    - Scenario B exact: 2 dependents summing `100000 === T` -> 2 dependent rows (repeat `cpfTitular`/`nomeTitular`, `valorTitularCents: undefined`, `valorDependenteCents`), NO titular row.
    - Scenario B difference: 3 dependents summing `167000 < T=181000` -> 3 dependent rows + 1 titular row with `valorTitularCents: 14000` and `flags: ['rateio_diferenca']`.
    - Scenario C1: 1 dependent without value -> 1 dependent row with `valorDependenteCents: T` and `flags` includes `'valor_total_atribuido'` (plus `'so_nome'` if applicable).
    - Scenario C2: 2 dependents without values -> 1 titular row with `valorTitularCents: T` + 2 dependent rows with `valorDependenteCents: undefined`, all flagged `'multiplos_sem_valor'`.
    - Mixed: 1 dependent with `40000`, 1 without, `T = 100000` -> dep1 `40000`, dep2 `undefined`, titular `60000`, all flagged `'valores_parciais'`.
    - Overflow (`S > T`): 2 dependents `60000` + `60000` vs `T = 100000` -> discards individual values, applies C2 (titular `100000` + 2 blank deps), all flagged `'soma_excede_total'` and `'multiplos_sem_valor'`; 1 dependent `120000` vs `T = 100000` -> applies C1 (`100000`) with `'soma_excede_total'` + `'valor_total_atribuido'`.
    - Absent fields are strictly `undefined`, never empty string or `"N/A"`.
  - `batch.test.ts`:
    - Processes mixed XML inputs + ZIP created in-memory with `JSZip` containing `.xml`, `.pdf` (ignored silently), and `__MACOSX/foo.xml` (ignored silently).
    - Verifies `stats`: `arquivosLidos`, `notasValidas`, `notasIgnoradas`, `linhasComRevisao`, `valorTotalCents`.
    - Verifies cross-file substitution and cross-file Nacional cancel event.

- [ ] **Step 2: Write optional real-zip integration test (`real-zip.integration.test.ts`)**
  Uses `describe.skipIf(!existsSync(zipPath))` reading `planilhadmedparateste.zip` from repo root via `fs.readFileSync` + `JSZip`. Asserts ONLY non-PII counts, short note numbers, cent values, and flag presence matching Spec Section 6:
  - `stats`: `notasValidas === 9`, `notasIgnoradas === 0`, `valorTotalCents === 1138000`.
  - Note `8`: 1 row, `valorTitularCents: 127000`, no dependent.
  - Note `9`: 1 row, dependent present with CPF & DN, `valorDependenteCents: 190000`, flag `valor_total_atribuido`.
  - Note `11`: 1 row (doctor excluded!), dependent present with CPF & DN, `valorDependenteCents: 48000`, flag `valor_total_atribuido`.
  - Note `48`: 2 dependent rows (`50000`, `50000`), first without CPF, second with CPF.
  - Note `50`: 3 rows (titular `114000` + 2 dependents without value), all flagged `multiplos_sem_valor`.
  - Note `72`: 2 dependent rows (`77000` with CPF, `16000` without CPF).
  - Note `228`: 1 dependent row (`95000` with CPF & DN, flag `valor_total_atribuido`).
  - Note `238`: 1 titular row (`190000`, no dependent).
  - Note `313`: 4 rows (3 dependents: `14000`, `139000`, `14000` + 1 titular `14000` with `rateio_diferenca`).

- [ ] **Step 3: Run tests to verify failure**
  Run: `npx vitest run src/engine/__tests__/allocate.test.ts src/engine/__tests__/batch.test.ts src/engine/__tests__/real-zip.integration.test.ts` -> Expected: FAIL.

- [ ] **Step 4: Implement `src/engine/allocate.ts` and `src/engine/batch.ts`**
  Format `cpfTitular` with `formatCpf(doc.tomador.doc)` when valid; generate stable unique row `id` (`${doc.fileName}:${doc.numeroCompleto}:${idx}`).
  In `expandUploadedFiles`: for `.zip`, load with `JSZip.loadAsync(buf)`, iterate entries where `!entry.dir && !entry.name.startsWith('__MACOSX/') && !entry.name.includes('/__MACOSX/') && entry.name.toLowerCase().endsWith('.xml')`; catch corrupt zip into `errors`.

- [ ] **Step 5: Run full engine test suite (including real-zip integration)**
  Run: `npx vitest run src/engine` -> Expected: ALL PASS (including all 9 real sample notes!).

- [ ] **Step 6: Commit**
  ```bash
  git add src/engine/allocate.ts src/engine/batch.ts src/engine/__tests__/allocate.test.ts src/engine/__tests__/batch.test.ts src/engine/__tests__/real-zip.integration.test.ts
  git commit -m "feat(engine): rateio financeiro, processamento em lote/zip e testes"
  ```

---

### Task 6: Export Module & Template Header Detection (`src/export/*`)

**Files:**
- Create: `src/export/defaultTemplate.ts`
- Create: `src/export/headers.ts`
- Create: `src/export/template.ts`
- Create: `src/export/csv.ts`
- Create: `src/export/audit.ts`
- Create: `src/export/download.ts`
- Test: `src/export/__tests__/export.test.ts`

**Interfaces:**
- Consumes: `DmedRow`, `DmedField`, `ColumnMapping`, `TemplateConfig`, `BatchResult` (`src/engine/types.ts`), `formatCsvMoney`, `normalizeAsciiUpper` (`src/engine/br.ts`)
- Produces:
  - `src/export/defaultTemplate.ts`: `DMED_FIELD_LABELS: Record<DmedField, string>`, `DEFAULT_TEMPLATE_CONFIG: TemplateConfig`
  - `src/export/headers.ts`:
    - `DetectedColumn = { letter: string; label: string }`
    - `DetectedTemplate = { sheetNames: string[]; sheetName: string; headerRow: number; dataStartRow: number; columns: DetectedColumn[]; suggestedMappings: ColumnMapping[] }`
    - `detectTemplateHeaders(buffer: ArrayBuffer, fileType: 'xlsx' | 'csv', preferredSheet?: string, preferredHeaderRow?: number): DetectedTemplate`
  - `src/export/template.ts`: `exportDmedXlsx(rows: DmedRow[], config: TemplateConfig, templateBuffer?: ArrayBuffer): Promise<Uint8Array>`
  - `src/export/csv.ts`: `exportDmedCsv(rows: DmedRow[], config: TemplateConfig): string`
  - `src/export/audit.ts`: `exportAuditXlsx(result: BatchResult): Uint8Array`
  - `src/export/download.ts`: `buildExportFilename(companyName: string | undefined, ext: 'xlsx' | 'csv', date?: Date): string`, `triggerBrowserDownload(data: Uint8Array | string, filename: string, mimeType: string): void`

- [ ] **Step 1: Write failing tests in `src/export/__tests__/export.test.ts`**
  1. **Header detection & dual-VALOR auto-mapping**: build an in-memory `.xlsx` with ExcelJS having title rows 1–2, blank row 3, headers on row 4 (`NFS`, `      CPF TITULAR`, `NOME TITULAR`, `VALOR`, `DT NASC.DEP.`, `    CPF/DEP.`, `NOME DEPENDENTE`, `VALOR`), plus a hidden second sheet and 50 pre-styled empty rows (simulating Nape's 4,713 empty rows!). Assert `detectTemplateHeaders` finds `headerRow: 4`, `dataStartRow: 5`, all 8 columns, and maps `D -> valor_titular`, `H -> valor_dependente`.
  2. **ExcelJS fill preserving template**: call `exportDmedXlsx(sampleRows, config, templateBuffer)` with 1 titular row (`valorTitularCents: 127000`) and 1 dependent row (`valorDependenteCents: 50000`, `cpfDependente: undefined`, `nascDependente: '05/05/2025'`). Re-read output with ExcelJS:
     - Row 1 title intact, row 4 headers intact, hidden sheet still hidden, column widths preserved.
     - Data written at rows **5 and 6** (NOT appended after row 50!).
     - Row 5: `D5 === 1270`, `H5` empty (`null`/`undefined`), dependent cols empty.
     - Row 6: `B6`/`C6` repeat titular, `D6` empty, `E6 === '05/05/2025'`, `F6` empty (absent CPF), `H6 === 500`.
  3. **ExcelJS default workbook (no templateBuffer)**: generates valid `.xlsx` with Nape headers at row 4 and data starting row 5.
  4. **CSV export**: starts with `\uFEFF`, uses `;` separator, formats `127000` as `1270,00`, blank fields empty (no `"N/A"`).
  5. **Audit workbook**: re-read with SheetJS; verify sheets `Ignoradas`, `Revisão`, `Erros` with expected row contents.
  6. **Filename helper**: `buildExportFilename('NAPE Pediatria Ltda', 'xlsx', new Date(2026, 11, 2))` -> `'Dmed_nape-pediatria-ltda_2026-12-02.xlsx'`.

- [ ] **Step 2: Run test to verify failure**
  Run: `npx vitest run src/export/__tests__/export.test.ts` -> Expected: FAIL.

- [ ] **Step 3: Implement `src/export/*`**
  - `headers.ts`: use SheetJS `XLSX.read(buffer, { type: 'array' })`; scan rows 1..20 of active sheet for first row with `>= 3` matches against keywords (`NFS`, `NOTA`, `CPF`, `NOME`, `VALOR`, `NASC`, `DEP`); convert column index to A1 letters; map fields by label similarity and split multiple `VALOR` columns by index (1st `valor_titular`, 2nd `valor_dependente`).
  - `template.ts`: use `new ExcelJS.Workbook()`. If `templateBuffer` provided, `await wb.xlsx.load(templateBuffer)` and pick `config.sheetName ? wb.getWorksheet(config.sheetName) : wb.worksheets[0]`. Write each row `i` using `const row = ws.getRow(config.dataStartRow + i)` (NEVER `addRow`), set only mapped columns where value is defined (for money: `cents / 100`, apply `cell.numFmt = '#,##0.00'` only if `!cell.numFmt`; for CPF/date/nota: string), clear mapped cells that are `undefined` only if overwriting. Return `new Uint8Array(await wb.xlsx.writeBuffer())`.
  - `csv.ts`: build matrix from mappings sorted by column letter, join with `;`, quote fields containing `;`, `"`, or `\n`, prepend `\uFEFF`.
  - `audit.ts`: `XLSX.utils.book_new()` + 3 `aoa_to_sheet` tabs (`Ignoradas`, `Revisão`, `Erros`) -> `XLSX.write(wb, { type: 'array', bookType: 'xlsx' })`.

- [ ] **Step 4: Run tests to verify pass**
  Run: `npx vitest run src/export/__tests__/export.test.ts` -> Expected: PASS.

- [ ] **Step 5: Commit**
  ```bash
  git add src/export
  git commit -m "feat(export): exportacao ExcelJS preservando modelo, CSV e auditoria"
  ```

---

### Task 7: UI Shell, Dashboard & Upload + Auditable Inline Grid (`/`)

**Files:**
- Create: `src/components/ui/{button.tsx,card.tsx,input.tsx,badge.tsx,dialog.tsx,popover.tsx,label.tsx,alert.tsx}`
- Create: `src/components/Layout.tsx`
- Create: `src/features/upload/UploadPanel.tsx`
- Create: `src/features/upload/SummaryCards.tsx`
- Create: `src/features/grid/AuditGrid.tsx`
- Create: `src/features/upload/ProcessPage.tsx`
- Modify: `src/App.tsx`
- Test: `src/features/__tests__/ProcessPage.test.tsx`

**Interfaces:**
- Consumes: `processBatchFiles` (`src/engine/batch.ts`), `formatBrl`, `parseBrMoneyCents` (`src/engine/br.ts`), `exportDmedXlsx`, `exportDmedCsv`, `exportAuditXlsx`, `detectTemplateHeaders`, `DEFAULT_TEMPLATE_CONFIG`, `triggerBrowserDownload`, `buildExportFilename` (`src/export/*`)
- Produces:
  - `Layout`: wraps router `<Outlet />` with top nav (`/`, `/empresas`, `/modelos`), responsive mobile nav, Supabase status badge.
  - `ProcessPage`: accepts optional props `companies`, `templates`, `loadTemplateBuffer`, `onBatchProcessed` (defaulting to standalone mode with `DEFAULT_TEMPLATE_CONFIG` + optional local `.xlsx` template file picker).

- [ ] **Step 1: Write failing UI test in `src/features/__tests__/ProcessPage.test.tsx`**
  Mock `triggerBrowserDownload` (spy) and render `<ProcessPage />` with synthetic XML `File` objects (1 titular puro, 1 name-only dependent, 1 CNPJ ignored):
  - Upload files via file input -> assert 5 summary cards render exact counts (`3` lidos, `2` válidas, `1` ignorada, `>= 1` revisão, formatted BRL total).
  - Assert flagged row has visual highlight (`data-flagged="true"`) and clicking its badge opens popover displaying the original `<Discriminacao>` text and flag label.
  - Assert inline edit on `Nome do Dependente` and `CPF do Dependente` updates the cell; clicking "Adicionar linha" adds a blank row; clicking delete removes a row.
  - Assert clicking "Exportar CSV" calls `triggerBrowserDownload` with CSV containing the **edited** value (not the stale unedited value).
  - Assert clicking "Reprocessar" (with `window.confirm` mocked `true`) restores original parsed rows from memory.
  - Assert "Notas ignoradas" panel shows `Nota ... ignorada: Tomador CNPJ`.

- [ ] **Step 2: Run test to verify failure**
  Run: `npx vitest run src/features/__tests__/ProcessPage.test.tsx` -> Expected: FAIL.

- [ ] **Step 3: Build shadcn/ui primitives, `Layout.tsx`, `UploadPanel.tsx`, `SummaryCards.tsx`, `AuditGrid.tsx`, and `ProcessPage.tsx`**
  - Clean accounting-focused visual hierarchy: neutral slate canvas, crisp white cards, tabular-nums on monetary/CPF columns, amber highlight (`bg-amber-50/70 border-l-4 border-l-amber-400`) on flagged rows.
  - `UploadPanel`: company selector, template selector (including option "Carregar modelo .xlsx local" which reads buffer with `detectTemplateHeaders` in memory), drag-and-drop zone accepting `.xml,.zip` multiple files.
  - `AuditGrid`: inline editable inputs for all 8 fields (money inputs accept BR decimal e.g. `500,00` and store integer cents or `undefined` when cleared), flag badge + Radix `Popover` showing human-readable flag explanations + raw `<Discriminacao>` + filename/full note number, Add Row, Remove Row, Reprocess button (asks confirmation if `isDirty`), collapsible "Notas ignoradas & Erros" drawer, Export XLSX / CSV / Auditoria buttons.

- [ ] **Step 4: Run tests to verify pass**
  Run: `npx vitest run src/features/__tests__/ProcessPage.test.tsx` -> Expected: PASS.

- [ ] **Step 5: Commit**
  ```bash
  git add src/components src/features/upload src/features/grid src/features/__tests__/ProcessPage.test.tsx src/App.tsx
  git commit -m "feat(ui): dashboard de upload, grade editavel auditavel e exportacao"
  ```

---

### Task 8: Supabase Auth, Companies CRUD (`/empresas`) & Templates De/Para Mapper (`/modelos`)

**Files:**
- Create: `src/features/auth/AuthGate.tsx`
- Create: `src/features/companies/companiesApi.ts`
- Create: `src/features/companies/CompaniesPage.tsx`
- Create: `src/features/templates/templatesApi.ts`
- Create: `src/features/templates/TemplatesPage.tsx`
- Modify: `src/App.tsx`
- Test: `src/features/__tests__/TemplatesAndCompanies.test.tsx`

**Interfaces:**
- Consumes: `supabase`, `isSupabaseConfigured` (`src/lib/supabase.ts`), `isValidCnpj`, `formatCnpj` (`src/engine/br.ts`), `detectTemplateHeaders`, `DMED_FIELD_LABELS`, `DEFAULT_TEMPLATE_CONFIG` (`src/export/*`), `ProcessPage` (`src/features/upload/ProcessPage.tsx`)
- Produces:
  - `AuthGate`: protects `/empresas` and `/modelos`; renders "Supabase não configurado" alert when `supabase === null`; renders email/password login & signup form when unauthenticated; provides current `user` to children.
  - `companiesApi`: `listCompanies()`, `upsertCompany(input)`, `deleteCompany(id)`, `recordProcessingBatch(meta)`.
  - `templatesApi`: `listTemplates()`, `uploadAndSaveTemplate(params)`, `downloadTemplateBuffer(storagePath)`, `deleteTemplate(id, storagePath)`.
  - `App.tsx`: `BrowserRouter` with `/` (`ProcessPage` wired to Supabase data when signed in), `/empresas` (`AuthGate` -> `CompaniesPage`), `/modelos` (`AuthGate` -> `TemplatesPage`).

- [ ] **Step 1: Write failing tests in `src/features/__tests__/TemplatesAndCompanies.test.tsx`**
  1. `AuthGate` when `isSupabaseConfigured()` is false renders `"Supabase não configurado"` and instructions for `.env` / `npx supabase start`.
  2. `CompanyForm` (exported from `CompaniesPage.tsx`) rejects invalid CNPJ (`11.111.111/1111-11`) with validation message and submits normalized 14-digit CNPJ on valid input (`11.222.333/0001-81`).
  3. `ColumnMapperForm` (exported from `TemplatesPage.tsx`) receives `DetectedTemplate` (with dual `VALOR` columns D & H), displays `D — VALOR` pre-selected for `Valor Titular` and `H — VALOR` for `Valor Dependente`, allows remapping any field, and submits updated `ColumnMapping[]`.

- [ ] **Step 2: Run test to verify failure**
  Run: `npx vitest run src/features/__tests__/TemplatesAndCompanies.test.tsx` -> Expected: FAIL.

- [ ] **Step 3: Implement `AuthGate`, `companiesApi`, `CompaniesPage`, `templatesApi`, `TemplatesPage`, and wire `App.tsx`**
  - `companiesApi` & `templatesApi`: guard with `if (!supabase) throw new Error('Supabase não configurado')`; upload files to `templates` bucket at `${user.id}/${crypto.randomUUID()}.${fileType}`; validate CNPJ via `isValidCnpj` before insert/update.
  - `TemplatesPage`: upload `.xlsx`/`.csv`, immediately run `detectTemplateHeaders` client-side to preview detected sheet, `headerRow`, `dataStartRow`, and pre-populated De/Para selects (`Letra — rótulo` for all 8 `DmedField`s), allow manual override of sheet/headerRow/dataStartRow/mappings, save template + mappings to Supabase.
  - `App.tsx`: when user is authenticated, load user's companies + visible templates (own + global) into `ProcessPage`, fetch template file from Storage on export, and optionally persist batch summary metadata to `processing_batches` (never patient rows).

- [ ] **Step 4: Run full verification suite**
  Run:
  - `npx vitest run` -> ALL tests PASS
  - `npm run typecheck` -> exit 0
  - `npm run build` -> exit 0 (verify `dist/sw.js` and `dist/manifest.webmanifest` present)

- [ ] **Step 5: Commit**
  ```bash
  git add src/features/auth src/features/companies src/features/templates src/features/__tests__/TemplatesAndCompanies.test.tsx src/App.tsx
  git commit -m "feat(supabase): autenticacao, CRUD de empresas e mapeamento de modelos"
  ```
