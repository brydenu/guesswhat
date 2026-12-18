import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowUpRight, DoorOpen, Gamepad2, Layers, Loader2, Play, Plus, Upload } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';

interface OpenMatch {
  id: number;
  room_code: string;
  status: string;
  card_count: number;
}

interface RecentBoard {
  id: number;
  title: string;
  visibility: string;
  card_count: number;
}

interface TableCounts {
  images: number;
  boards: number;
  friends: number;
}

export default function HomePage() {
  const { user, profile } = useAuth();
  const navigate = useNavigate();

  const [joinCode, setJoinCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  const [openMatches, setOpenMatches] = useState<OpenMatch[]>([]);
  const [recentBoards, setRecentBoards] = useState<RecentBoard[]>([]);
  const [counts, setCounts] = useState<TableCounts | null>(null);

  const isSignedIn = Boolean(user && profile?.username);

  useEffect(() => {
    if (!user) {
      setOpenMatches([]);
      setRecentBoards([]);
      setCounts(null);
      return;
    }

    let active = true;
    async function loadDashboard() {
      const [matchesRes, boardsRes, imgCountRes, boardCountRes, friendCountRes] = await Promise.all([
        supabase
          .from('matches')
          .select('id, room_code, status, card_count')
          .in('status', ['lobby', 'picking', 'playing'])
          .order('created_at', { ascending: false })
          .limit(4),
        supabase
          .from('boards')
          .select('id, title, visibility, board_images ( image_id )')
          .eq('owner_id', user!.id)
          .order('updated_at', { ascending: false })
          .limit(3),
        supabase
          .from('images')
          .select('id', { count: 'exact', head: true })
          .eq('owner_id', user!.id),
        supabase
          .from('boards')
          .select('id', { count: 'exact', head: true })
          .eq('owner_id', user!.id),
        supabase
          .from('friendships')
          .select('id', { count: 'exact', head: true })
          .eq('status', 'accepted'),
      ]);

      if (!active) return;

      setOpenMatches(matchesRes.data ?? []);
      setRecentBoards(
        (boardsRes.data ?? []).map((b) => ({
          id: b.id,
          title: b.title,
          visibility: b.visibility,
          card_count: ((b.board_images ?? []) as unknown[]).length,
        }))
      );
      setCounts({
        images: imgCountRes.count ?? 0,
        boards: boardCountRes.count ?? 0,
        friends: friendCountRes.count ?? 0,
      });
    }

    void loadDashboard();
    return () => {
      active = false;
    };
  }, [user]);

  const handleJoin = async (e: FormEvent) => {
    e.preventDefault();
    const clean = joinCode.trim().toUpperCase();
    if (clean.length !== 6) {
      setJoinError('Enter a 6-character code.');
      return;
    }
    setJoining(true);
    setJoinError(null);
    const { data, error } = await supabase.rpc('join_match_by_code', { p_room_code: clean });
    if (error || !data) {
      setJoinError(error?.message ?? 'Room not found.');
      setJoining(false);
      return;
    }
    navigate(`/room/${data.room_code}`);
  };

  if (!isSignedIn) {
    return (
      <div className="flex min-h-[calc(100vh-11rem)] flex-col items-center justify-center text-center">
        <section className="mx-auto max-w-xl space-y-8">
          <div className="space-y-4">
            <h1 className="text-5xl font-bold uppercase tracking-tight text-ink sm:text-6xl">
              <span className="text-cobalt">Who</span>
              <span className="text-coral">Guesser</span>
            </h1>
            <div className="mx-auto flex h-1 w-28 overflow-hidden">
              <span className="flex-1 bg-cobalt" />
              <span className="flex-1 bg-coral" />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3">
            <Link
              to="/auth"
              className="wg-btn-secondary inline-flex min-w-[164px] items-center justify-center rounded-sm px-7 py-3.5 text-sm font-bold uppercase tracking-wider"
            >
              Sign In
            </Link>
            <Link
              to="/auth?mode=signup"
              className="wg-btn-primary inline-flex min-w-[164px] items-center justify-center rounded-sm px-7 py-3.5 text-sm font-bold uppercase tracking-wider"
            >
              Create Account
            </Link>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-12 py-4 sm:py-8">
      <div className="grid items-start gap-8 lg:grid-cols-12 lg:gap-10">
        {/* Left: Primary Headline + Actions */}
        <section className="space-y-6 lg:col-span-7 lg:pt-3">
          <div className="space-y-3">
            <p className="font-mono text-xs font-semibold uppercase tracking-widest text-ink-muted">
              @{profile?.username}
            </p>
            <h1 className="text-4xl font-bold leading-[1.06] text-ink sm:text-5xl">
              Ready for a round, {profile?.display_name || profile?.username}?
            </h1>
            <p className="max-w-lg text-base leading-relaxed text-ink-muted">
              Start a match from your saved boards, mix photos on the fly, or enter a friend&apos;s
              room code to jump straight in.
            </p>
          </div>

          <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-stretch">
            <Link
              to="/play/new"
              className="wg-btn-primary inline-flex items-center justify-center gap-2 rounded-xl px-6 py-3.5 text-sm font-bold"
            >
              <Play className="h-4 w-4 fill-current" />
              Host a Match
            </Link>

            <form onSubmit={(e) => void handleJoin(e)} className="flex max-w-xs flex-1 gap-2">
              <input
                type="text"
                maxLength={6}
                value={joinCode}
                onChange={(e) => {
                  setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z2-9]/g, ''));
                  setJoinError(null);
                }}
                placeholder="ROOM CODE"
                aria-label="Room code"
                className="w-full rounded-xl border border-border-warm bg-card-paper px-3.5 py-3 font-mono text-sm font-bold tracking-widest text-ink uppercase outline-none transition focus:border-cobalt"
              />
              <button
                type="submit"
                disabled={joining || joinCode.length !== 6}
                className="wg-btn-secondary inline-flex shrink-0 items-center gap-1.5 rounded-xl px-4 py-3 text-xs font-bold disabled:opacity-45"
              >
                {joining ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <DoorOpen className="h-4 w-4" />
                )}
                Join
              </button>
            </form>
          </div>

          {joinError && <p className="text-xs font-semibold text-coral">{joinError}</p>}

          {counts && (
            <div className="grid max-w-md grid-cols-3 divide-x divide-border-warm border-t border-border-warm pt-5">
              <Link to="/library" className="pr-4 transition hover:opacity-75">
                <p className="font-display text-2xl font-bold text-ink">{counts.images}</p>
                <p className="text-xs font-medium text-ink-muted">Photos</p>
              </Link>
              <Link to="/boards" className="px-4 transition hover:opacity-75">
                <p className="font-display text-2xl font-bold text-ink">{counts.boards}</p>
                <p className="text-xs font-medium text-ink-muted">Boards</p>
              </Link>
              <Link to="/friends" className="pl-4 transition hover:opacity-75">
                <p className="font-display text-2xl font-bold text-ink">{counts.friends}</p>
                <p className="text-xs font-medium text-ink-muted">Friends</p>
              </Link>
            </div>
          )}
        </section>

        {/* Right: Your Table */}
        <aside className="lg:col-span-5">
          <div className="wg-surface divide-y divide-border-warm overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5">
              <span className="font-mono text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Your Table
              </span>
              <div className="flex items-center gap-2">
                <Link
                  to="/library"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-ink-muted transition hover:text-ink"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Upload
                </Link>
                <span className="text-border-warm">·</span>
                <Link
                  to="/boards/new"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-coral transition hover:underline"
                >
                  <Plus className="h-3.5 w-3.5" />
                  New Board
                </Link>
              </div>
            </div>

            {openMatches.length > 0 && (
              <div className="space-y-2 p-5">
                <p className="text-xs font-bold text-ink">Active Rooms</p>
                <div className="space-y-2">
                  {openMatches.map((m) => (
                    <Link
                      key={m.id}
                      to={`/room/${m.room_code}`}
                      className="flex items-center justify-between rounded-lg border border-border-warm bg-tabletop px-3.5 py-2.5 text-xs transition hover:border-coral"
                    >
                      <div className="flex items-center gap-2">
                        <Gamepad2 className="h-3.5 w-3.5 text-coral" />
                        <span className="font-mono font-bold text-ink">{m.room_code}</span>
                        <span className="rounded bg-card-paper px-1.5 py-0.5 text-[10px] font-semibold uppercase text-ink-muted">
                          {m.status}
                        </span>
                      </div>
                      <span className="font-semibold text-ink-muted">{m.card_count} cards →</span>
                    </Link>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-2.5 p-5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-ink">Recent Boards</p>
                <Link to="/boards" className="text-xs font-semibold text-ink-muted hover:text-ink">
                  View all
                </Link>
              </div>

              {recentBoards.length === 0 ? (
                <div className="rounded-lg border border-dashed border-border-warm bg-tabletop p-4 text-xs text-ink-muted">
                  No saved boards yet. Upload at least 4 photos in{' '}
                  <Link to="/library" className="font-semibold text-ink underline">
                    Library
                  </Link>{' '}
                  or build your first deck.
                </div>
              ) : (
                <div className="space-y-2">
                  {recentBoards.map((board) => (
                    <Link
                      key={board.id}
                      to={board.card_count >= 4 ? `/play/new?board=${board.id}` : `/boards/${board.id}`}
                      className="group flex items-center justify-between rounded-lg border border-border-warm bg-tabletop px-3.5 py-2.5 text-xs transition hover:border-cobalt"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <Layers className="h-3.5 w-3.5 shrink-0 text-cobalt" />
                        <div className="min-w-0">
                          <p className="truncate font-bold text-ink">{board.title}</p>
                          <p className="text-[11px] text-ink-muted">
                            {board.card_count} cards · {board.visibility}
                          </p>
                        </div>
                      </div>
                      <ArrowUpRight className="h-4 w-4 shrink-0 text-ink-muted transition group-hover:text-ink" />
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
