import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Database, Radio, RefreshCw, ShieldCheck, X, XCircle } from 'lucide-react';
import { useAnimatedPresence } from '../hooks/useAnimatedPresence';
import { supabase } from '../lib/supabase';

type CheckState = 'checking' | 'ok' | 'error';

interface HealthStatus {
  database: { state: CheckState; detail: string };
  auth: { state: CheckState; detail: string };
  realtime: { state: CheckState; detail: string };
}

const INITIAL: HealthStatus = {
  database: { state: 'checking', detail: 'Pinging Postgres RPC...' },
  auth: { state: 'checking', detail: 'Checking Auth session...' },
  realtime: { state: 'checking', detail: 'Testing Realtime socket...' },
};

export default function FooterHealthBar() {
  const [status, setStatus] = useState<HealthStatus>(INITIAL);
  const [running, setRunning] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const modalPresence = useAnimatedPresence(modalOpen, 160);

  const runChecks = useCallback(async () => {
    setRunning(true);
    setStatus(INITIAL);

    const dbPromise = (async () => {
      try {
        const started = performance.now();
        const { data, error } = await supabase.rpc('health_check');
        const elapsed = Math.round(performance.now() - started);
        if (error) return { state: 'error' as const, detail: error.message };
        const payload = data as { server_time?: string } | null;
        return {
          state: 'ok' as const,
          detail: `Connected (${elapsed}ms)${payload?.server_time ? ` · ${new Date(payload.server_time).toLocaleTimeString()}` : ''}`,
        };
      } catch (err) {
        return { state: 'error' as const, detail: err instanceof Error ? err.message : 'Failed' };
      }
    })();

    const authPromise = (async () => {
      try {
        const { data, error } = await supabase.auth.getSession();
        if (error) return { state: 'error' as const, detail: error.message };
        return {
          state: 'ok' as const,
          detail: data.session ? `Signed in (${data.session.user.email})` : 'Ready (signed out)',
        };
      } catch (err) {
        return { state: 'error' as const, detail: err instanceof Error ? err.message : 'Failed' };
      }
    })();

    const realtimePromise = new Promise<{ state: CheckState; detail: string }>((resolve) => {
      let settled = false;
      const channel = supabase.channel(`footer-ping-${crypto.randomUUID()}`);
      const finish = (result: { state: CheckState; detail: string }) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        void supabase.removeChannel(channel);
        resolve(result);
      };

      const timer = window.setTimeout(() => {
        finish({ state: 'error', detail: 'Realtime timed out' });
      }, 6000);

      channel.subscribe((channelStatus) => {
        if (channelStatus === 'SUBSCRIBED') {
          finish({ state: 'ok', detail: 'WebSocket subscribed' });
        } else if (channelStatus === 'CHANNEL_ERROR' || channelStatus === 'TIMED_OUT') {
          finish({ state: 'error', detail: `Channel: ${channelStatus}` });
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
  const hasError =
    status.database.state === 'error' ||
    status.auth.state === 'error' ||
    status.realtime.state === 'error';

  return (
    <>
      <footer className="mt-auto border-t border-border-warm/60 py-4 pb-24 md:pb-4">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 text-xs text-ink-muted sm:px-6">
          <span className="font-display font-bold tracking-tight text-ink-muted">WhoGuesser</span>

          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-full border border-border-warm bg-card-paper px-2.5 py-1 text-[11px] font-semibold text-ink-muted transition hover:text-ink"
          >
            <span
              className={`h-2 w-2 rounded-full ${
                allOk
                  ? 'bg-sage'
                  : hasError
                    ? 'bg-coral'
                    : 'animate-pulse bg-amber-warm'
              }`}
            />
            {allOk ? 'Live' : hasError ? 'Connection Issue' : 'Connecting...'}
          </button>
        </div>
      </footer>

      {modalPresence.mounted && (
        <div
          data-state={modalPresence.state}
          onClick={() => setModalOpen(false)}
          className="wg-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
        >
          <div
            data-state={modalPresence.state}
            onClick={(e) => e.stopPropagation()}
            className="wg-surface wg-modal w-full max-w-sm p-5"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-ink">System Status</h3>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={running}
                  onClick={() => void runChecks()}
                  className="inline-flex items-center gap-1 rounded-lg border border-border-warm bg-tabletop px-2.5 py-1 text-xs font-bold text-ink hover:bg-tabletop-deep disabled:opacity-50"
                >
                  <RefreshCw className={`h-3 w-3 ${running ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg p-1 text-ink-muted hover:bg-tabletop hover:text-ink"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="mt-4 space-y-2.5">
              <Row icon={<Database className="h-4 w-4" />} label="Postgres & RPC" {...status.database} />
              <Row icon={<ShieldCheck className="h-4 w-4" />} label="Supabase Auth" {...status.auth} />
              <Row icon={<Radio className="h-4 w-4" />} label="Realtime Socket" {...status.realtime} />
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function Row({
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
          {state === 'ok' && <CheckCircle2 className="h-4 w-4 text-sage" />}
          {state === 'error' && <XCircle className="h-4 w-4 text-coral" />}
          {state === 'checking' && <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-amber-warm" />}
        </div>
        <p className="mt-0.5 truncate text-[11px] text-ink-muted">{detail}</p>
      </div>
    </div>
  );
}
