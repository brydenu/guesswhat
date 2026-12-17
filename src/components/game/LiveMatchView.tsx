import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  Flag,
  HelpCircle,
  Loader2,
  MessageSquare,
  Mic,
  RotateCcw,
  Send,
  Target,
  ThumbsDown,
  ThumbsUp,
  Trophy,
  WifiOff,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import type { Tables } from '../../types/database';
import FlipCard from './FlipCard';
import GameOverModal from './GameOverModal';
import GuessModal from './GuessModal';
import OpponentMiniBoard from './OpponentMiniBoard';
import SecretPickView from './SecretPickView';

type MatchRow = Tables<'matches'>;
type MatchCardRow = Tables<'match_cards'>;
type MatchEventRow = Tables<'match_events'>;

interface SeatProfile {
  id: string;
  username: string | null;
  display_name: string | null;
  avatar_path: string | null;
}

interface LiveMatchViewProps {
  match: MatchRow;
  cards: MatchCardRow[];
  urls: Record<string, string>;
  currentUserId: string;
  hostProfile: SeatProfile | null;
  guestProfile: SeatProfile | null;
  onlineUserIds: Set<string>;
  onMatchUpdated: (updated: MatchRow) => void;
}

export default function LiveMatchView({
  match,
  cards,
  urls,
  currentUserId,
  hostProfile,
  guestProfile,
  onlineUserIds,
  onMatchUpdated,
}: LiveMatchViewProps) {
  const navigate = useNavigate();
  const eventsEndRef = useRef<HTMLDivElement>(null);

  const isHost = match.host_id === currentUserId;
  const myAccent: 'coral' | 'cobalt' = isHost ? 'coral' : 'cobalt';
  const opponentAccent: 'coral' | 'cobalt' = isHost ? 'cobalt' : 'coral';
  const opponentId = isHost ? match.guest_id : match.host_id;
  const myProfile = isHost ? hostProfile : guestProfile;
  const opponentProfile = isHost ? guestProfile : hostProfile;
  const myName = myProfile?.display_name || (myProfile?.username ? `@${myProfile.username}` : 'You');
  const opponentName =
    opponentProfile?.display_name ||
    (opponentProfile?.username ? `@${opponentProfile.username}` : 'Opponent');
  const opponentOnline = opponentId ? onlineUserIds.has(opponentId) : false;

  // Player state (strictly own flipped cards, persisted across page refreshes)
  const [flippedIds, setFlippedIds] = useState<number[]>([]);
  const [mySecretCardId, setMySecretCardId] = useState<number | null>(null);
  const [opponentSecretCardId, setOpponentSecretCardId] = useState<number | null>(null);
  const [hideSecret, setHideSecret] = useState(false);

  // Events & Q&A / Chat
  const [events, setEvents] = useState<MatchEventRow[]>([]);
  const [questionText, setQuestionText] = useState('');
  const [chatText, setChatText] = useState('');
  const [submittingAction, setSubmittingAction] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);

  // Modals & Rematch
  const [guessModalOpen, setGuessModalOpen] = useState(false);
  const [showGameOverModal, setShowGameOverModal] = useState(true);
  const [rematchReadyCode, setRematchReadyCode] = useState<string | null>(null);
  const [creatingRematch, setCreatingRematch] = useState(false);
  const [onlyStandingFilter, setOnlyStandingFilter] = useState(false);

  const cardsById = useMemo(() => {
    const map = new Map<number, MatchCardRow>();
    for (const c of cards) map.set(c.id, c);
    return map;
  }, [cards]);

  const flippedSet = useMemo(() => new Set(flippedIds), [flippedIds]);

  // Initial load: player flipped state, own secret, events
  const loadActiveState = useCallback(async () => {
    const [stateRes, secretsRes, eventsRes] = await Promise.all([
      supabase
        .from('match_player_state')
        .select('flipped_card_ids')
        .eq('match_id', match.id)
        .eq('user_id', currentUserId)
        .maybeSingle(),
      supabase.from('match_secrets').select('user_id, secret_match_card_id').eq('match_id', match.id),
      supabase
        .from('match_events')
        .select('*')
        .eq('match_id', match.id)
        .order('created_at', { ascending: true }),
    ]);

    if (stateRes.data) {
      setFlippedIds(stateRes.data.flipped_card_ids ?? []);
    }

    if (secretsRes.data) {
      const mine = secretsRes.data.find((s) => s.user_id === currentUserId);
      if (mine) setMySecretCardId(mine.secret_match_card_id);

      // Opponent secret row is ONLY returned by RLS once match.status === 'finished'
      const theirs = secretsRes.data.find((s) => s.user_id !== currentUserId);
      if (theirs) setOpponentSecretCardId(theirs.secret_match_card_id);
    }

    if (eventsRes.data) {
      setEvents(eventsRes.data);
    }
  }, [match.id, currentUserId]);

  useEffect(() => {
    void loadActiveState();
  }, [loadActiveState, match.status]);

  // Subscribe to match_events in real time
  useEffect(() => {
    const channel = supabase
      .channel(`match-events:${match.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'match_events',
          filter: `match_id=eq.${match.id}`,
        },
        (payload) => {
          const nextEvent = payload.new as MatchEventRow;
          setEvents((prev) => (prev.some((e) => e.id === nextEvent.id) ? prev : [...prev, nextEvent]));
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [match.id]);

  // Auto-scroll Q&A feed on new events
  useEffect(() => {
    eventsEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [events.length]);

  // If opponent creates a rematch first, resolve its room code so the button says "Join Rematch Now"
  useEffect(() => {
    if (!match.rematch_match_id) return;
    let active = true;
    async function lookupRematch() {
      const { data } = await supabase
        .from('matches')
        .select('room_code')
        .eq('id', match.rematch_match_id!)
        .maybeSingle();
      if (active && data?.room_code) {
        setRematchReadyCode(data.room_code);
      }
    }
    void lookupRematch();
    return () => {
      active = false;
    };
  }, [match.rematch_match_id]);

  // Persist card flips immediately to match_player_state (trigger syncs remaining_count to matches)
  const persistFlips = async (nextIds: number[]) => {
    setFlippedIds(nextIds);
    const { error } = await supabase
      .from('match_player_state')
      .update({ flipped_card_ids: nextIds })
      .eq('match_id', match.id)
      .eq('user_id', currentUserId);

    if (error) {
      setActionError(error.message);
    }
  };

  const handleToggleCard = (cardId: number) => {
    if (match.status !== 'playing') return;
    const nextIds = flippedSet.has(cardId)
      ? flippedIds.filter((id) => id !== cardId)
      : [...flippedIds, cardId];
    void persistFlips(nextIds);
  };

  const handleResetAllFlips = () => {
    if (match.status !== 'playing' || flippedIds.length === 0) return;
    void persistFlips([]);
  };

  // Structured Q&A actions
  const handleAskQuestion = async (e: FormEvent) => {
    e.preventDefault();
    const clean = questionText.trim();
    if (!clean) return;
    setSubmittingAction(true);
    setActionError(null);
    const { data, error } = await supabase.rpc('ask_question', {
      p_match_id: match.id,
      p_question: clean,
    });
    if (error) {
      setActionError(error.message);
    } else {
      setQuestionText('');
      if (data) onMatchUpdated(data);
    }
    setSubmittingAction(false);
  };

  const handleAnswerQuestion = async (answer: 'yes' | 'no') => {
    setSubmittingAction(true);
    setActionError(null);
    const { data, error } = await supabase.rpc('answer_question', {
      p_match_id: match.id,
      p_answer: answer,
    });
    if (error) {
      setActionError(error.message);
    } else if (data) {
      onMatchUpdated(data);
    }
    setSubmittingAction(false);
  };

  const handleEndTurn = async () => {
    setSubmittingAction(true);
    setActionError(null);
    const { data, error } = await supabase.rpc('end_turn', { p_match_id: match.id });
    if (error) {
      setActionError(error.message);
    } else if (data) {
      onMatchUpdated(data);
    }
    setSubmittingAction(false);
  };

  // Optional Free Play chat
  const handleSendChat = async (e: FormEvent) => {
    e.preventDefault();
    const clean = chatText.trim();
    if (!clean) return;
    setChatText('');
    const { error } = await supabase.from('match_events').insert({
      match_id: match.id,
      actor_id: currentUserId,
      event_type: 'chat',
      payload: { text: clean.slice(0, 240) },
    });
    if (error) {
      setActionError(error.message);
    }
  };

  // Server-validated Final Guess
  const handleConfirmGuess = async (cardId: number) => {
    setSubmittingAction(true);
    setActionError(null);
    setFeedbackBanner(null);

    const { data, error } = await supabase.rpc('submit_guess', {
      p_match_id: match.id,
      p_guessed_match_card_id: cardId,
    });

    if (error) {
      setActionError(error.message);
      setSubmittingAction(false);
      return;
    }

    const result = data as {
      correct?: boolean;
      match_finished?: boolean;
      winner_id?: string | null;
      win_reason?: string | null;
    } | null;

    setGuessModalOpen(false);

    if (result && !result.correct && !result.match_finished) {
      // Forgiving rule: server already flipped down cardId and passed turn
      const guessedCard = cardsById.get(cardId);
      setFlippedIds((prev) => (prev.includes(cardId) ? prev : [...prev, cardId]));
      setFeedbackBanner(
        `Not ${guessedCard?.label_snapshot ?? 'that card'}! Card flipped down${
          match.game_mode === 'structured' ? ' and turn passed.' : '.'
        }`
      );
    }

    // Refresh match row immediately so UI doesn't wait on Realtime if local
    const { data: refreshedMatch } = await supabase
      .from('matches')
      .select('*')
      .eq('id', match.id)
      .single();
    if (refreshedMatch) {
      onMatchUpdated(refreshedMatch);
    }

    setSubmittingAction(false);
  };

  const handleForfeit = async () => {
    const confirmed = window.confirm('Forfeit this match? Your opponent will win the round.');
    if (!confirmed) return;
    setSubmittingAction(true);
    setActionError(null);
    const { data, error } = await supabase.rpc('forfeit_match', { p_match_id: match.id });
    if (error) {
      setActionError(error.message);
    } else if (data) {
      onMatchUpdated(data);
    }
    setSubmittingAction(false);
  };

  const handleRematch = async () => {
    if (rematchReadyCode) {
      navigate(`/room/${rematchReadyCode}`);
      return;
    }
    setCreatingRematch(true);
    setActionError(null);
    const { data, error } = await supabase.rpc('create_rematch', { p_match_id: match.id });
    if (error || !data) {
      setActionError(error?.message ?? 'Could not create rematch.');
      setCreatingRematch(false);
      return;
    }
    navigate(`/room/${data.room_code}`);
  };

  // Secret Picking Phase
  if (match.status === 'picking') {
    return (
      <SecretPickView
        matchId={match.id}
        cards={cards}
        urls={urls}
        mySecretCardId={mySecretCardId}
        opponentName={opponentName}
        onPicked={(cardId) => setMySecretCardId(cardId)}
      />
    );
  }

  const isStructured = match.game_mode === 'structured';
  const isMyTurn = match.current_turn_user_id === currentUserId;
  const canGuessNow =
    match.status === 'playing' &&
    (!isStructured || (isMyTurn && (match.turn_phase === 'ask' || match.turn_phase === 'flip_or_guess')));

  const latestQuestionEvent = [...events].reverse().find((e) => e.event_type === 'question');
  const latestQuestionText =
    (latestQuestionEvent?.payload as { text?: string } | null)?.text ?? '';

  const mySecretCard = mySecretCardId ? cardsById.get(mySecretCardId) ?? null : null;
  const opponentSecretCard = opponentSecretCardId
    ? cardsById.get(opponentSecretCardId) ?? null
    : null;

  const myRemaining = Math.max(0, cards.length - flippedIds.length);
  const opponentRemaining = isHost ? match.guest_remaining_count : match.host_remaining_count;

  const visibleCards = onlyStandingFilter
    ? cards.filter((c) => !flippedSet.has(c.id))
    : cards;

  // Responsive grid sizing based on deck size
  const gridColsClass =
    cards.length <= 12
      ? 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4'
      : cards.length <= 20
        ? 'grid-cols-2 sm:grid-cols-4 md:grid-cols-5'
        : 'grid-cols-3 sm:grid-cols-4 md:grid-cols-6';

  return (
    <div className="space-y-4">
      {/* Top Match Status Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border-2 border-border-warm bg-card-paper px-5 py-3.5 shadow-[var(--shadow-card)]">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="rounded-xl bg-tabletop-deep px-3 py-1 font-mono text-sm font-bold text-ink">
            {match.room_code}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-cobalt-soft px-2.5 py-1 text-[11px] font-bold text-cobalt-dark">
            {isStructured ? (
              <>
                <MessageSquare className="h-3 w-3" /> Structured Q&amp;A
              </>
            ) : (
              <>
                <Mic className="h-3 w-3" /> Free Play / Voice
              </>
            )}
          </span>
          <span className="rounded-full bg-tabletop px-2.5 py-1 text-[11px] font-bold text-ink-muted">
            {match.wrong_guess_rule === 'sudden_death' ? 'Sudden Death' : 'Forgiving Guess'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <OpponentMiniBoard
            opponentName={opponentName}
            accent={opponentAccent}
            totalCards={cards.length}
            remainingCards={opponentRemaining}
            online={opponentOnline}
          />

          {match.status === 'playing' ? (
            <button
              type="button"
              disabled={submittingAction}
              onClick={() => void handleForfeit()}
              className="inline-flex items-center gap-1.5 rounded-xl border-2 border-border-warm bg-tabletop px-3 py-2 text-xs font-bold text-ink-muted hover:border-coral hover:bg-coral-soft hover:text-coral-dark"
            >
              <Flag className="h-3.5 w-3.5" />
              Forfeit
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setShowGameOverModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-coral px-3.5 py-2 text-xs font-bold text-white shadow-[var(--shadow-button-coral)]"
            >
              <Trophy className="h-3.5 w-3.5" />
              View Results
            </button>
          )}
        </div>
      </div>

      {/* Disconnect Banner */}
      {match.status === 'playing' && !opponentOnline && (
        <div className="flex items-center gap-2 rounded-2xl border border-amber-warm/40 bg-amber-soft px-4 py-2.5 text-xs font-bold text-amber-warm">
          <WifiOff className="h-4 w-4 shrink-0" />
          <span>
            {opponentName} appears offline right now — they can rejoin anytime at{' '}
            <code className="font-mono">/room/{match.room_code}</code>.
          </span>
        </div>
      )}

      {actionError && (
        <div className="flex items-start gap-2 rounded-2xl border border-coral/30 bg-coral-soft px-4 py-3 text-xs font-semibold text-coral-dark">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      {feedbackBanner && (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-cobalt/30 bg-cobalt-soft px-4 py-3 text-xs font-bold text-cobalt-dark">
          <span>{feedbackBanner}</span>
          <button
            type="button"
            onClick={() => setFeedbackBanner(null)}
            className="text-cobalt-dark/70 hover:text-cobalt-dark"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Split: Game Board + Controls Sidebar */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left/Main: Tactile 3D Card Grid */}
        <section className="space-y-3 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <p className="text-xs font-bold text-ink">
              Your Board: <span className="text-coral-dark">{myRemaining}</span> / {cards.length}{' '}
              standing
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setOnlyStandingFilter((v) => !v)}
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                  onlyStandingFilter
                    ? 'border-cobalt bg-cobalt-soft text-cobalt-dark'
                    : 'border-border-warm bg-card-paper text-ink-muted hover:text-ink'
                }`}
              >
                {onlyStandingFilter ? 'Showing Standing Only' : 'Hide Flipped'}
              </button>
              {match.status === 'playing' && flippedIds.length > 0 && (
                <button
                  type="button"
                  onClick={handleResetAllFlips}
                  className="inline-flex items-center gap-1 rounded-lg border border-border-warm bg-card-paper px-2.5 py-1 text-[11px] font-bold text-ink-muted hover:text-ink"
                >
                  <RotateCcw className="h-3 w-3" />
                  Flip All Up
                </button>
              )}
            </div>
          </div>

          <div className={`grid gap-3 ${gridColsClass}`}>
            {visibleCards.map((card) => (
              <FlipCard
                key={card.id}
                label={card.label_snapshot}
                imageUrl={urls[card.storage_path_snapshot]}
                flipped={flippedSet.has(card.id)}
                accent={myAccent}
                disabled={match.status !== 'playing'}
                onClick={() => handleToggleCard(card.id)}
              />
            ))}
          </div>
        </section>

        {/* Right: Your Secret Card + Turn Controls + Match Log */}
        <aside className="space-y-4 lg:col-span-4">
          {/* Your Secret Character Dock */}
          <div className="rounded-3xl border-2 border-border-warm bg-card-paper p-4 shadow-[var(--shadow-card)]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wide text-ink-muted">
                Your Secret Card
              </span>
              <button
                type="button"
                onClick={() => setHideSecret((v) => !v)}
                className="inline-flex items-center gap-1 rounded-lg bg-tabletop px-2 py-1 text-[11px] font-bold text-ink-muted hover:text-ink"
              >
                {hideSecret ? (
                  <>
                    <Eye className="h-3 w-3" /> Reveal
                  </>
                ) : (
                  <>
                    <EyeOff className="h-3 w-3" /> Hide
                  </>
                )}
              </button>
            </div>

            {hideSecret ? (
              <div className="mt-3 rounded-2xl border border-dashed border-border-warm bg-tabletop px-4 py-6 text-center text-xs font-semibold text-ink-muted">
                Hidden to prevent screen-peeking
              </div>
            ) : mySecretCard ? (
              <div className="mt-3 flex items-center gap-3 rounded-2xl border border-border-warm bg-tabletop p-2.5">
                <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-border-warm bg-card-paper">
                  {urls[mySecretCard.storage_path_snapshot] ? (
                    <img
                      src={urls[mySecretCard.storage_path_snapshot]}
                      alt={mySecretCard.label_snapshot}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center">
                      <Loader2 className="h-4 w-4 animate-spin text-ink-muted" />
                    </div>
                  )}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-base font-bold text-ink">
                    {mySecretCard.label_snapshot}
                  </p>
                  <p className="text-[11px] text-ink-muted">
                    {opponentName} is trying to guess this card!
                  </p>
                </div>
              </div>
            ) : (
              <div className="mt-3 flex items-center gap-2 text-xs text-ink-muted">
                <Loader2 className="h-4 w-4 animate-spin" /> Loading secret card...
              </div>
            )}
          </div>

          {/* Active Turn / Mode Controls */}
          {match.status === 'playing' && (
            <div className="rounded-3xl border-2 border-border-warm bg-card-paper p-4 shadow-[var(--shadow-card)] space-y-3">
              {isStructured ? (
                <>
                  {/* Turn Banner */}
                  <div
                    className={`rounded-2xl px-3.5 py-2.5 text-xs font-bold ${
                      isMyTurn
                        ? 'bg-coral-soft text-coral-dark'
                        : match.turn_phase === 'answer'
                          ? 'bg-cobalt-soft text-cobalt-dark'
                          : 'bg-tabletop text-ink-muted'
                    }`}
                  >
                    {isMyTurn && match.turn_phase === 'ask' && 'Your Turn — Ask a Yes/No question or guess!'}
                    {isMyTurn && match.turn_phase === 'answer' && `Waiting for ${opponentName} to answer...`}
                    {isMyTurn && match.turn_phase === 'flip_or_guess' && 'Flip down eliminated cards, then End Turn or Guess!'}
                    {!isMyTurn && match.turn_phase === 'ask' && `Waiting for ${opponentName} to ask a question...`}
                    {!isMyTurn && match.turn_phase === 'answer' && `${opponentName} asked you a question!`}
                    {!isMyTurn && match.turn_phase === 'flip_or_guess' && `${opponentName} is flipping cards...`}
                  </div>

                  {/* Phase: My Turn -> Ask Question */}
                  {isMyTurn && match.turn_phase === 'ask' && (
                    <form onSubmit={(e) => void handleAskQuestion(e)} className="space-y-2">
                      <input
                        type="text"
                        maxLength={240}
                        value={questionText}
                        onChange={(e) => setQuestionText(e.target.value)}
                        placeholder="e.g. Are they wearing glasses?"
                        className="w-full rounded-xl border-2 border-border-warm bg-tabletop px-3.5 py-2.5 text-xs font-semibold text-ink outline-none focus:border-cobalt focus:bg-card-paper"
                      />
                      <button
                        type="submit"
                        disabled={submittingAction || !questionText.trim()}
                        className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-cobalt px-4 py-2.5 text-xs font-bold text-white shadow-[var(--shadow-button-cobalt)] hover:bg-cobalt-dark disabled:opacity-50"
                      >
                        {submittingAction ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <HelpCircle className="h-3.5 w-3.5" />
                        )}
                        Ask Question
                      </button>
                    </form>
                  )}

                  {/* Phase: Opponent's Turn -> Answer YES / NO */}
                  {!isMyTurn && match.turn_phase === 'answer' && (
                    <div className="space-y-2.5">
                      {latestQuestionText && (
                        <div className="rounded-xl border border-cobalt/30 bg-tabletop px-3.5 py-2.5 text-sm font-bold text-ink">
                          &ldquo;{latestQuestionText}&rdquo;
                        </div>
                      )}
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          disabled={submittingAction}
                          onClick={() => void handleAnswerQuestion('yes')}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-sage px-4 py-2.5 text-xs font-bold text-white hover:opacity-90 disabled:opacity-50"
                        >
                          <ThumbsUp className="h-4 w-4" />
                          YES
                        </button>
                        <button
                          type="button"
                          disabled={submittingAction}
                          onClick={() => void handleAnswerQuestion('no')}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-coral px-4 py-2.5 text-xs font-bold text-white hover:bg-coral-dark disabled:opacity-50"
                        >
                          <ThumbsDown className="h-4 w-4" />
                          NO
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Phase: My Turn -> End Turn */}
                  {isMyTurn && match.turn_phase === 'flip_or_guess' && (
                    <button
                      type="button"
                      disabled={submittingAction}
                      onClick={() => void handleEndTurn()}
                      className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-cobalt px-4 py-2.5 text-xs font-bold text-white shadow-[var(--shadow-button-cobalt)] hover:bg-cobalt-dark disabled:opacity-50"
                    >
                      {submittingAction ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <ArrowRight className="h-3.5 w-3.5" />
                      )}
                      End Turn
                    </button>
                  )}
                </>
              ) : (
                <div className="rounded-2xl bg-cobalt-soft px-3.5 py-2.5 text-xs font-bold text-cobalt-dark">
                  Free Play / Voice Mode — Talk out loud, flip cards anytime, and guess when ready!
                </div>
              )}

              {/* Make Final Guess CTA */}
              <button
                type="button"
                disabled={!canGuessNow || submittingAction}
                onClick={() => setGuessModalOpen(true)}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-coral px-4 py-3 text-xs font-bold text-white shadow-[var(--shadow-button-coral)] transition hover:bg-coral-dark disabled:opacity-45"
              >
                <Target className="h-4 w-4" />
                Make Final Guess
              </button>
            </div>
          )}

          {/* Q&A & Match Event Log */}
          <div className="flex flex-col rounded-3xl border-2 border-border-warm bg-card-paper p-4 shadow-[var(--shadow-card)]">
            <h3 className="text-xs font-bold uppercase tracking-wide text-ink-muted">
              {isStructured ? 'Q&A History' : 'Match Feed & Chat'}
            </h3>

            <div className="mt-3 max-h-64 space-y-2 overflow-y-auto pr-1">
              {events.length === 0 ? (
                <p className="py-4 text-center text-xs text-ink-muted">Match started!</p>
              ) : (
                events.map((ev) => (
                  <EventBubble
                    key={ev.id}
                    event={ev}
                    currentUserId={currentUserId}
                    myName={myName}
                    opponentName={opponentName}
                  />
                ))
              )}
              <div ref={eventsEndRef} />
            </div>

            {!isStructured && match.status === 'playing' && (
              <form onSubmit={(e) => void handleSendChat(e)} className="mt-3 flex gap-2 border-t border-border-warm pt-3">
                <input
                  type="text"
                  maxLength={240}
                  value={chatText}
                  onChange={(e) => setChatText(e.target.value)}
                  placeholder="Optional note or chat..."
                  className="flex-1 rounded-xl border border-border-warm bg-tabletop px-3 py-1.5 text-xs text-ink outline-none focus:border-cobalt"
                />
                <button
                  type="submit"
                  disabled={!chatText.trim()}
                  className="rounded-xl bg-cobalt px-3 py-1.5 text-white hover:bg-cobalt-dark disabled:opacity-40"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
            )}
          </div>
        </aside>
      </div>

      {/* Guess Modal */}
      <GuessModal
        open={guessModalOpen}
        cards={cards}
        urls={urls}
        flippedSet={flippedSet}
        wrongGuessRule={match.wrong_guess_rule}
        submitting={submittingAction}
        onClose={() => setGuessModalOpen(false)}
        onConfirmGuess={(cardId) => void handleConfirmGuess(cardId)}
      />

      {/* Game Over Reveal & Instant Rematch Modal */}
      {match.status === 'finished' && showGameOverModal && (
        <GameOverModal
          didWin={match.winner_id === currentUserId}
          winReason={match.win_reason}
          myName={myName}
          opponentName={opponentName}
          mySecretCard={mySecretCard}
          opponentSecretCard={opponentSecretCard}
          urls={urls}
          myRemaining={myRemaining}
          opponentRemaining={opponentRemaining}
          totalCards={cards.length}
          rematchReadyCode={rematchReadyCode}
          creatingRematch={creatingRematch}
          onRematch={() => void handleRematch()}
          onCloseOverlay={() => setShowGameOverModal(false)}
        />
      )}
    </div>
  );
}

