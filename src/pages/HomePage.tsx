import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Database,
  Image,
  Layers,
  Play,
  Radio,
  RefreshCw,
  ShieldCheck,
  User as UserIcon,
  Users,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';

type CheckState = 'checking' | 'ok' | 'error';

interface HealthStatus {
  database: { state: CheckState; detail: string };
  auth: { state: CheckState; detail: string };
  realtime: { state: CheckState; detail: string };
}

const INITIAL_STATUS: HealthStatus = {
  database: { state: 'checking', detail: 'Pinging Postgres RPC...' },
  auth: { state: 'checking', detail: 'Checking Auth session endpoint...' },
  realtime: { state: 'checking', detail: 'Connecting WebSocket channel...' },
};

export default function HomePage() {
  const { user, profile } = useAuth();
  const [status, setStatus] = useState<HealthStatus>(INITIAL_STATUS);
  const [running, setRunning] = useState(false);

  const runChecks = useCallback(async () => {
    setRunning(true);
    setStatus(INITIAL_STATUS);

    const dbPromise = (async () => {
      try {
        const started = performance.now();
        const { data, error } = await supabase.rpc('health_check');
        const elapsed = Math.round(performance.now() - started);
        if (error) {
          return { state: 'error' as const, detail: error.message };
        }
        const payload = data as { status?: string; server_time?: string } | null;
        return {
          state: 'ok' as const,
          detail: `Connected (${elapsed}ms) · ${payload?.server_time ? new Date(payload.server_time).toLocaleTimeString() : 'OK'}`,
        };
      } catch (err) {
        return {
          state: 'error' as const,
          detail: err instanceof Error ? err.message : 'Database check failed',
        };
      }
    })();

    const authPromise = (async () => {
      try {
        const { data, error } = await supabase.auth.getSession();
        if (error) {
          return { state: 'error' as const, detail: error.message };
        }
        return {
          state: 'ok' as const,
          detail: data.session
            ? `Signed in (${data.session.user.email})`
            : 'Auth ready (no active session)',
        };
      } catch (err) {
        return {
          state: 'error' as const,
          detail: err instanceof Error ? err.message : 'Auth check failed',
        };
      }
    })();

    const realtimePromise = new Promise<{ state: CheckState; detail: string }>((resolve) => {
      const channel = supabase.channel(`health-ping-${Date.now()}`);
      const timer = window.setTimeout(() => {
        void supabase.removeChannel(channel);
        resolve({ state: 'error', detail: 'Realtime subscription timed out' });
      }, 6000);

      channel.subscribe((channelStatus) => {
        if (channelStatus === 'SUBSCRIBED') {
          window.clearTimeout(timer);
          void supabase.removeChannel(channel);
          resolve({ state: 'ok', detail: 'WebSocket subscribed & ready' });
        } else if (channelStatus === 'CHANNEL_ERROR' || channelStatus === 'TIMED_OUT') {
          window.clearTimeout(timer);
          void supabase.removeChannel(channel);
          resolve({ state: 'error', detail: `Channel status: ${channelStatus}` });
        }
      });
    });

    const [database, auth, realtime] = await Promise.all([dbPromise, authPromise, realtimePromise]);
    setStatus({ database, auth, realtime });
    setRunning(false);
  }, []);

  useEffect(() => {
    void runChecks();
  }, [runChecks]);

  const allOk =
    status.database.state === 'ok' &&
    status.auth.state === 'ok' &&
    status.realtime.state === 'ok';

  return (
    <div className="space-y-8">
      {/* Hero + Backend Status */}
      <div className="grid gap-6 md:grid-cols-5">
        <section className="flex flex-col justify-between rounded-3xl border-2 border-border-warm bg-card-paper p-6 shadow-[var(--shadow-card)] md:col-span-3 sm:p-8">
          <div className="space-y-4">
            {user && profile?.username ? (
              <>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-cobalt-soft px-3 py-1 text-xs font-bold text-cobalt-dark">
                  Welcome back, {profile.display_name || `@${profile.username}`}
                </span>
                <h1 className="text-3xl font-bold leading-tight text-ink sm:text-4xl">
                  Ready for game night?
                </h1>
                <p className="text-sm leading-relaxed text-ink-muted sm:text-base">
                  Upload your own photos, assemble reusable boards, add friends by{' '}
                  <span className="font-semibold text-ink">@username</span>, and jump into a live
                  match.
                </p>
                <div className="flex flex-wrap gap-3 pt-2">
                  <Link
                    to="/play"
                    className="inline-flex items-center gap-2 rounded-xl bg-coral px-5 py-2.5 text-sm font-bold text-white shadow-[var(--shadow-button-coral)] transition hover:bg-coral-dark"
                  >
                    <Play className="h-4 w-4" />
                    Play a Match
                  </Link>
                  <Link
                    to="/profile"
                    className="inline-flex items-center gap-2 rounded-xl border-2 border-border-warm bg-tabletop px-4 py-2.5 text-sm font-bold text-ink transition hover:bg-tabletop-deep"
                  >
                    <UserIcon className="h-4 w-4" />
                    Edit Profile
                  </Link>
                </div>
              </>
            ) : (
              <>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-coral-soft px-3 py-1 text-xs font-bold text-coral-dark">
                  100% Custom Photos · Live Multiplayer
                </span>
                <h1 className="text-3xl font-bold leading-tight text-ink sm:text-4xl">
                  Build boards from your own photos. Flip cards live with friends.
                </h1>
                <p className="text-sm leading-relaxed text-ink-muted sm:text-base">
                  Every deck in GuessWhat is uploaded by you and your friends — private by default,
                  shared cleanly inside matches, and synced in real time across desktop and mobile.
                </p>
                <div className="flex flex-wrap gap-3 pt-2">
                  <Link
                    to="/auth"
                    className="inline-flex items-center gap-2 rounded-xl bg-coral px-5 py-3 text-sm font-bold text-white shadow-[var(--shadow-button-coral)] transition hover:bg-coral-dark"
                  >
                    Get Started
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
              </>
            )}
          </div>

          <div className="mt-6 grid grid-cols-3 gap-3 border-t border-border-warm pt-4">
            <div className="rounded-xl bg-tabletop p-3">
              <Image className="mb-1.5 h-5 w-5 text-coral" />
              <p className="text-xs font-bold text-ink">Custom Photos</p>
              <p className="text-[11px] text-ink-muted">Private library & decks</p>
            </div>
            <div className="rounded-xl bg-tabletop p-3">
              <Users className="mb-1.5 h-5 w-5 text-cobalt" />
              <p className="text-xs font-bold text-ink">Friends & Rooms</p>
              <p className="text-[11px] text-ink-muted">Invites & 6-char codes</p>
            </div>
            <div className="rounded-xl bg-tabletop p-3">
              <ShieldCheck className="mb-1.5 h-5 w-5 text-sage" />
              <p className="text-xs font-bold text-ink">Anti-Cheat RLS</p>
              <p className="text-[11px] text-ink-muted">Server-checked secrets</p>
            </div>
          </div>
        </section>

        {/* Backend Health Card */}
        <section className="flex flex-col justify-between rounded-3xl border-2 border-border-warm bg-card-paper p-6 shadow-[var(--shadow-card)] md:col-span-2">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-ink">Supabase Status</h2>
              <button
                type="button"
                onClick={() => void runChecks()}
                disabled={running}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border-warm bg-tabletop px-2.5 py-1.5 text-xs font-semibold text-ink transition hover:bg-tabletop-deep disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${running ? 'animate-spin' : ''}`} />
                Re-check
              </button>
            </div>

            <p className="mt-1 text-xs text-ink-muted">
              Live connection status for <code className="font-semibold text-ink">us-west-1</code>.
            </p>

            <div className="mt-5 space-y-3">
              <StatusRow
                icon={<Database className="h-4 w-4" />}
                label="Postgres & RPC"
                state={status.database.state}
                detail={status.database.detail}
              />
              <StatusRow
                icon={<ShieldCheck className="h-4 w-4" />}
                label="Supabase Auth"
                state={status.auth.state}
                detail={status.auth.detail}
              />
              <StatusRow
                icon={<Radio className="h-4 w-4" />}
                label="Realtime Socket"
                state={status.realtime.state}
                detail={status.realtime.detail}
              />
            </div>
          </div>

          <div
            className={`mt-6 rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
              allOk
                ? 'border-sage/30 bg-sage-soft text-sage'
                : 'border-border-warm bg-tabletop text-ink-muted'
            }`}
          >
            {allOk
              ? 'All Supabase services healthy & connected.'
              : running
                ? 'Verifying live Supabase connection...'
                : 'Check details above if any service reported an error.'}
          </div>
        </section>
      </div>

      {/* Quick Links when Signed In */}
      {user && profile?.username && (
        <section className="grid gap-4 sm:grid-cols-3">
          <Link
            to="/library"
            className="group rounded-2xl border-2 border-border-warm bg-card-paper p-5 shadow-[var(--shadow-card)] transition hover:-translate-y-0.5 hover:border-coral/40"
          >
            <Image className="h-6 w-6 text-coral" />
            <h3 className="mt-3 text-base font-bold text-ink">Image Library</h3>
            <p className="mt-1 text-xs text-ink-muted">
              Upload, crop, and label your private card photos.
            </p>
          </Link>
          <Link
            to="/boards"
            className="group rounded-2xl border-2 border-border-warm bg-card-paper p-5 shadow-[var(--shadow-card)] transition hover:-translate-y-0.5 hover:border-cobalt/40"
          >
            <Layers className="h-6 w-6 text-cobalt" />
            <h3 className="mt-3 text-base font-bold text-ink">Saved Boards</h3>
            <p className="mt-1 text-xs text-ink-muted">
              Create reusable decks and share with friends or publicly.
            </p>
          </Link>
          <Link
            to="/friends"
            className="group rounded-2xl border-2 border-border-warm bg-card-paper p-5 shadow-[var(--shadow-card)] transition hover:-translate-y-0.5 hover:border-sage/40"
          >
            <Users className="h-6 w-6 text-sage" />
            <h3 className="mt-3 text-base font-bold text-ink">Friends & Invites</h3>
            <p className="mt-1 text-xs text-ink-muted">
              Add friends by @username and challenge them live.
            </p>
          </Link>
        </section>
      )}
    </div>
  );
}

function StatusRow({
  icon,
  label,
  state,
  detail,
}: {
  icon: React.ReactNode;
  label: string;
  state: CheckState;
  detail: string;
}) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-border-warm bg-tabletop px-3.5 py-2.5">
      <div className="mt-0.5 text-ink-muted">{icon}</div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-ink">{label}</span>
          {state === 'ok' && <CheckCircle2 className="h-4 w-4 shrink-0 text-sage" />}
          {state === 'error' && <XCircle className="h-4 w-4 shrink-0 text-coral" />}
          {state === 'checking' && (
            <span className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-amber-warm" />
          )}
        </div>
        <p className="mt-0.5 truncate text-[11px] text-ink-muted" title={detail}>
          {detail}
        </p>
      </div>
    </div>
  );
}
