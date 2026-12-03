import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { Layout } from '@/components/Layout';
import { Card, CardContent } from '@/components/ui/card';
import type { CompanyOption, TemplateOption } from '@/engine/types';
import { AuthGate } from '@/features/auth/AuthGate';
import {
  listCompanies,
  recordProcessingBatch,
  updateCompanyDmedDeclarante,
} from '@/features/companies/companiesApi';
import { CompaniesPage } from '@/features/companies/CompaniesPage';
import { DmedTxtPage } from '@/features/dmedTxt/DmedTxtPage';
import { listTemplates, downloadTemplateBuffer } from '@/features/templates/templatesApi';
import { TemplatesPage } from '@/features/templates/TemplatesPage';
import { ProcessPage } from '@/features/upload/ProcessPage';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';

export function App() {
  const configured = isSupabaseConfigured();
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(configured);
  const [companies, setCompanies] = useState<CompanyOption[]>([]);
  const [templates, setTemplates] = useState<TemplateOption[]>([]);
  const catalogSeqRef = useRef(0);

  const refreshCatalog = useCallback(async () => {
    const seq = ++catalogSeqRef.current;
    if (!supabase) {
      setCompanies([]);
      setTemplates([]);
      return;
    }
    try {
      const [nextCompanies, nextTemplates] = await Promise.all([
        listCompanies(),
        listTemplates(),
      ]);
      if (seq !== catalogSeqRef.current) {
        return;
      }
      setCompanies(nextCompanies);
      setTemplates(nextTemplates);
    } catch {
      // Keep "/" offline-resilient if cloud catalog cannot be fetched
    }
  }, []);

  useEffect(() => {
    if (!supabase) {
      setAuthLoading(false);
      return;
    }

    let active = true;
    let authEventSeen = false;
    let activeUserId: string | null | undefined = undefined;

    void supabase.auth.getSession().then(({ data }) => {
      if (!active || authEventSeen) return;
      const nextUser = data.session?.user ?? null;
      activeUserId = nextUser?.id ?? null;
      setUser(nextUser);
      setAuthLoading(false);
      if (nextUser) {
        void refreshCatalog();
      }
    });

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      authEventSeen = true;
      const nextUser = session?.user ?? null;
      const nextUserId = nextUser?.id ?? null;
      setUser(nextUser);
      setAuthLoading(false);

      if (!nextUser) {
        catalogSeqRef.current += 1;
        activeUserId = null;
        setCompanies([]);
        setTemplates([]);
        return;
      }

      if (
        (event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED') &&
        activeUserId === nextUserId
      ) {
        return;
      }

      catalogSeqRef.current += 1;
      activeUserId = nextUserId;
      void refreshCatalog();
    });

    return () => {
      active = false;
      catalogSeqRef.current += 1;
      listener.subscription.unsubscribe();
    };
  }, [refreshCatalog]);

  const isCloudReady = configured && user !== null;
  const requiresAuth = configured && !user;

  const handleSignOut = async () => {
    if (!supabase) return;
    const { error } = await supabase.auth.signOut();
    if (error) {
      // If revoking on the server fails (e.g. offline), still sign this device out (audit point 18)
      await supabase.auth.signOut({ scope: 'local' });
    }
  };

  return (
    <BrowserRouter>
      <Layout
        hideNav={requiresAuth}
        userEmail={user?.email ?? user?.id ?? null}
        onSignOut={user ? () => void handleSignOut() : undefined}
      >
        {configured && authLoading ? (
          <Card className="mx-auto max-w-md">
            <CardContent className="py-8 text-center text-sm text-slate-500">
              Verificando sessão...
            </CardContent>
          </Card>
        ) : requiresAuth ? (
          <Routes>
            <Route
              path="*"
              element={
                <AuthGate
                  title="Entrar no DmedCheck"
                  description="Acesse sua conta para processar XMLs e gerenciar empresas e modelos salvos."
                  showSessionBar={false}
                  externalAuth={{ user, loading: authLoading }}
                />
              }
            />
          </Routes>
        ) : (
          <Routes>
            <Route
              path="/"
              element={
                <ProcessPage
                  companies={companies}
                  templates={templates}
                  loadTemplateBuffer={isCloudReady ? downloadTemplateBuffer : undefined}
                  onBatchProcessed={isCloudReady ? recordProcessingBatch : undefined}
                />
              }
            />
            <Route
              path="/gerar-dmed"
              element={
                <DmedTxtPage
                  companies={companies}
                  templates={templates}
                  onSaveDeclarante={
                    isCloudReady
                      ? async (companyId, declarante) => {
                          await updateCompanyDmedDeclarante(companyId, declarante);
                          await refreshCatalog();
                        }
                      : undefined
                  }
                />
              }
            />
            <Route
              path="/empresas"
              element={
                <AuthGate showSessionBar={false} externalAuth={{ user, loading: authLoading }}>
                  <CompaniesPage onCompaniesChanged={refreshCatalog} />
                </AuthGate>
              }
            />
            <Route
              path="/modelos"
              element={
                <AuthGate showSessionBar={false} externalAuth={{ user, loading: authLoading }}>
                  {(authedUser) => (
                    <TemplatesPage
                      userId={authedUser.id}
                      companies={companies}
                      onTemplatesChanged={refreshCatalog}
                    />
                  )}
                </AuthGate>
              }
            />
          </Routes>
        )}
      </Layout>
    </BrowserRouter>
  );
}

export default App;
