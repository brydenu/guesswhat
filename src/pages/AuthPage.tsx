import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  AtSign,
  CheckCircle2,
  KeyRound,
  Loader2,
  Mail,
  User as UserIcon,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { normalizeUsername, validateUsername } from '../lib/validation';

type AuthMode = 'signin' | 'signup';

export default function AuthPage() {
  const { user, profile, loading, signInWithPassword, signUpWithEmail, signInWithGoogle } =
    useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const fromPath = (location.state as { from?: string } | null)?.from || '/';

  const [mode, setMode] = useState<AuthMode>(() =>
    searchParams.get('mode') === 'signup' ? 'signup' : 'signin'
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmMessage, setConfirmMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && user) {
      if (!profile?.username) {
        navigate('/onboarding', { state: { from: fromPath }, replace: true });
      } else {
        navigate(fromPath, { replace: true });
      }
    }
  }, [loading, user, profile, navigate, fromPath]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setConfirmMessage(null);

    if (!email.trim() || !password) {
      setError('Please enter both your email and password.');
      return;
    }

    if (mode === 'signup') {
      if (password.length < 6) {
        setError('Password must be at least 6 characters.');
        return;
      }
      const usernameError = validateUsername(username);
      if (usernameError) {
        setError(usernameError);
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === 'signin') {
        const res = await signInWithPassword(email, password);
        if (res.error) {
          setError(res.error);
        }
      } else {
        const res = await signUpWithEmail({
          email,
          password,
          username: normalizeUsername(username),
          displayName,
        });
        if (res.error) {
          setError(res.error);
        } else if (res.needsEmailConfirm) {
          setConfirmMessage(
            `Account created! Check ${email.trim()} for a confirmation link, then sign in.`
          );
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setGoogleLoading(true);
    const res = await signInWithGoogle(fromPath);
    if (res.error) {
      setError(res.error);
      setGoogleLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <Link to="/" className="inline-flex items-center gap-3">
            <div className="grid h-10 w-10 grid-cols-2 overflow-hidden rounded-sm border border-border-warm">
              <span className="bg-cobalt" />
              <span className="bg-coral" />
            </div>
            <h1 className="text-2xl font-bold uppercase tracking-tight">
              <span className="text-cobalt">Who</span>
              <span className="text-coral">Guesser</span>
            </h1>
          </Link>
        </div>

        <div className="wg-surface p-6 sm:p-8">
          {/* Mode Tabs */}
          <div className="grid grid-cols-2 gap-2 rounded-2xl border border-border-warm bg-tabletop p-1.5">
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setError(null);
                setConfirmMessage(null);
              }}
              className={`rounded-xl py-2 text-sm font-bold transition ${
                mode === 'signin'
                  ? 'bg-card-paper text-ink shadow-sm'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setError(null);
                setConfirmMessage(null);
              }}
              className={`rounded-xl py-2 text-sm font-bold transition ${
                mode === 'signup'
                  ? 'bg-card-paper text-ink shadow-sm'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              Create Account
            </button>
          </div>

          {error && (
            <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-coral/30 bg-coral-soft px-3.5 py-3 text-xs font-semibold text-coral-dark">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {confirmMessage && (
            <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-sage/30 bg-sage-soft px-3.5 py-3 text-xs font-semibold text-sage">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{confirmMessage}</span>
            </div>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
            {mode === 'signup' && (
              <>
                <div>
                  <label htmlFor="auth-username" className="block text-xs font-bold text-ink">
                    Unique @username
                  </label>
                  <div className="relative mt-1.5">
                    <AtSign className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                    <input
                      id="auth-username"
                      type="text"
                      autoComplete="username"
                      required
                      value={username}
                      onChange={(e) => setUsername(normalizeUsername(e.target.value))}
                      placeholder="player_one"
                      maxLength={20}
                      className="w-full rounded-xl border-2 border-border-warm bg-tabletop py-2.5 pl-10 pr-3.5 text-sm font-medium text-ink outline-none transition focus:border-cobalt focus:bg-card-paper"
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-ink-muted">
                    3–20 characters: lowercase letters, numbers, underscores.
                  </p>
                </div>

                <div>
                  <label htmlFor="auth-display-name" className="block text-xs font-bold text-ink">
                    Display Name <span className="font-normal text-ink-muted">(optional)</span>
                  </label>
                  <div className="relative mt-1.5">
                    <UserIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                    <input
                      id="auth-display-name"
                      type="text"
                      autoComplete="name"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Alex"
                      maxLength={40}
                      className="w-full rounded-xl border-2 border-border-warm bg-tabletop py-2.5 pl-10 pr-3.5 text-sm font-medium text-ink outline-none transition focus:border-cobalt focus:bg-card-paper"
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-xs font-bold text-ink">
                Email
              </label>
              <div className="relative mt-1.5">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-xl border-2 border-border-warm bg-tabletop py-2.5 pl-10 pr-3.5 text-sm font-medium text-ink outline-none transition focus:border-cobalt focus:bg-card-paper"
                />
              </div>
            </div>

            <div>
              <label htmlFor="auth-password" className="block text-xs font-bold text-ink">
                Password
              </label>
              <div className="relative mt-1.5">
                <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                <input
                  id="auth-password"
                  type="password"
                  autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border-2 border-border-warm bg-tabletop py-2.5 pl-10 pr-3.5 text-sm font-medium text-ink outline-none transition focus:border-cobalt focus:bg-card-paper"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-coral px-4 py-3 text-sm font-bold text-white shadow-[var(--shadow-button-coral)] transition hover:bg-coral-dark active:translate-y-0.5 disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {mode === 'signin' ? 'Sign In' : 'Create Account'}
            </button>
          </form>

          <div className="my-5 flex items-center gap-3">
            <div className="h-px flex-1 bg-border-warm" />
            <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
              or
            </span>
            <div className="h-px flex-1 bg-border-warm" />
          </div>

          <button
            type="button"
            onClick={() => void handleGoogleSignIn()}
            disabled={googleLoading}
            className="flex w-full items-center justify-center gap-2.5 rounded-xl border-2 border-border-warm bg-card-paper px-4 py-2.5 text-sm font-bold text-ink transition hover:bg-tabletop disabled:opacity-60"
          >
            {googleLoading ? (
              <Loader2 className="h-4 w-4 animate-spin text-ink-muted" />
            ) : (
              <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                />
              </svg>
            )}
            Continue with Google
          </button>
        </div>
      </div>
    </div>
  );
}