function EventBubble({
  event,
  currentUserId,
  myName,
  opponentName,
}: {
  event: MatchEventRow;
  currentUserId: string;
  myName: string;
  opponentName: string;
}) {
  const isMe = event.actor_id === currentUserId;
  const actor = isMe ? myName : opponentName;
  const payload = (event.payload ?? {}) as Record<string, unknown>;

  if (event.event_type === 'question') {
    return (
      <div className={`rounded-xl px-3 py-2 text-xs ${isMe ? 'bg-coral-soft text-ink' : 'bg-cobalt-soft text-ink'}`}>
        <span className="font-bold">{actor} asked:</span> {String(payload.text ?? '')}
      </div>
    );
  }

  if (event.event_type === 'answer') {
    const ans = String(payload.answer ?? '').toUpperCase();
    return (
      <div className="flex items-center gap-1.5 rounded-xl bg-tabletop px-3 py-1.5 text-xs font-bold text-ink">
        <Check className="h-3.5 w-3.5 text-sage" />
        <span>
          {actor} answered:{' '}
          <span className={ans === 'YES' ? 'text-sage' : 'text-coral-dark'}>{ans}</span>
        </span>
      </div>
    );
  }

  if (event.event_type === 'guess') {
    const correct = Boolean(payload.correct);
    const label = String(payload.label ?? 'a character');
    return (
      <div
        className={`rounded-xl px-3 py-2 text-xs font-bold ${
          correct ? 'bg-sage-soft text-sage' : 'bg-coral-soft text-coral-dark'
        }`}
      >
        {actor} guessed <strong>{label}</strong> — {correct ? 'CORRECT!' : 'Wrong!'}
      </div>
    );
  }

  if (event.event_type === 'chat') {
    return (
      <div className="rounded-xl bg-tabletop px-3 py-2 text-xs text-ink">
        <span className="font-bold">{actor}:</span> {String(payload.text ?? '')}
      </div>
    );
  }

  if (event.event_type === 'turn_end') {
    return (
      <p className="text-center text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
        {actor} ended their turn
      </p>
    );
  }

  // system
  const action = String(payload.action ?? '');
  const text =
    action === 'player_joined'
      ? `${actor} joined the room`
      : action === 'player_left'
        ? `${actor} left the lobby`
        : action === 'match_started'
          ? 'Match started!'
          : action === 'picking_started'
            ? 'Secret selection started'
            : action === 'both_picked'
              ? 'Both secret cards locked in — game on!'
              : action === 'forfeit'
                ? `${actor} forfeited`
                : 'Match updated';

  return (
    <p className="text-center text-[11px] font-medium text-ink-muted">{text}</p>
  );
}
