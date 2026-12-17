import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  Check,
  Dices,
  DoorOpen,
  Gamepad2,
  Layers,
  Loader2,
  Mic,
  MessageSquare,
  Play,
  Shuffle,
  Upload,
  UserPlus,
} from 'lucide-react';
import ImageUploadModal from '../components/ImageUploadModal';
import { useAuth } from '../contexts/AuthContext';
import { useSignedImageUrls } from '../hooks/useSignedImageUrls';
import { supabase } from '../lib/supabase';

interface PoolImage {
  id: number;
  label: string;
  storage_path: string;
  source: string;
}

interface AccessibleBoard {
  id: number;
  owner_id: string;
  title: string;
  visibility: string;
  owner_username: string | null;
  cards: Array<{ id: number; label: string; storage_path: string; position: number }>;
}

interface FriendSummary {
  id: string;
  username: string | null;
  display_name: string | null;
}

interface ActiveMatchSummary {
  id: number;
  room_code: string;
  status: string;
  card_count: number;
  host_id: string;
  guest_id: string | null;
  created_at: string;
}

type SourceMode = 'board' | 'custom';
type SelectionMode = 'random' | 'manual';
type GameMode = 'structured' | 'freeplay';
type SecretSelection = 'random' | 'pick';
type WrongGuessRule = 'sudden_death' | 'forgiving';

const SIZE_PRESETS = [12, 16, 24, 32];

function pickRandomIds(poolIds: number[], count: number): number[] {
  const copy = [...poolIds];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, Math.min(count, copy.length));
}

