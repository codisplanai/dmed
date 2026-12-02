import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { Layout } from '@/components/Layout';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ProcessPage } from '@/features/upload/ProcessPage';
import { isSupabaseConfigured } from '@/lib/supabase';

function CatalogPlaceholderPage({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  const configured = isSupabaseConfigured();

  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        {!configured ? (
          <Alert variant="warning">
            <AlertTitle>Supabase não configurado</AlertTitle>
            <AlertDescription>
              Configure <code>VITE_SUPABASE_URL</code> e <code>VITE_SUPABASE_ANON_KEY</code> para habilitar os cadastros na nuvem. O processamento e a exportação em &ldquo;Processar XMLs&rdquo; continuam funcionando normalmente no navegador.
            </AlertDescription>
          </Alert>
        ) : (
          <Alert>
            <AlertTitle>Cadastro em implantação</AlertTitle>
            <AlertDescription>
              Esta tela de gerenciamento será conectada ao Supabase na próxima etapa.
            </AlertDescription>
          </Alert>
        )}
      </CardContent>
    </Card>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <Layout>
        <Routes>
          <Route path="/" element={<ProcessPage />} />
          <Route
            path="/empresas"
            element={
              <CatalogPlaceholderPage
                title="Empresas"
                description="Cadastro opcional de empresas prestadoras para seleção rápida nos lotes DMED."
              />
            }
          />
          <Route
            path="/modelos"
            element={
              <CatalogPlaceholderPage
                title="Modelos de Planilha"
                description="Biblioteca opcional de planilhas-modelo .xlsx/.csv com mapeamento de colunas."
              />
            }
          />
        </Routes>
      </Layout>
    </BrowserRouter>
  );
}

export default App;
