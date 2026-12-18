import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  Dices,
  Layers,
  Loader2,
  MessageSquare,
  Mic,
  Play,
  Shuffle,
  SlidersHorizontal,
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

type WizardStep = 1 | 2 | 3;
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

export default function CreateMatchWizardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const initialBoardParam = searchParams.get('board');
  const initialInviteParam = searchParams.get('invite');

  const [step, setStep] = useState<WizardStep>(1);
  const [boards, setBoards] = useState<AccessibleBoard[]>([]);
  const [myLibrary, setMyLibrary] = useState<PoolImage[]>([]);
  const [friends, setFriends] = useState<FriendSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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
  const [allowFreeTextAnswers, setAllowFreeTextAnswers] = useState(false);
  const [seriesBestOf, setSeriesBestOf] = useState<number | null>(null);
  const [twistsOpen, setTwistsOpen] = useState(false);
  const [hideCardNames, setHideCardNames] = useState(false);
  const [questionLimit, setQuestionLimit] = useState<number | null>(null);
  const [turnTimerSeconds, setTurnTimerSeconds] = useState<number | null>(null);
  const [turnTimerAction, setTurnTimerAction] = useState<'soft' | 'auto_pass' | 'forfeit'>('soft');
  const [secretCount, setSecretCount] = useState<1 | 2>(1);
  const [doubleSecretGuessMode, setDoubleSecretGuessMode] = useState<
    'one_by_one' | 'bonus_turn' | 'both_at_once'
  >('one_by_one');
  const [inviteFriendId, setInviteFriendId] = useState<string>(initialInviteParam ?? '');

  const [creating, setCreating] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);

  const loadAll = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);

    const [boardsRes, imagesRes, friendsRes] = await Promise.all([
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
      .map((row) =>
        (row.requester_id === user.id ? row.addressee : row.requester) as FriendSummary | null
      )
      .filter((f): f is FriendSummary => Boolean(f));
    setFriends(mappedFriends);

    if (initialBoardParam) {
      const found = mappedBoards.find((b) => b.id === Number(initialBoardParam));
      if (found) {
        setSourceMode('board');
        setSelectedBoardId(found.id);
        setStep(2);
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

    const seen = new Map<number, PoolImage>();
    for (const img of myLibrary) seen.set(img.id, img);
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
        return valid.length > 0 ? valid : poolIds.slice(0, clampedTarget);
      });
    }
  }, [activePool, selectionMode, desiredCount, poolById]);

  const storagePaths = useMemo(() => activePool.map((p) => p.storage_path), [activePool]);
  const { urls } = useSignedImageUrls(storagePaths);
  const chosenSet = useMemo(() => new Set(chosenIds), [chosenIds]);

  const handleReshuffle = () => {
    const poolIds = activePool.map((p) => p.id);
    const clampedTarget = Math.min(Math.max(4, desiredCount), activePool.length);
    setChosenIds(pickRandomIds(poolIds, clampedTarget));
  };

  const handleToggleManualCard = (id: number) => {
    setChosenIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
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
      const { data: roomCode, error: codeErr } = await supabase.rpc('generate_room_code');
      if (codeErr || !roomCode) {
        throw new Error(codeErr?.message ?? 'Could not generate room code.');
      }

      const selectedBoard =
        sourceMode === 'board' ? boards.find((b) => b.id === selectedBoardId) ?? null : null;

      const { data: match, error: matchErr } = await supabase
        .from('matches')
        .insert({
          room_code: roomCode,
          host_id: user.id,
          status: 'lobby',
          game_mode: gameMode,
          secret_selection: secretSelection,
          wrong_guess_rule: wrongGuessRule,
          allow_free_text_answers: allowFreeTextAnswers,
          series_best_of: seriesBestOf,
          hide_card_names: hideCardNames,
          question_limit: gameMode === 'structured' ? questionLimit : null,
          turn_timer_seconds: gameMode === 'structured' ? turnTimerSeconds : null,
          turn_timer_action: turnTimerAction,
          secret_count: secretCount,
          double_secret_guess_mode: doubleSecretGuessMode,
          source_board_id: selectedBoard?.id ?? null,
          board_title_snapshot: selectedBoard?.title ?? null,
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
  const canContinueStep1 = activePool.length >= 4;
  const canContinueStep2 = chosenIds.length >= 4;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {/* Header + Back */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            to="/play"
            className="rounded-xl border border-border-warm bg-card-paper p-2 text-ink-muted transition hover:text-ink"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <h1 className="text-2xl font-extrabold text-ink sm:text-3xl">Host a Match</h1>
            <p className="text-xs text-ink-muted">Step {step} of 3</p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setUploadOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-border-warm bg-card-paper px-3 py-2 text-xs font-bold text-ink hover:bg-tabletop-deep"
        >
          <Upload className="h-3.5 w-3.5 text-cobalt" />
          Upload Photos
        </button>
      </div>

      {/* Stepper Progress */}
      <div className="wg-card grid grid-cols-3 gap-1.5 p-1.5">
        {(
          [
            { id: 1, label: '1. Deck' },
            { id: 2, label: '2. Cards' },
            { id: 3, label: '3. Rules' },
          ] as const
        ).map((item) => {
          const isCurrent = step === item.id;
          const isDone = step > item.id;
          const clickable = item.id === 1 || (item.id === 2 && canContinueStep1) || (item.id === 3 && canContinueStep2);

          return (
            <button
              key={item.id}
              type="button"
              disabled={!clickable}
              onClick={() => clickable && setStep(item.id)}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-bold transition disabled:opacity-40 sm:text-sm ${
                isCurrent
                  ? 'bg-coral text-white'
                  : isDone
                    ? 'bg-sage-soft text-sage'
                    : 'text-ink-muted hover:bg-tabletop'
              }`}
            >
              {isDone && <Check className="h-3.5 w-3.5" />}
              {item.label}
            </button>
          );
        })}
      </div>

      {error && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-coral/35 bg-coral-soft px-4 py-3 text-xs font-semibold text-coral-dark">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* STEP 1: CHOOSE DECK / SOURCE */}
      {step === 1 && (
        <section key="step-1" className="wg-surface wg-turn-sweep space-y-5 p-6">
          <div>
            <h2 className="text-lg font-bold text-ink">Choose your card source</h2>
            <p className="text-xs text-ink-muted">
              Play with a saved board or mix photos freely from your library.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setSourceMode('board')}
              className={`flex items-center justify-center gap-2 rounded-xl border-2 px-4 py-3 text-xs font-bold transition ${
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
              className={`flex items-center justify-center gap-2 rounded-xl border-2 px-4 py-3 text-xs font-bold transition ${
                sourceMode === 'custom'
                  ? 'border-cobalt bg-cobalt-soft text-cobalt-dark'
                  : 'border-border-warm bg-tabletop text-ink-muted hover:text-ink'
              }`}
            >
              <Shuffle className="h-4 w-4" />
              Custom Mix
            </button>
          </div>

          {sourceMode === 'board' ? (
            boards.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border-warm bg-tabletop p-6 text-center text-xs text-ink-muted">
                No saved boards yet. Switch to <strong>Custom Mix</strong> or{' '}
                <Link to="/boards/new" className="font-bold text-cobalt underline">
                  create a board
                </Link>
                .
              </div>
            ) : (
              <div className="grid gap-2.5 sm:grid-cols-2">
                {boards.map((board) => {
                  const selected = selectedBoardId === board.id;
                  return (
                    <button
                      key={board.id}
                      type="button"
                      onClick={() => setSelectedBoardId(board.id)}
                      className={`flex items-center justify-between gap-2 rounded-2xl border-2 px-4 py-3.5 text-left transition ${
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
            )
          ) : (
            <div className="rounded-2xl border border-border-warm bg-tabletop p-4 text-xs text-ink-muted">
              <strong className="text-ink">{activePool.length} photos available</strong> across your
              library and accessible boards. You&apos;ll choose board size &amp; cards in the next
              step.
            </div>
          )}

          {!canContinueStep1 && (
            <div className="rounded-2xl border border-coral/35 bg-coral-soft px-4 py-3 text-xs font-semibold text-coral-dark">
              Need at least 4 photos in this source to start a match (currently {activePool.length}).
              Use <strong>Upload Photos</strong> above!
            </div>
          )}
        </section>
      )}

      {/* STEP 2: BOARD SIZE & CARD SELECTION */}
      {step === 2 && (
        <section key="step-2" className="wg-surface wg-turn-sweep space-y-5 p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-ink">
                Size &amp; Cards ({chosenIds.length} / {activePool.length})
              </h2>
              <p className="text-xs text-ink-muted">Pick a random subset or cherry-pick manually.</p>
            </div>

            <div className="flex items-center gap-1 rounded-xl border border-border-warm bg-tabletop p-1">
              <button
                type="button"
                onClick={() => setSelectionMode('random')}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  selectionMode === 'random' ? 'bg-cobalt text-white' : 'text-ink-muted hover:text-ink'
                }`}
              >
                Random
              </button>
              <button
                type="button"
                onClick={() => setSelectionMode('manual')}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  selectionMode === 'manual' ? 'bg-cobalt text-white' : 'text-ink-muted hover:text-ink'
                }`}
              >
                Cherry-Pick
              </button>
            </div>
          </div>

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
                        : 'border-border-warm bg-tabletop text-ink'
                    }`}
                  >
                    {preset}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => setDesiredCount(activePool.length)}
                className={`rounded-xl border-2 px-3.5 py-1.5 text-xs font-bold transition ${
                  effectiveSize === activePool.length && !SIZE_PRESETS.includes(activePool.length)
                    ? 'border-coral bg-coral-soft text-coral-dark'
                    : 'border-border-warm bg-tabletop text-ink'
                }`}
              >
                All ({activePool.length})
              </button>

              <label className="inline-flex items-center gap-1.5 rounded-xl border border-border-warm bg-tabletop px-2.5 py-1 text-xs font-bold text-ink">
                <span>Custom</span>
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
                  className="w-12 rounded-lg bg-card-paper px-1.5 py-0.5 text-center font-bold text-ink outline-none"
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

          <div className="grid max-h-80 grid-cols-3 gap-2.5 overflow-y-auto rounded-2xl border border-border-warm bg-tabletop p-3 sm:grid-cols-5">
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
                      ? 'border-cobalt bg-card-paper'
                      : 'border-transparent bg-card-paper/50 opacity-40 hover:opacity-80'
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
                  <p className="truncate px-1.5 py-1 text-[11px] font-bold text-ink">{img.label}</p>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* STEP 3: MATCH RULES & OPTIONAL INVITE */}
      {step === 3 && (
        <section key="step-3" className="wg-surface wg-turn-sweep space-y-5 p-6">
          <div>
            <h2 className="text-lg font-bold text-ink">Match Rules</h2>
            <p className="text-xs text-ink-muted">
              You can still tweak any rule live inside the lobby before starting.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <RuleGroup title="Game Mode">
              <RuleButton
                active={gameMode === 'structured'}
                onClick={() => setGameMode('structured')}
                icon={<MessageSquare className="h-4 w-4" />}
                label="Structured Q&A"
                detail="Turn-based Ask → Yes/No"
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
                label="Random"
                detail="Assigned automatically"
              />
              <RuleButton
                active={secretSelection === 'pick'}
                onClick={() => setSecretSelection('pick')}
                label="Pick Your Own"
                detail="Choose before round starts"
              />
            </RuleGroup>

            <RuleGroup title="Wrong Guess">
              <RuleButton
                active={wrongGuessRule === 'sudden_death'}
                onClick={() => setWrongGuessRule('sudden_death')}
                label="Sudden Death"
                detail="Wrong guess loses round"
              />
              <RuleButton
                active={wrongGuessRule === 'forgiving'}
                onClick={() => setWrongGuessRule('forgiving')}
                label="Forgiving"
                detail="Flips card down & passes"
              />
            </RuleGroup>
          </div>

          {gameMode === 'structured' && (
            <div className="border-t border-border-warm pt-4">
              <RuleGroup title="Answer Format (can also toggle mid-game)">
                <div className="grid gap-2 sm:grid-cols-2">
                  <RuleButton
                    active={!allowFreeTextAnswers}
                    onClick={() => setAllowFreeTextAnswers(false)}
                    label="Yes / No Only"
                    detail="Classic strict Yes or No replies"
                  />
                  <RuleButton
                    active={allowFreeTextAnswers}
                    onClick={() => setAllowFreeTextAnswers(true)}
                    label="Yes / No + Free Text"
                    detail="Responder can also type custom answers"
                  />
                </div>
              </RuleGroup>
            </div>
          )}

          <div className="border-t border-border-warm pt-4">
            <RuleGroup title="Match Series (Rematches always track session score)">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {(
                  [
                    { value: null, label: 'Open Session', detail: 'Rematch freely' },
                    { value: 3, label: 'Best of 3', detail: 'First to 2' },
                    { value: 5, label: 'Best of 5', detail: 'First to 3' },
                    { value: 7, label: 'Best of 7', detail: 'First to 4' },
                  ] as const
                ).map((opt) => (
                  <RuleButton
                    key={String(opt.value)}
                    active={seriesBestOf === opt.value}
                    onClick={() => setSeriesBestOf(opt.value)}
                    label={opt.label}
                    detail={opt.detail}
                  />
                ))}
              </div>
            </RuleGroup>
          </div>

          {/* Collapsible Progressive-Disclosure Twist Rules */}
          <div className="overflow-hidden rounded-sm border border-border-warm bg-tabletop/50">
            <button
              type="button"
              onClick={() => setTwistsOpen((v) => !v)}
              aria-expanded={twistsOpen}
              className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left transition hover:bg-tabletop"
            >
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-cobalt" />
                <span className="text-xs font-bold uppercase tracking-wider text-ink">
                  Advanced / Twist Rules
                </span>
                {(() => {
                  const activeCount =
                    (hideCardNames ? 1 : 0) +
                    (gameMode === 'structured' && questionLimit ? 1 : 0) +
                    (gameMode === 'structured' && turnTimerSeconds ? 1 : 0) +
                    (secretCount === 2 ? 1 : 0);
                  return (
                    <span
                      className={`rounded-sm px-2 py-0.5 font-mono text-[10px] font-bold ${
                        activeCount > 0
                          ? 'bg-cobalt-soft text-cobalt-dark'
                          : 'bg-card-paper text-ink-muted'
                      }`}
                    >
                      {activeCount > 0 ? `${activeCount} active` : 'Classic default'}
                    </span>
                  );
                })()}
              </div>
              <ChevronDown
                className={`h-4 w-4 text-ink-muted transition-transform duration-200 ${
                  twistsOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            <div className="wg-accordion" data-open={twistsOpen ? 'true' : 'false'}>
              <div>
                <div className="space-y-4 border-t border-border-warm p-4">
                  {/* No-Names Mode */}
                  <RuleGroup title="No-Names Mode (Visual Clues Only)">
                    <div className="grid grid-cols-2 gap-2">
                      <RuleButton
                        active={!hideCardNames}
                        onClick={() => setHideCardNames(false)}
                        label="Show Names"
                        detail="Classic labels visible"
                      />
                      <RuleButton
                        active={hideCardNames}
                        onClick={() => setHideCardNames(true)}
                        label="Hide Names"
                        detail="Photos only until Game Over"
                      />
                    </div>
                  </RuleGroup>

                  {/* Double Secret Mode + Nested Guess Rule */}
                  <div className="space-y-2.5 border-t border-border-warm pt-3">
                    <RuleGroup title="Secret Cards Per Player">
                      <div className="grid grid-cols-2 gap-2">
                        <RuleButton
                          active={secretCount === 1}
                          onClick={() => setSecretCount(1)}
                          label="Classic (1 Secret)"
                          detail="Standard 1 secret character"
                        />
                        <RuleButton
                          active={secretCount === 2}
                          onClick={() => setSecretCount(2)}
                          label="Double Secret (2)"
                          detail="Deduce both of their cards"
                        />
                      </div>
                    </RuleGroup>

                    {secretCount === 2 && (
                      <div className="rounded-sm border border-cobalt/35 bg-cobalt-soft/25 p-3">
                        <RuleGroup title="Double Secret Guess Mode">
                          <div className="grid gap-2 sm:grid-cols-3">
                            <RuleButton
                              active={doubleSecretGuessMode === 'one_by_one'}
                              onClick={() => setDoubleSecretGuessMode('one_by_one')}
                              label="One by One"
                              detail="Find 1, pass turn; find 2nd to win"
                            />
                            <RuleButton
                              active={doubleSecretGuessMode === 'bonus_turn'}
                              onClick={() => setDoubleSecretGuessMode('bonus_turn')}
                              label="Bonus Turn"
                              detail="Find 1 and immediately go again"
                            />
                            <RuleButton
                              active={doubleSecretGuessMode === 'both_at_once'}
                              onClick={() => setDoubleSecretGuessMode('both_at_once')}
                              label="Both at Once"
                              detail="Pick 2 cards together to win"
                            />
                          </div>
                        </RuleGroup>
                      </div>
                    )}
                  </div>

                  {/* Question Limit + Turn Timer (Structured Mode) */}
                  {gameMode === 'structured' && (
                    <>
                      <div className="border-t border-border-warm pt-3">
                        <RuleGroup title="Question Limit (Per Player)">
                          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                            {(
                              [
                                { value: null, label: 'Unlimited' },
                                { value: 3, label: '3 Qs' },
                                { value: 5, label: '5 Qs' },
                                { value: 7, label: '7 Qs' },
                                { value: 10, label: '10 Qs' },
                              ] as const
                            ).map((opt) => (
                              <button
                                key={String(opt.value)}
                                type="button"
                                onClick={() => setQuestionLimit(opt.value)}
                                className={`rounded-sm border-2 px-2 py-2 text-center text-xs font-bold transition ${
                                  questionLimit === opt.value
                                    ? 'border-cobalt bg-cobalt-soft text-cobalt-dark'
                                    : 'border-border-warm bg-card-paper text-ink-muted hover:text-ink'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </RuleGroup>
                      </div>

                      <div className="space-y-2.5 border-t border-border-warm pt-3">
                        <RuleGroup title="Turn Timer">
                          <div className="grid grid-cols-4 gap-2">
                            {(
                              [
                                { value: null, label: 'Off' },
                                { value: 30, label: '30s' },
                                { value: 60, label: '60s' },
                                { value: 90, label: '90s' },
                              ] as const
                            ).map((opt) => (
                              <button
                                key={String(opt.value)}
                                type="button"
                                onClick={() => setTurnTimerSeconds(opt.value)}
                                className={`rounded-sm border-2 px-2 py-2 text-center font-mono text-xs font-bold transition ${
                                  turnTimerSeconds === opt.value
                                    ? 'border-cobalt bg-cobalt-soft text-cobalt-dark'
                                    : 'border-border-warm bg-card-paper text-ink-muted hover:text-ink'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </RuleGroup>

                        {turnTimerSeconds !== null && (
                          <div className="rounded-sm border border-cobalt/35 bg-cobalt-soft/25 p-3">
                            <RuleGroup title="When Turn Timer Hits 0">
                              <div className="grid gap-2 sm:grid-cols-3">
                                <RuleButton
                                  active={turnTimerAction === 'soft'}
                                  onClick={() => setTurnTimerAction('soft')}
                                  label="Soft Visual"
                                  detail="Turns red & buzzes, no penalty"
                                />
                                <RuleButton
                                  active={turnTimerAction === 'auto_pass'}
                                  onClick={() => setTurnTimerAction('auto_pass')}
                                  label="Auto-Pass"
                                  detail="Passes turn automatically"
                                />
                                <RuleButton
                                  active={turnTimerAction === 'forfeit'}
                                  onClick={() => setTurnTimerAction('forfeit')}
                                  label="Forfeit Round"
                                  detail="Timeout loses the round"
                                />
                              </div>
                            </RuleGroup>
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>

          {friends.length > 0 && (
            <div className="flex flex-wrap items-center gap-2.5 border-t border-border-warm pt-4">
              <UserPlus className="h-4 w-4 text-ink-muted" />
              <label htmlFor="wizard-invite" className="text-xs font-bold text-ink">
                Auto-invite friend:
              </label>
              <select
                id="wizard-invite"
                value={inviteFriendId}
                onChange={(e) => setInviteFriendId(e.target.value)}
                className="flex-1 min-w-[200px] rounded-xl border-2 border-border-warm bg-tabletop px-3 py-2 text-xs font-semibold text-ink outline-none focus:border-cobalt"
              >
                <option value="">None (share room code or invite in lobby)</option>
                {friends.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.display_name ? `${f.display_name} (@${f.username})` : `@${f.username}`}
                  </option>
                ))}
              </select>
            </div>
          )}
        </section>
      )}

      {/* Clean Wizard Footer Controls */}
      <div className="flex items-center justify-between gap-3">
        {step > 1 ? (
          <button
            type="button"
            onClick={() => setStep((s) => (s - 1) as WizardStep)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border-warm bg-card-paper px-4 py-2.5 text-xs font-bold text-ink hover:bg-tabletop-deep"
          >
            <ArrowLeft className="h-4 w-4" />
            Back
          </button>
        ) : (
          <div />
        )}

        {step < 3 ? (
          <button
            type="button"
            disabled={(step === 1 && !canContinueStep1) || (step === 2 && !canContinueStep2)}
            onClick={() => setStep((s) => (s + 1) as WizardStep)}
            className="wg-btn-primary inline-flex items-center gap-1.5 rounded-xl px-6 py-2.5 text-sm font-bold disabled:opacity-45"
          >
            Next
            <ArrowRight className="h-4 w-4" />
          </button>
        ) : (
          <button
            type="button"
            disabled={creating || chosenIds.length < 4}
            onClick={() => void handleCreateMatch()}
            className="wg-btn-primary inline-flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-bold disabled:opacity-45"
          >
            {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            Create Live Room ({chosenIds.length} cards)
          </button>
        )}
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
      <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">{title}</p>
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
      className={`flex w-full items-start gap-2.5 rounded-xl border-2 px-3 py-2.5 text-left transition ${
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
