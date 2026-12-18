import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, Loader2 } from 'lucide-react';
import { supabase } from '../lib/supabase';

export default function AuthCallbackPage() {
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function completeAuth() {
      try {
        const params = new URLSearchParams(window.location.search);
        const errorDesc = params.get('error_description') || params.get('error');
        if (errorDesc) {
          throw new Error(errorDesc);
        }

        const code = params.get('code');
        if (code) {
          const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
          if (exchangeError) {
            throw exchangeError;
          }
        }

        const {
          data: { user },
          error: userError,
        } = await supabase.auth.getUser();

        if (userError || !user) {
          throw new Error(userError?.message || 'Could not complete sign-in. Please try again.');
        }

        const { data: profile } = await supabase
          .from('profiles')
          .select('username')
          .eq('id', user.id)
          .maybeSingle();

        const nextPath = sessionStorage.getItem('guesswhat_post_auth_redirect') || '/';
        sessionStorage.removeItem('guesswhat_post_auth_redirect');

        if (!active) return;

        if (!profile?.username) {
          navigate('/onboarding', { state: { from: nextPath }, replace: true });
        } else {
          navigate(nextPath, { replace: true });
        }
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Authentication callback failed.');
      }
    }

    void completeAuth();
    return () => {
      active = false;
    };
  }, [navigate]);

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm rounded-3xl border-2 border-border-warm bg-card-paper p-6 text-center shadow-[var(--shadow-card)]">
        {error ? (
          <div className="space-y-4">
            <AlertCircle className="mx-auto h-10 w-10 text-coral" />
            <h1 className="text-lg font-bold text-ink">Sign-in couldn&apos;t finish</h1>
            <p className="text-xs text-ink-muted">{error}</p>
            <Link
              to="/auth"
              className="inline-flex items-center justify-center rounded-xl bg-coral px-5 py-2.5 text-sm font-bold text-white shadow-[var(--shadow-button-coral)]"
            >
              Back to Sign In
            </Link>
          </div>
        ) : (
          <div className="space-y-3 py-4">
            <Loader2 className="mx-auto h-8 w-8 animate-spin text-coral" />
            <h1 className="text-lg font-bold text-ink">Finishing sign-in...</h1>
            <p className="text-xs text-ink-muted">Setting up your WhoGuesser session.</p>
          </div>
        )}
      </div>
    </div>
  );
}