export default function PlayPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const initialBoardParam = searchParams.get('board');
  const initialInviteParam = searchParams.get('invite');

  // Data
  const [boards, setBoards] = useState<AccessibleBoard[]>([]);
  const [myLibrary, setMyLibrary] = useState<PoolImage[]>([]);
  const [friends, setFriends] = useState<FriendSummary[]>([]);
  const [activeMatches, setActiveMatches] = useState<ActiveMatchSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Join by room code
  const [joinCode, setJoinCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  // Builder state
  const [sourceMode, setSourceMode] = useState<SourceMode>('board');
  const [selectedBoardId, setSelectedBoardId] = useState<number | null>(
    initialBoardParam ? Number(initialBoardParam) : null
  );
  const [selectionMode, setSelectionMode] = useState<SelectionMode>('random');
  const [desiredCount, setDesiredCount] = useState<number>(24);
  const [chosenIds, setChosenIds] = useState<number[]>([]);

  // Match rules
  const [gameMode, setGameMode] = useState<GameMode>('structured');
  const [secretSelection, setSecretSelection] = useState<SecretSelection>('random');
  const [wrongGuessRule, setWrongGuessRule] = useState<WrongGuessRule>('sudden_death');
  const [inviteFriendId, setInviteFriendId] = useState<string>(initialInviteParam ?? '');

  const [creating, setCreating] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);

  const loadAll = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);

    const [boardsRes, imagesRes, friendsRes, matchesRes] = await Promise.all([
      supabase
        .from('boards')
        .select(
          `
          id,
          owner_id,
          title,
          visibility,
          profiles!boards_owner_id_fkey ( username ),
          board_images (
            position,
            images ( id, label, storage_path )
          )
        `
        )
        .order('updated_at', { ascending: false }),
      supabase
        .from('images')
        .select('id, label, storage_path')
        .eq('owner_id', user.id)
        .order('created_at', { ascending: false }),
      supabase
        .from('friendships')
        .select(
          `
          requester_id,
          addressee_id,
          requester:profiles!friendships_requester_id_fkey ( id, username, display_name ),
          addressee:profiles!friendships_addressee_id_fkey ( id, username, display_name )
        `
        )
        .eq('status', 'accepted'),
      supabase
        .from('matches')
        .select('id, room_code, status, card_count, host_id, guest_id, created_at')
        .in('status', ['lobby', 'picking', 'playing'])
        .order('created_at', { ascending: false })
        .limit(6),
    ]);

    if (boardsRes.error) {
      setError(boardsRes.error.message);
      setLoading(false);
      return;
    }

    const mappedBoards: AccessibleBoard[] = (boardsRes.data ?? [])
      .map((row) => {
        const owner = row.profiles as { username: string | null } | null;
        const cards = ((row.board_images ?? []) as Array<{
          position: number;
          images: { id: number; label: string; storage_path: string } | null;
        }>)
          .filter(
            (item): item is { position: number; images: { id: number; label: string; storage_path: string } } =>
              Boolean(item.images)
          )
          .sort((a, b) => a.position - b.position)
          .map((item) => ({
            id: item.images.id,
            label: item.images.label,
            storage_path: item.images.storage_path,
            position: item.position,
          }));

        return {
          id: row.id,
          owner_id: row.owner_id,
          title: row.title,
          visibility: row.visibility,
          owner_username: owner?.username ?? null,
          cards,
        };
      })
      .filter((b) => b.cards.length > 0);

    setBoards(mappedBoards);

    const ownLib: PoolImage[] = (imagesRes.data ?? []).map((img) => ({
      id: img.id,
      label: img.label,
      storage_path: img.storage_path,
      source: 'My Library',
    }));
    setMyLibrary(ownLib);

    const mappedFriends: FriendSummary[] = (friendsRes.data ?? [])
      .map((row) => {
        const other = (
          row.requester_id === user.id ? row.addressee : row.requester
        ) as FriendSummary | null;
        return other;
      })
      .filter((f): f is FriendSummary => Boolean(f));
    setFriends(mappedFriends);

    setActiveMatches(matchesRes.data ?? []);

    // Smart initial source selection
    if (initialBoardParam) {
      const found = mappedBoards.find((b) => b.id === Number(initialBoardParam));
      if (found) {
        setSourceMode('board');
        setSelectedBoardId(found.id);
      }
    } else if (mappedBoards.length > 0) {
      setSourceMode('board');
      setSelectedBoardId((prev) => prev ?? mappedBoards[0].id);
    } else {
      setSourceMode('custom');
    }

    setLoading(false);
  }, [user, initialBoardParam]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Compute available image pool based on sourceMode
  const activePool = useMemo<PoolImage[]>(() => {
    if (sourceMode === 'board') {
      const board = boards.find((b) => b.id === selectedBoardId);
      if (!board) return [];
      return board.cards.map((c) => ({
        id: c.id,
        label: c.label,
        storage_path: c.storage_path,
        source: board.title,
      }));
    }

    // Custom Mix: user's library + all unique cards from accessible boards
    const seen = new Map<number, PoolImage>();
    for (const img of myLibrary) {
      seen.set(img.id, img);
    }
    for (const board of boards) {
      for (const c of board.cards) {
        if (!seen.has(c.id)) {
          seen.set(c.id, {
            id: c.id,
            label: c.label,
            storage_path: c.storage_path,
            source: board.title,
          });
        }
      }
    }
    return Array.from(seen.values());
  }, [sourceMode, selectedBoardId, boards, myLibrary]);

  const poolById = useMemo(() => {
    const map = new Map<number, PoolImage>();
    for (const img of activePool) map.set(img.id, img);
    return map;
  }, [activePool]);

  // Keep desiredCount & chosenIds aligned whenever activePool changes
  useEffect(() => {
    if (activePool.length === 0) {
      setChosenIds([]);
      return;
    }

    const poolIds = activePool.map((p) => p.id);
    const clampedTarget = Math.min(Math.max(4, desiredCount), activePool.length);

    if (selectionMode === 'random') {
      setChosenIds(pickRandomIds(poolIds, clampedTarget));
    } else {
      setChosenIds((prev) => {
        const valid = prev.filter((id) => poolById.has(id));
        if (valid.length > 0) return valid;
        return poolIds.slice(0, clampedTarget);
      });
    }
  }, [activePool, selectionMode, desiredCount, poolById]);

  const storagePaths = useMemo(() => activePool.map((p) => p.storage_path), [activePool]);
  const { urls } = useSignedImageUrls(storagePaths);

  const chosenSet = useMemo(() => new Set(chosenIds), [chosenIds]);

  const handleToggleManualCard = (id: number) => {
    setChosenIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleReshuffle = () => {
    const poolIds = activePool.map((p) => p.id);
    const clampedTarget = Math.min(Math.max(4, desiredCount), activePool.length);
    setChosenIds(pickRandomIds(poolIds, clampedTarget));
  };

  const handleJoinByCode = async (e: FormEvent) => {
    e.preventDefault();
    const code = joinCode.trim().toUpperCase();
    if (code.length !== 6) {
      setJoinError('Enter a 6-character room code.');
      return;
    }
    setJoining(true);
    setJoinError(null);
    const { data, error: rpcErr } = await supabase.rpc('join_match_by_code', {
      p_room_code: code,
    });
    if (rpcErr || !data) {
      setJoinError(rpcErr?.message ?? 'Could not join room.');
      setJoining(false);
      return;
    }
    navigate(`/room/${data.room_code}`);
  };

  const handleCreateMatch = async () => {
    if (!user) return;
    setError(null);

    const selectedCards = chosenIds
      .map((id) => poolById.get(id))
      .filter((img): img is PoolImage => Boolean(img));

    if (selectedCards.length < 4) {
      setError('Select at least 4 images to start a match.');
      return;
    }

    setCreating(true);
    try {
      // Generate unique room code via Postgres helper
      const { data: roomCode, error: codeErr } = await supabase.rpc('generate_room_code');
      if (codeErr || !roomCode) {
        throw new Error(codeErr?.message ?? 'Could not generate room code.');
      }

      const { data: match, error: matchErr } = await supabase
        .from('matches')
        .insert({
          room_code: roomCode,
          host_id: user.id,
          status: 'lobby',
          game_mode: gameMode,
          secret_selection: secretSelection,
          wrong_guess_rule: wrongGuessRule,
          source_board_id: sourceMode === 'board' ? selectedBoardId : null,
          card_count: selectedCards.length,
          host_remaining_count: selectedCards.length,
          guest_remaining_count: selectedCards.length,
        })
        .select('*')
        .single();

      if (matchErr || !match) {
        throw new Error(matchErr?.message ?? 'Failed to create match.');
      }

      const cardRows = selectedCards.map((card, index) => ({
        match_id: match.id,
        image_id: card.id,
        position: index,
        label_snapshot: card.label,
        storage_path_snapshot: card.storage_path,
      }));

      const { error: cardsErr } = await supabase.from('match_cards').insert(cardRows);
      if (cardsErr) {
        // Clean up empty lobby match
        await supabase.from('matches').delete().eq('id', match.id);
        throw new Error(cardsErr.message);
      }

      if (inviteFriendId) {
        await supabase.rpc('invite_friend_to_match', {
          p_match_id: match.id,
          p_invitee_id: inviteFriendId,
        });
      }

      navigate(`/room/${match.room_code}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create match.');
      setCreating(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-coral" />
      </div>
    );
  }

  const effectiveSize = Math.min(Math.max(4, desiredCount), Math.max(4, activePool.length));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-ink">Play GuessWhat</h1>
        <p className="mt-1 text-sm text-ink-muted">
          Join a friend&apos;s room with a 6-letter code or customize a new live match below.
        </p>
      </div>

      {/* Top Row: Join by Code + Active Rooms */}
      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-3xl border-2 border-border-warm bg-card-paper p-5 shadow-[var(--shadow-card)]">
          <h2 className="flex items-center gap-2 text-base font-bold text-ink">
            <DoorOpen className="h-5 w-5 text-cobalt" />
            Join with Room Code
          </h2>
          <form onSubmit={(e) => void handleJoinByCode(e)} className="mt-3 flex gap-2">
            <input
              type="text"
              maxLength={6}
              value={joinCode}
              onChange={(e) => {
                setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z2-9]/g, ''));
                setJoinError(null);
              }}
              placeholder="ABC234"
              className="flex-1 rounded-xl border-2 border-border-warm bg-tabletop px-4 py-2.5 font-mono text-base font-bold tracking-widest text-ink uppercase outline-none focus:border-cobalt focus:bg-card-paper"
            />
            <button
              type="submit"
              disabled={joining || joinCode.length !== 6}
              className="inline-flex items-center gap-1.5 rounded-xl bg-cobalt px-5 py-2.5 text-xs font-bold text-white shadow-[var(--shadow-button-cobalt)] hover:bg-cobalt-dark disabled:opacity-50"
            >
              {joining && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Join
            </button>
          </form>
          {joinError && <p className="mt-2 text-xs font-semibold text-coral-dark">{joinError}</p>}
        </section>

        <section className="rounded-3xl border-2 border-border-warm bg-card-paper p-5 shadow-[var(--shadow-card)]">
          <h2 className="flex items-center gap-2 text-base font-bold text-ink">
            <Gamepad2 className="h-5 w-5 text-coral" />
            Your Open Rooms ({activeMatches.length})
          </h2>
          {activeMatches.length === 0 ? (
            <p className="mt-3 text-xs text-ink-muted">
              No active matches right now. Create one below or enter a room code.
            </p>
          ) : (
            <div className="mt-3 flex flex-wrap gap-2">
              {activeMatches.map((m) => (
                <Link
                  key={m.id}
                  to={`/room/${m.room_code}`}
                  className="inline-flex items-center gap-2 rounded-xl border border-border-warm bg-tabletop px-3 py-2 text-xs font-bold text-ink hover:border-coral"
                >
                  <span className="font-mono text-coral-dark">{m.room_code}</span>
                  <span className="rounded bg-card-paper px-1.5 py-0.5 text-[10px] uppercase text-ink-muted">
                    {m.status}
                  </span>
                  <span className="text-[11px] text-ink-muted">{m.card_count} cards</span>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-coral/30 bg-coral-soft px-4 py-3 text-xs font-semibold text-coral-dark">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Match Builder */}
      <div className="rounded-3xl border-2 border-border-warm bg-card-paper p-6 shadow-[var(--shadow-card)] space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-warm pb-4">
          <div>
            <h2 className="text-xl font-bold text-ink">Create a Custom Match</h2>
            <p className="text-xs text-ink-muted">
              Choose your deck or mix photos, pick board size &amp; rules, then open a live room.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setUploadOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border-2 border-border-warm bg-tabletop px-3.5 py-2 text-xs font-bold text-ink hover:bg-tabletop-deep"
          >
            <Upload className="h-3.5 w-3.5 text-cobalt" />
            Upload Photos
          </button>
        </div>

        {/* Step 1: Card Source */}
        <div className="space-y-3">
          <h3 className="text-sm font-bold text-ink">1. Choose Card Source</h3>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setSourceMode('board')}
              className={`inline-flex items-center gap-1.5 rounded-xl border-2 px-4 py-2 text-xs font-bold transition ${
                sourceMode === 'board'
                  ? 'border-cobalt bg-cobalt-soft text-cobalt-dark'
                  : 'border-border-warm bg-tabletop text-ink-muted hover:text-ink'
              }`}
            >
              <Layers className="h-4 w-4" />
              Saved Board ({boards.length})
            </button>
            <button
              type="button"
              onClick={() => setSourceMode('custom')}
              className={`inline-flex items-center gap-1.5 rounded-xl border-2 px-4 py-2 text-xs font-bold transition ${
                sourceMode === 'custom'
                  ? 'border-cobalt bg-cobalt-soft text-cobalt-dark'
                  : 'border-border-warm bg-tabletop text-ink-muted hover:text-ink'
              }`}
            >
              <Shuffle className="h-4 w-4" />
              Custom Mix (Library + Accessible Boards)
            </button>
          </div>

          {sourceMode === 'board' && (
            <div>
              {boards.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border-warm bg-tabletop p-5 text-xs text-ink-muted">
                  No saved boards yet. Switch to <strong>Custom Mix</strong> or{' '}
                  <Link to="/boards/new" className="font-bold text-cobalt underline">
                    create a saved board
                  </Link>
                  .
                </div>
              ) : (
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {boards.map((board) => {
                    const selected = selectedBoardId === board.id;
                    return (
                      <button
                        key={board.id}
                        type="button"
                        onClick={() => setSelectedBoardId(board.id)}
                        className={`flex items-center justify-between gap-2 rounded-2xl border-2 px-4 py-3 text-left transition ${
                          selected
                            ? 'border-cobalt bg-cobalt-soft'
                            : 'border-border-warm bg-tabletop hover:bg-tabletop-deep/60'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-ink">{board.title}</p>
                          <p className="text-[11px] text-ink-muted">
                            {board.cards.length} cards
                            {board.owner_id !== user?.id && board.owner_username
                              ? ` · @${board.owner_username}`
                              : ''}
                          </p>
                        </div>
                        {selected && <Check className="h-4 w-4 shrink-0 text-cobalt-dark" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Step 2: Board Size & Selection */}
        <div className="space-y-3 border-t border-border-warm pt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-ink">
              2. Board Size &amp; Cards ({chosenIds.length} selected of {activePool.length}{' '}
              available)
            </h3>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSelectionMode('random')}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  selectionMode === 'random'
                    ? 'bg-cobalt text-white'
                    : 'bg-tabletop text-ink-muted hover:text-ink'
                }`}
              >
                Random Subset
              </button>
              <button
                type="button"
                onClick={() => setSelectionMode('manual')}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  selectionMode === 'manual'
                    ? 'bg-cobalt text-white'
                    : 'bg-tabletop text-ink-muted hover:text-ink'
                }`}
              >
                Manual Cherry-Pick
              </button>
            </div>
          </div>

          {activePool.length < 4 ? (
            <div className="rounded-2xl border border-dashed border-coral/40 bg-coral-soft/50 p-5 text-xs font-semibold text-coral-dark">
              You need at least 4 images in the selected source to start a match (currently{' '}
              {activePool.length}). Upload a few more photos to your library!
            </div>
          ) : (
            <>
              {selectionMode === 'random' && (
                <div className="flex flex-wrap items-center gap-2">
                  {SIZE_PRESETS.map((preset) => {
                    const disabled = preset > activePool.length;
                    const active = effectiveSize === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        disabled={disabled}
                        onClick={() => setDesiredCount(preset)}
                        className={`rounded-xl border-2 px-3.5 py-1.5 text-xs font-bold transition disabled:opacity-35 ${
                          active
                            ? 'border-coral bg-coral-soft text-coral-dark'
                            : 'border-border-warm bg-tabletop text-ink hover:bg-tabletop-deep'
                        }`}
                      >
                        {preset} cards
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => setDesiredCount(activePool.length)}
                    className={`rounded-xl border-2 px-3.5 py-1.5 text-xs font-bold transition ${
                      effectiveSize === activePool.length && !SIZE_PRESETS.includes(activePool.length)
                        ? 'border-coral bg-coral-soft text-coral-dark'
                        : 'border-border-warm bg-tabletop text-ink hover:bg-tabletop-deep'
                    }`}
                  >
                    All ({activePool.length})
                  </button>

                  <label className="inline-flex items-center gap-1.5 rounded-xl border-2 border-border-warm bg-tabletop px-3 py-1 text-xs font-bold text-ink">
                    <span>Custom:</span>
                    <input
                      type="number"
                      min={4}
                      max={activePool.length}
                      value={desiredCount}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (!Number.isNaN(val)) {
                          setDesiredCount(Math.max(4, Math.min(activePool.length, val)));
                        }
                      }}
                      className="w-14 rounded-lg bg-card-paper px-2 py-0.5 text-center font-bold text-ink outline-none"
                    />
                  </label>

                  <button
                    type="button"
                    onClick={handleReshuffle}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-border-warm bg-card-paper px-3 py-1.5 text-xs font-bold text-cobalt-dark hover:bg-cobalt-soft"
                  >
                    <Dices className="h-3.5 w-3.5" />
                    Reshuffle
                  </button>
                </div>
              )}

              {/* Card Grid Preview / Manual Picker */}
              <div className="grid max-h-72 grid-cols-3 gap-2.5 overflow-y-auto rounded-2xl border border-border-warm bg-tabletop p-3 sm:grid-cols-5 md:grid-cols-6">
                {activePool.map((img) => {
                  const isPicked = chosenSet.has(img.id);
                  const url = urls[img.storage_path];

                  return (
                    <button
                      key={img.id}
                      type="button"
                      disabled={selectionMode === 'random'}
                      onClick={() => handleToggleManualCard(img.id)}
                      className={`overflow-hidden rounded-xl border-2 text-left transition ${
                        isPicked
                          ? 'border-cobalt bg-card-paper ring-1 ring-cobalt/30'
                          : 'border-transparent bg-card-paper/60 opacity-45 hover:opacity-80'
                      } ${selectionMode === 'random' ? 'cursor-default' : 'cursor-pointer'}`}
                    >
                      <div className="relative aspect-square bg-tabletop-deep">
                        {url && (
                          <img
                            src={url}
                            alt={img.label}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        )}
                        {isPicked && (
                          <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-cobalt text-white">
                            <Check className="h-3 w-3" />
                          </span>
                        )}
                      </div>
                      <p className="truncate px-1.5 py-1 text-[11px] font-bold text-ink">
                        {img.label}
                      </p>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Step 3: Match Rules */}
        <div className="grid gap-4 border-t border-border-warm pt-5 md:grid-cols-3">
          <RuleGroup title="Game Mode">
            <RuleButton
              active={gameMode === 'structured'}
              onClick={() => setGameMode('structured')}
              icon={<MessageSquare className="h-4 w-4" />}
              label="Structured Q&A"
              detail="Turn-based Ask → Yes/No → Flip"
            />
            <RuleButton
              active={gameMode === 'freeplay'}
              onClick={() => setGameMode('freeplay')}
              icon={<Mic className="h-4 w-4" />}
              label="Free Play / Voice"
              detail="Talk out loud & flip freely"
            />
          </RuleGroup>

          <RuleGroup title="Secret Card">
            <RuleButton
              active={secretSelection === 'random'}
              onClick={() => setSecretSelection('random')}
              label="Random Assignment"
              detail="Server assigns secret cards"
            />
            <RuleButton
              active={secretSelection === 'pick'}
              onClick={() => setSecretSelection('pick')}
              label="Pick Your Own"
              detail="Each player picks before starting"
            />
          </RuleGroup>

          <RuleGroup title="Wrong Final Guess">
            <RuleButton
              active={wrongGuessRule === 'sudden_death'}
              onClick={() => setWrongGuessRule('sudden_death')}
              label="Sudden Death"
              detail="Classic: wrong guess loses round"
            />
            <RuleButton
              active={wrongGuessRule === 'forgiving'}
              onClick={() => setWrongGuessRule('forgiving')}
              label="Forgiving"
              detail="Flips that card down & passes turn"
            />
          </RuleGroup>
        </div>

        {/* Step 4: Optional Invite + Create Button */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border-warm pt-5">
          <div className="flex flex-wrap items-center gap-2">
            <UserPlus className="h-4 w-4 text-ink-muted" />
            <label htmlFor="auto-invite-friend" className="text-xs font-bold text-ink">
              Auto-invite friend:
            </label>
            <select
              id="auto-invite-friend"
              value={inviteFriendId}
              onChange={(e) => setInviteFriendId(e.target.value)}
              className="rounded-xl border-2 border-border-warm bg-tabletop px-3 py-1.5 text-xs font-semibold text-ink outline-none focus:border-cobalt"
            >
              <option value="">None (invite inside lobby or share code)</option>
              {friends.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.display_name ? `${f.display_name} (@${f.username})` : `@${f.username}`}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            disabled={creating || chosenIds.length < 4}
            onClick={() => void handleCreateMatch()}
            className="inline-flex items-center gap-2 rounded-xl bg-coral px-6 py-3 text-sm font-bold text-white shadow-[var(--shadow-button-coral)] transition hover:bg-coral-dark disabled:opacity-50"
          >
            {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            Create Live Room ({chosenIds.length} cards)
          </button>
        </div>
      </div>

      <ImageUploadModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploaded={(created) => {
          const added: PoolImage[] = created.map((c) => ({
            id: c.id,
            label: c.label,
            storage_path: c.storage_path,
            source: 'My Library',
          }));
          setMyLibrary((prev) => [...added, ...prev]);
          setSourceMode('custom');
        }}
      />
    </div>
  );
}

function RuleGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <p className="text-xs font-bold uppercase tracking-wide text-ink-muted">{title}</p>
      <div className="space-y-2">{children}</div>
    </div>
  );
}

function RuleButton({
  active,
  onClick,
  icon,
  label,
  detail,
}: {
  active: boolean;
  onClick: () => void;
  icon?: React.ReactNode;
  label: string;
  detail: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full items-start gap-2.5 rounded-xl border-2 px-3.5 py-2.5 text-left transition ${
        active
          ? 'border-cobalt bg-cobalt-soft'
          : 'border-border-warm bg-tabletop hover:bg-tabletop-deep/60'
      }`}
    >
      {icon && <div className={`mt-0.5 ${active ? 'text-cobalt-dark' : 'text-ink-muted'}`}>{icon}</div>}
      <div>
        <p className="text-xs font-bold text-ink">{label}</p>
        <p className="text-[11px] text-ink-muted">{detail}</p>
      </div>
    </button>
  );
}
