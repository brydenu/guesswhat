import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, DoorOpen, Gamepad2, Loader2, Play, Plus } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useRealtimeNotifications } from '../contexts/RealtimeNotificationsContext';
import { supabase } from '../lib/supabase';

interface ActiveMatchSummary {
  id: number;
  room_code: string;
  status: string;
  card_count: number;
}

export default function PlayPage() {
  const { user } = useAuth();
  const { pendingInvites, declineInvite, refreshNotifications } = useRealtimeNotifications();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [joinCode, setJoinCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [activeMatches, setActiveMatches] = useState<ActiveMatchSummary[]>([]);
  const [loading, setLoading] = useState(true);

  // Forward legacy /play?board=... or /play?invite=... links straight to the 3-step wizard
  useEffect(() => {
    const board = searchParams.get('board');
    const invite = searchParams.get('invite');
    if (board || invite) {
      navigate(`/play/new?${searchParams.toString()}`, { replace: true });
    }
  }, [searchParams, navigate]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    async function load() {
      const { data } = await supabase
        .from('matches')
        .select('id, room_code, status, card_count')
        .in('status', ['lobby', 'picking', 'playing'])
        .order('created_at', { ascending: false })
        .limit(6);

      if (active) {
        setActiveMatches(data ?? []);
        setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [user]);

  const handleJoinByCode = async (e: FormEvent) => {
    e.preventDefault();
    const code = joinCode.trim().toUpperCase();
    if (code.length !== 6) {
      setJoinError('Enter a 6-character room code.');
      return;
    }
    setJoining(true);
    setJoinError(null);
    const { data, error } = await supabase.rpc('join_match_by_code', { p_room_code: code });
    if (error || !data) {
      setJoinError(error?.message ?? 'Room not found.');
      setJoining(false);
      return;
    }
    navigate(`/room/${data.room_code}`);
  };

  const handleAcceptInvite = async (roomCode: string) => {
    setJoining(true);
    setJoinError(null);
    const { error } = await supabase.rpc('join_match_by_code', { p_room_code: roomCode });
    if (error) {
      setJoinError(error.message);
      setJoining(false);
      return;
    }
    await refreshNotifications();
    navigate(`/room/${roomCode}`);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-3xl font-extrabold text-ink">Play</h1>
        <p className="mt-1 text-sm text-ink-muted">
          Host a custom board or jump into a friend&apos;s room.
        </p>
      </div>

      {/* Primary 2-card choice: Host vs. Join */}
      <div className="grid gap-4 sm:grid-cols-2">
        <Link
          to="/play/new"
          className="wg-surface group flex flex-col justify-between p-6 transition hover:-translate-y-0.5 hover:border-coral"
        >
          <div>
            <div className="wg-btn-primary inline-flex h-12 w-12 items-center justify-center rounded-2xl">
              <Plus className="h-6 w-6" />
            </div>
            <h2 className="mt-4 text-xl font-bold text-ink">Host a New Match</h2>
            <p className="mt-1 text-xs leading-relaxed text-ink-muted">
              Pick a board or custom photo mix, set card count and rules in 3 quick steps.
            </p>
          </div>
          <span className="mt-5 inline-flex items-center gap-1.5 text-xs font-bold text-coral group-hover:translate-x-0.5 transition">
            Open Match Builder
            <ArrowRight className="h-4 w-4" />
          </span>
        </Link>

        <section className="wg-surface flex flex-col justify-between p-6">
          <div>
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-cobalt-soft text-cobalt-dark">
              <DoorOpen className="h-6 w-6" />
            </div>
            <h2 className="mt-4 text-xl font-bold text-ink">Join with Room Code</h2>
            <p className="mt-1 text-xs leading-relaxed text-ink-muted">
              Got a 6-letter code from a friend? Enter it below to take seat 2.
            </p>
          </div>

          <form onSubmit={(e) => void handleJoinByCode(e)} className="mt-5 space-y-2">
            <div className="flex gap-2">
              <input
                type="text"
                maxLength={6}
                value={joinCode}
                onChange={(e) => {
                  setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z2-9]/g, ''));
                  setJoinError(null);
                }}
                placeholder="ABC234"
                className="w-full rounded-xl border-2 border-border-warm bg-tabletop px-3.5 py-2.5 font-mono text-base font-bold tracking-widest text-ink uppercase outline-none focus:border-cobalt focus:bg-card-paper"
              />
              <button
                type="submit"
                disabled={joining || joinCode.length !== 6}
                className="wg-btn-secondary inline-flex shrink-0 items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold disabled:opacity-45"
              >
                {joining ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                Join
              </button>
            </div>
            {joinError && <p className="text-xs font-semibold text-coral">{joinError}</p>}
          </form>
        </section>
      </div>

      {/* Pending Invites (only when non-empty) */}
      {pendingInvites.length > 0 && (
        <section className="wg-surface border-coral/50 p-5 space-y-3">
          <h2 className="text-xs font-bold uppercase tracking-wider text-coral">
            Pending Game Invites ({pendingInvites.length})
          </h2>
          <div className="space-y-2">
            {pendingInvites.map((inv) => (
              <div
                key={inv.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-warm bg-tabletop px-4 py-3"
              >
                <div>
                  <p className="text-sm font-bold text-ink">
                    {inv.inviter_display_name || `@${inv.inviter_username}`}
                  </p>
                  <p className="text-xs text-ink-muted">
                    Room <span className="font-mono font-bold text-ink">{inv.room_code}</span>
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={joining}
                    onClick={() => void handleAcceptInvite(inv.room_code)}
                    className="wg-btn-primary rounded-xl px-3.5 py-2 text-xs font-bold disabled:opacity-50"
                  >
                    Join Room
                  </button>
                  <button
                    type="button"
                    onClick={() => void declineInvite(inv.id)}
                    className="rounded-xl border border-border-warm bg-card-paper px-3 py-2 text-xs font-bold text-ink-muted hover:text-ink"
                  >
                    Decline
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Open Rooms (only when non-empty) */}
      {!loading && activeMatches.length > 0 && (
        <section className="wg-surface p-5 space-y-3">
          <h2 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-ink-muted">
            <Gamepad2 className="h-4 w-4 text-coral" />
            Your Open Rooms ({activeMatches.length})
          </h2>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {activeMatches.map((m) => (
              <Link
                key={m.id}
                to={`/room/${m.room_code}`}
                className="flex items-center justify-between rounded-xl border border-border-warm bg-tabletop px-4 py-3 transition hover:border-coral"
              >
                <div className="flex items-center gap-2.5">
                  <span className="font-mono text-sm font-bold text-coral">{m.room_code}</span>
                  <span className="rounded-md bg-card-paper px-2 py-0.5 text-[10px] font-bold uppercase text-ink-muted">
                    {m.status}
                  </span>
                </div>
                <span className="text-xs font-semibold text-ink-muted">{m.card_count} cards →</span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
