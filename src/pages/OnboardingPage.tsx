import { useEffect, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  AtSign,
  CheckCircle2,
  LayoutGrid,
  Loader2,
  LogOut,
  User as UserIcon,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import { normalizeUsername, validateUsername } from '../lib/validation';

type AvailabilityState = 'idle' | 'checking' | 'available' | 'taken' | 'invalid';

export default function OnboardingPage() {
  const { user, profile, refreshProfile, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const fromPath = (location.state as { from?: string } | null)?.from || '/';

  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState(profile?.display_name ?? '');
  const [availability, setAvailability] = useState<AvailabilityState>('idle');
  const [availabilityHint, setAvailabilityHint] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (profile?.username) {
      navigate(fromPath, { replace: true });
    }
  }, [profile?.username, navigate, fromPath]);

  useEffect(() => {
    if (profile?.display_name && !displayName) {
      setDisplayName(profile.display_name);
    }
  }, [profile?.display_name, displayName]);

  useEffect(() => {
    const normalized = normalizeUsername(username);
    if (!normalized) {
      setAvailability('idle');
      setAvailabilityHint('');
      return;
    }

    const formatErr = validateUsername(normalized);
    if (formatErr) {
      setAvailability('invalid');
      setAvailabilityHint(formatErr);
      return;
    }

    setAvailability('checking');
    setAvailabilityHint('Checking availability...');

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const { data, error: queryError } = await supabase
        .from('profiles')
        .select('id')
        .eq('username', normalized)
        .maybeSingle();

      if (cancelled) return;

      if (queryError) {
        setAvailability('idle');
        setAvailabilityHint('');
        return;
      }

      if (data && data.id !== user?.id) {
        setAvailability('taken');
        setAvailabilityHint(`@${normalized} is already taken.`);
      } else {
        setAvailability('available');
        setAvailabilityHint(`@${normalized} is available!`);
      }
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [username, user?.id]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError(null);

    const normalized = normalizeUsername(username);
    const formatErr = validateUsername(normalized);
    if (formatErr) {
      setError(formatErr);
      return;
    }

    if (availability === 'taken') {
      setError(`@${normalized} is already taken. Try another one.`);
      return;
    }

    setSubmitting(true);
    try {
      const trimmedDisplay = displayName.trim();
      const { error: updateError } = await supabase
        .from('profiles')
        .update({
          username: normalized,
          display_name: trimmedDisplay || null,
        })
        .eq('id', user.id);

      if (updateError) {
        if (updateError.code === '23505') {
          setAvailability('taken');
          setAvailabilityHint(`@${normalized} is already taken.`);
          setError(`@${normalized} was just claimed. Please pick another username.`);
        } else {
          setError(updateError.message);
        }
        return;
      }

      await refreshProfile();
      navigate(fromPath, { replace: true });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-cobalt text-white shadow-[var(--shadow-button-cobalt)]">
            <LayoutGrid className="h-6 w-6" />
          </div>
          <h1 className="mt-3 text-2xl font-bold text-ink">Choose your @username</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Friends will use this handle to add you and invite you to matches.
          </p>
        </div>

        <div className="rounded-3xl border-2 border-border-warm bg-card-paper p-6 shadow-[var(--shadow-card)] sm:p-8">
          {error && (
            <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-coral/30 bg-coral-soft px-3.5 py-3 text-xs font-semibold text-coral-dark">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <div>
              <label htmlFor="onboard-username" className="block text-xs font-bold text-ink">
                Username
              </label>
              <div className="relative mt-1.5">
                <AtSign className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                <input
                  id="onboard-username"
                  type="text"
                  required
                  autoFocus
                  maxLength={20}
                  value={username}
                  onChange={(e) => setUsername(normalizeUsername(e.target.value))}
                  placeholder="your_handle"
                  className="w-full rounded-xl border-2 border-border-warm bg-tabletop py-2.5 pl-10 pr-10 text-sm font-semibold text-ink outline-none transition focus:border-cobalt focus:bg-card-paper"
                />
                <div className="absolute right-3.5 top-1/2 -translate-y-1/2">
                  {availability === 'checking' && (
                    <Loader2 className="h-4 w-4 animate-spin text-ink-muted" />
                  )}
                  {availability === 'available' && (
                    <CheckCircle2 className="h-4 w-4 text-sage" />
                  )}
                  {(availability === 'taken' || availability === 'invalid') && (
                    <AlertCircle className="h-4 w-4 text-coral" />
                  )}
                </div>
              </div>
              {availabilityHint && (
                <p
                  className={`mt-1.5 text-xs font-medium ${
                    availability === 'available'
                      ? 'text-sage'
                      : availability === 'taken' || availability === 'invalid'
                        ? 'text-coral-dark'
                        : 'text-ink-muted'
                  }`}
                >
                  {availabilityHint}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="onboard-display" className="block text-xs font-bold text-ink">
                Display Name <span className="font-normal text-ink-muted">(optional)</span>
              </label>
              <div className="relative mt-1.5">
                <UserIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                <input
                  id="onboard-display"
                  type="text"
                  maxLength={40}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="How friends see your name"
                  className="w-full rounded-xl border-2 border-border-warm bg-tabletop py-2.5 pl-10 pr-3.5 text-sm font-medium text-ink outline-none transition focus:border-cobalt focus:bg-card-paper"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting || availability === 'taken' || availability === 'invalid' || availability === 'checking'}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-coral px-4 py-3 text-sm font-bold text-white shadow-[var(--shadow-button-coral)] transition hover:bg-coral-dark active:translate-y-0.5 disabled:opacity-50"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              Save & Enter Tabletop
            </button>
          </form>

          <div className="mt-5 border-t border-border-warm pt-4 text-center">
            <button
              type="button"
              onClick={() => void signOut()}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted transition hover:text-ink"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out ({user?.email})
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
