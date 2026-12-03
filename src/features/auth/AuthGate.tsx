import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import type { User } from '@supabase/supabase-js';
import { Loader2, LogOut, ShieldCheck } from 'lucide-react';
import { Logo } from '@/components/Logo';
import { LoadingState } from '@/components/StateViews';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { signInErrorMessage, signUpErrorMessage, SIGNUP_NEUTRAL_INFO } from '@/lib/errors';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';

/** New accounts need at least 8 characters; sign-in still accepts older, shorter passwords. */
export const MIN_SIGNUP_PASSWORD_LENGTH = 8;
/** Supabase Auth rejects passwords longer than 72 characters (bcrypt limit). */
const MAX_PASSWORD_LENGTH = 72;
const MAX_EMAIL_LENGTH = 254;

export type AuthGateProps = {
  children?: ReactNode | ((user: User) => ReactNode);
  title?: string;
  description?: string;
  showSessionBar?: boolean;
  externalAuth?: { user: User | null; loading?: boolean };
};

export function AuthGate({
  children,
  title,
  description,
  showSessionBar = true,
  externalAuth,
}: AuthGateProps) {
  const configured = isSupabaseConfigured();
  const [internalUser, setInternalUser] = useState<User | null>(null);
  const [internalLoading, setInternalLoading] = useState(configured && !externalAuth);
  const user = externalAuth ? externalAuth.user : internalUser;
  const loading = externalAuth ? Boolean(externalAuth.loading) : internalLoading;
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    if (externalAuth) return;
    if (!supabase) {
      setInternalLoading(false);
      return;
    }

    let active = true;
    void supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (!active) return;
      if (sessionError) {
        setError('Não foi possível verificar a sessão. Entre novamente.');
      }
      setInternalUser(data?.session?.user ?? null);
      setInternalLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      setInternalUser(session?.user ?? null);
      setInternalLoading(false);
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [externalAuth]);

  if (!configured || !supabase) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Cadastros na nuvem</CardTitle>
          <CardDescription>
            Empresas e modelos salvos exigem conexão opcional com Supabase.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Alert variant="warning">
            <AlertTitle>Supabase não configurado</AlertTitle>
            <AlertDescription>
              Para habilitar autenticação e cadastros, crie um arquivo <code>.env</code> com{' '}
              <code>VITE_SUPABASE_URL</code> e <code>VITE_SUPABASE_ANON_KEY</code> (ou execute{' '}
              <code>npx supabase start</code> para ambiente local). O processamento e a exportação em
              &ldquo;Processar XMLs&rdquo; funcionam 100% no navegador sem configuração.
            </AlertDescription>
          </Alert>
        </CardContent>
      </Card>
    );
  }

  if (loading) {
    return (
      <LoadingState label="Verificando sessão..." className="py-16" />
    );
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase) return;
    setError(null);
    setInfo(null);
    if (mode === 'signup' && password.length < MIN_SIGNUP_PASSWORD_LENGTH) {
      setError(`A senha deve ter pelo menos ${MIN_SIGNUP_PASSWORD_LENGTH} caracteres.`);
      return;
    }
    setSubmitting(true);
    try {
      const cleanEmail = email.trim();
      if (mode === 'signin') {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        if (signInError) {
          setError(signInErrorMessage(signInError));
        }
      } else {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
        });
        if (signUpError) {
          const message = signUpErrorMessage(signUpError);
          if (message) setError(message);
          else setInfo(SIGNUP_NEUTRAL_INFO);
        } else if (!data.session) {
          setInfo(SIGNUP_NEUTRAL_INFO);
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    if (!supabase) return;
    setError(null);
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) {
      // If revoking on the server fails (e.g. offline), still sign this device out (audit point 18)
      await supabase.auth.signOut({ scope: 'local' });
      setError('Você saiu deste dispositivo, mas não foi possível encerrar as outras sessões agora.');
    }
  };

  if (!user) {
    return (
      <div className="mx-auto flex max-w-md flex-col gap-6 pt-2 sm:pt-8">
        <div className="space-y-2 text-center">
          <Logo size="lg" />
          <p className="text-sm text-slate-500">Das NFS-e ao arquivo da Dmed, com conferência nota a nota.</p>
        </div>
        <Card className="shadow-sm">
          <CardHeader>
            <CardTitle>
              {mode === 'signin' ? (title ?? 'Entrar na conta') : 'Criar conta'}
            </CardTitle>
            <CardDescription>
              {description ??
                'Acesse sua conta para gerenciar empresas e modelos de planilha salvos.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div role="tablist" aria-label="Modo de acesso" className="flex rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'signin'}
                onClick={() => {
                  setMode('signin');
                  setError(null);
                  setInfo(null);
                }}
                className={`flex-1 cursor-pointer rounded-md px-3 py-1.5 text-sm font-medium transition-[color,background-color,box-shadow] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900/30 pointer-coarse:py-2.5 ${
                  mode === 'signin' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Entrar
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'signup'}
                onClick={() => {
                  setMode('signup');
                  setError(null);
                  setInfo(null);
                }}
                className={`flex-1 cursor-pointer rounded-md px-3 py-1.5 text-sm font-medium transition-[color,background-color,box-shadow] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900/30 pointer-coarse:py-2.5 ${
                  mode === 'signup' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Criar conta
              </button>
            </div>

            {error && (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            {info && (
              <Alert>
                <AlertDescription>{info}</AlertDescription>
              </Alert>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="auth-email">E-mail</Label>
                <Input
                  id="auth-email"
                  type="email"
                  required
                  maxLength={MAX_EMAIL_LENGTH}
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nome@empresa.com.br"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="auth-password">Senha</Label>
                <Input
                  id="auth-password"
                  type="password"
                  required
                  minLength={mode === 'signup' ? MIN_SIGNUP_PASSWORD_LENGTH : undefined}
                  maxLength={MAX_PASSWORD_LENGTH}
                  autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={
                    mode === 'signup' ? `Mínimo ${MIN_SIGNUP_PASSWORD_LENGTH} caracteres` : undefined
                  }
                />
              </div>

              <Button type="submit" className="w-full" disabled={submitting}>
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                {submitting
                  ? 'Aguarde...'
                  : mode === 'signin'
                    ? 'Entrar'
                    : 'Cadastrar'}
              </Button>
            </form>
          </CardContent>
        </Card>
        <p className="flex items-center justify-center gap-1.5 text-center text-xs text-slate-500">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
          XMLs e planilhas são processados só no seu navegador.
        </p>
      </div>
    );
  }

  const content = typeof children === 'function' ? children(user) : children;

  if (!showSessionBar) {
    return <>{content}</>;
  }

  return (
    <div className="space-y-4">
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm">
        <span className="text-slate-600">
          Conectado como <strong className="text-slate-900">{user.email ?? user.id}</strong>
        </span>
        <Button variant="outline" size="sm" onClick={handleSignOut}>
          <LogOut className="h-3.5 w-3.5" />
          Sair
        </Button>
      </div>
      {content}
    </div>
  );
}
