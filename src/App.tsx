import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { Layout } from '@/components/Layout';
import type { CompanyOption, TemplateOption } from '@/engine/types';
import { AuthGate } from '@/features/auth/AuthGate';
import { listCompanies, recordProcessingBatch } from '@/features/companies/companiesApi';
import { CompaniesPage } from '@/features/companies/CompaniesPage';
import { listTemplates, downloadTemplateBuffer } from '@/features/templates/templatesApi';
import { TemplatesPage } from '@/features/templates/TemplatesPage';
import { ProcessPage } from '@/features/upload/ProcessPage';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';

export function App() {
  const configured = isSupabaseConfigured();
  const [user, setUser] = useState<User | null>(null);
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
    if (!supabase) return;

    let active = true;
    let authEventSeen = false;
    let activeUserId: string | null | undefined = undefined;

    void supabase.auth.getSession().then(({ data }) => {
      if (!active || authEventSeen) return;
      const nextUser = data.session?.user ?? null;
      activeUserId = nextUser?.id ?? null;
      setUser(nextUser);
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

  return (
    <BrowserRouter>
      <Layout>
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
            path="/empresas"
            element={
              <AuthGate>
                <CompaniesPage onCompaniesChanged={refreshCatalog} />
              </AuthGate>
            }
          />
          <Route
            path="/modelos"
            element={
              <AuthGate>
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
      </Layout>
    </BrowserRouter>
  );
}

export default App;
