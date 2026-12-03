/**
 * Pontos de carregamento sob demanda.
 *
 * As páginas e as bibliotecas pesadas (exceljs, xlsx, jszip) ficam fora do JS
 * inicial: só são baixadas quando a tela ou a ação precisam delas. Cada função
 * devolve sempre a mesma Promise, então chamar de novo não refaz o download.
 */

function once<T>(load: () => Promise<T>): () => Promise<T> {
  let promise: Promise<T> | undefined;
  return () => {
    if (!promise) {
      promise = load().catch((err: unknown) => {
        // Uma falha de rede não pode travar a próxima tentativa
        promise = undefined;
        throw err;
      });
    }
    return promise;
  };
}

// Páginas (rotas)
export const loadProcessPage = once(() => import('@/features/upload/ProcessPage'));
export const loadCompaniesPage = once(() => import('@/features/companies/CompaniesPage'));
export const loadTemplatesPage = once(() => import('@/features/templates/TemplatesPage'));
export const loadDmedTxtPage = once(() => import('@/features/dmedTxt/DmedTxtPage'));

// Ações que dependem das bibliotecas de planilha
export const loadTemplateHeaders = once(() => import('@/export/headers'));
export const loadAuditExport = once(() => import('@/export/audit'));
export const loadXlsxTemplateExport = once(() => import('@/export/template'));
export const loadSheetReader = once(() => import('@/dmed/sheetReader'));

const ROUTE_LOADERS: Record<string, () => Promise<unknown>> = {
  '/': loadProcessPage,
  '/empresas': loadCompaniesPage,
  '/modelos': loadTemplatesPage,
  '/gerar-dmed': loadDmedTxtPage,
};

/** Baixa o código de uma rota antes do clique (hover/foco/toque no menu). */
export function prefetchRoute(path: string): void {
  void ROUTE_LOADERS[path]?.().catch(() => undefined);
}

type IdleWindow = Window & {
  requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  cancelIdleCallback?: (id: number) => void;
};

/**
 * Agenda carregamentos para quando o navegador estiver ocioso, sem disputar
 * banda nem CPU com a primeira pintura. Devolve uma função de cancelamento.
 */
export function whenIdle(task: () => void, timeout = 2000): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const w = window as IdleWindow;
  if (w.requestIdleCallback && w.cancelIdleCallback) {
    const id = w.requestIdleCallback(task, { timeout });
    return () => w.cancelIdleCallback?.(id);
  }
  const id = window.setTimeout(task, 300);
  return () => window.clearTimeout(id);
}

/** Pré-carrega em segundo plano todas as rotas, para a navegação não esperar rede. */
export function prefetchAllRoutes(): void {
  for (const load of Object.values(ROUTE_LOADERS)) {
    void load().catch(() => undefined);
  }
}

export const loadJsZip = once(() => import('jszip'));

/**
 * Pré-carrega módulos quando o navegador estiver ocioso, em geral quando o
 * próximo passo provável do usuário vai precisar deles. Devolve o cancelamento.
 */
export function prefetchWhenIdle(...loaders: Array<() => Promise<unknown>>): () => void {
  return whenIdle(() => {
    for (const load of loaders) {
      void load().catch(() => undefined);
    }
  }, 4000);
}
