import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  Flag,
  HelpCircle,
  Loader2,
  Maximize2,
  Menu,
  MessageSquare,
  Mic,
  RotateCcw,
  Send,
  Target,
  ThumbsDown,
  ThumbsUp,
  Trophy,
  Undo2,
  Volume2,
  VolumeX,
  WifiOff,
} from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext';
import { useAnimatedPresence } from '../../hooks/useAnimatedPresence';
import { resolveOpponentBoardColor } from '../../lib/color';
import {
  playAnswerTone,
  playFlipDown,
  playFlipUp,
  playGuessSuspense,
  playQuestionChime,
  playWrongBuzzer,
} from '../../lib/sound';
import { supabase } from '../../lib/supabase';
import type { Tables } from '../../types/database';
import CustomizePopover from '../CustomizePopover';
import CardZoomModal from './CardZoomModal';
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
  board_color: string | null;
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
  const { trayColor, cardsPerRow, soundEnabled, toggleSound, reducedMotion } = useTheme();
  const eventsEndRef = useRef<HTMLDivElement>(null);

  const isHost = match.host_id === currentUserId;
  const opponentId = isHost ? match.guest_id : match.host_id;
  const myProfile = isHost ? hostProfile : guestProfile;
  const opponentProfile = isHost ? guestProfile : hostProfile;
  const opponentBoardColor = resolveOpponentBoardColor(
    opponentProfile?.board_color,
    trayColor,
    isHost
  );
  const myName = myProfile?.display_name || (myProfile?.username ? `@${myProfile.username}` : 'You');
  const opponentName =
    opponentProfile?.display_name ||
    (opponentProfile?.username ? `@${opponentProfile.username}` : 'Opponent');
  const opponentOnline = opponentId ? onlineUserIds.has(opponentId) : false;

  // Player board & undo stack
  const [flippedIds, setFlippedIds] = useState<number[]>([]);
  const [undoHistory, setUndoHistory] = useState<number[][]>([]);
  const [mySecretCardId, setMySecretCardId] = useState<number | null>(null);
  const [opponentSecretCardId, setOpponentSecretCardId] = useState<number | null>(null);
  const [hideSecret, setHideSecret] = useState(false);

  // Events & Q&A / Chat
  const [events, setEvents] = useState<MatchEventRow[]>([]);
  const [questionText, setQuestionText] = useState('');
  const [lastAskedQuestion, setLastAskedQuestion] = useState('');
  const [customAnswerText, setCustomAnswerText] = useState('');
  const [chatText, setChatText] = useState('');
  const [submittingAction, setSubmittingAction] = useState(false);
  const [togglingAnswerMode, setTogglingAnswerMode] = useState(false);
  const [suspenseLabel, setSuspenseLabel] = useState<string | null>(null);
  const [wrongShake, setWrongShake] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);

  // Modals, Menus & Zoom
  const [guessModalOpen, setGuessModalOpen] = useState(false);
  const [zoomCard, setZoomCard] = useState<MatchCardRow | null>(null);
  const [matchMenuOpen, setMatchMenuOpen] = useState(false);
  const [copiedRoomCode, setCopiedRoomCode] = useState(false);
  const [mobileSecretMinimized, setMobileSecretMinimized] = useState(false);
  const matchMenuRef = useRef<HTMLDivElement>(null);
  const matchMenuPresence = useAnimatedPresence(matchMenuOpen, 150);
  const desktopBottomDockOpen = match.status === 'playing' && !zoomCard;
  const desktopBottomDockPresence = useAnimatedPresence(desktopBottomDockOpen, 180);
  const suspensePresence = useAnimatedPresence(Boolean(suspenseLabel), 160);
  const [lastSuspenseLabel, setLastSuspenseLabel] = useState('');
  const [showGameOverModal, setShowGameOverModal] = useState(true);
  const [rematchReadyCode, setRematchReadyCode] = useState<string | null>(null);
  const [creatingRematch, setCreatingRematch] = useState(false);
  const [onlyStandingFilter, setOnlyStandingFilter] = useState(false);

  useEffect(() => {
    if (!matchMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (matchMenuRef.current && !matchMenuRef.current.contains(e.target as Node)) {
        setMatchMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMatchMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [matchMenuOpen]);

  useEffect(() => {
    if (suspenseLabel) setLastSuspenseLabel(suspenseLabel);
  }, [suspenseLabel]);

  const cardsById = useMemo(() => {
    const map = new Map<number, MatchCardRow>();
    for (const c of cards) map.set(c.id, c);
    return map;
  }, [cards]);

  const flippedSet = useMemo(() => new Set(flippedIds), [flippedIds]);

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

    if (stateRes.data) setFlippedIds(stateRes.data.flipped_card_ids ?? []);

    if (secretsRes.data) {
      const mine = secretsRes.data.find((s) => s.user_id === currentUserId);
      if (mine) setMySecretCardId(mine.secret_match_card_id);
      const theirs = secretsRes.data.find((s) => s.user_id !== currentUserId);
      if (theirs) setOpponentSecretCardId(theirs.secret_match_card_id);
    }

    if (eventsRes.data) setEvents(eventsRes.data);
  }, [match.id, currentUserId]);

  useEffect(() => {
    void loadActiveState();
  }, [loadActiveState, match.status]);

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
          setEvents((prev) => {
            if (prev.some((e) => e.id === nextEvent.id)) return prev;
            if (nextEvent.actor_id !== currentUserId) {
              if (nextEvent.event_type === 'question') {
                playQuestionChime();
              } else if (nextEvent.event_type === 'answer') {
                const ans = (nextEvent.payload as { answer?: string } | null)?.answer;
                playAnswerTone(ans === 'no' ? 'no' : 'yes');
              }
            }
            return [...prev, nextEvent];
          });
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [match.id, currentUserId]);

  useEffect(() => {
    eventsEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [events.length]);

  useEffect(() => {
    if (!match.rematch_match_id) return;
    let active = true;
    async function lookupRematch() {
      const { data } = await supabase
        .from('matches')
        .select('room_code')
        .eq('id', match.rematch_match_id!)
        .maybeSingle();
      if (active && data?.room_code) setRematchReadyCode(data.room_code);
    }
    void lookupRematch();
    return () => {
      active = false;
    };
  }, [match.rematch_match_id]);

  const persistFlips = async (nextIds: number[], pushUndo = true) => {
    if (pushUndo) {
      setUndoHistory((prev) => [...prev.slice(-19), flippedIds]);
    }
    setFlippedIds(nextIds);
    const { error } = await supabase
      .from('match_player_state')
      .update({ flipped_card_ids: nextIds })
      .eq('match_id', match.id)
      .eq('user_id', currentUserId);

    if (error) setActionError(error.message);
  };

  const handleToggleCard = (cardId: number) => {
    if (match.status !== 'playing') return;
    const isCurrentlyFlipped = flippedSet.has(cardId);
    const nextIds = isCurrentlyFlipped
      ? flippedIds.filter((id) => id !== cardId)
      : [...flippedIds, cardId];

    if (isCurrentlyFlipped) {
      playFlipUp();
    } else {
      playFlipDown();
    }
    void persistFlips(nextIds, true);
  };

  const handleUndoFlip = () => {
    if (match.status !== 'playing' || undoHistory.length === 0) return;
    const previous = undoHistory[undoHistory.length - 1];
    setUndoHistory((prev) => prev.slice(0, -1));
    playFlipUp();
    void persistFlips(previous, false);
  };

  const handleResetAllFlips = () => {
    if (match.status !== 'playing' || flippedIds.length === 0) return;
    playFlipUp();
    void persistFlips([], true);
  };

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
      playQuestionChime();
      setLastAskedQuestion(clean);
      setQuestionText('');
      if (data) onMatchUpdated(data);
    }
    setSubmittingAction(false);
  };

  const handleAnswerQuestion = async (answer: string, closeZoomAfter = false) => {
    const clean = answer.trim();
    if (!clean) return;
    setSubmittingAction(true);
    setActionError(null);
    const { data, error } = await supabase.rpc('answer_question', {
      p_match_id: match.id,
      p_answer: clean,
    });
    if (error) {
      setActionError(error.message);
    } else {
      playAnswerTone(clean.toLowerCase() === 'no' ? 'no' : 'yes');
      setCustomAnswerText('');
      if (closeZoomAfter) setZoomCard(null);
      if (data) onMatchUpdated(data);
    }
    setSubmittingAction(false);
  };

  const handleToggleFreeTextAnswers = async () => {
    setTogglingAnswerMode(true);
    setActionError(null);
    const { data, error } = await supabase.rpc('set_match_free_text_answers', {
      p_match_id: match.id,
      p_allow: !match.allow_free_text_answers,
    });
    if (error) {
      setActionError(error.message);
    } else if (data) {
      onMatchUpdated(data);
    }
    setTogglingAnswerMode(false);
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
    if (error) setActionError(error.message);
  };

  const handleConfirmGuess = async (cardId: number) => {
    const guessedCard = cardsById.get(cardId);
    setSubmittingAction(true);
    setActionError(null);
    setFeedbackBanner(null);
    setGuessModalOpen(false);

    if (!reducedMotion) {
      setSuspenseLabel(guessedCard?.label_snapshot ?? 'Final Guess');
      playGuessSuspense();
    }

    const suspenseDelay = reducedMotion
      ? Promise.resolve()
      : new Promise((resolve) => window.setTimeout(resolve, 560));

    const [rpcRes] = await Promise.all([
      supabase.rpc('submit_guess', {
        p_match_id: match.id,
        p_guessed_match_card_id: cardId,
      }),
      suspenseDelay,
    ]);

    setSuspenseLabel(null);

    if (rpcRes.error) {
      setActionError(rpcRes.error.message);
      setSubmittingAction(false);
      return;
    }

    const result = rpcRes.data as {
      correct?: boolean;
      match_finished?: boolean;
    } | null;

    if (result && !result.correct && !result.match_finished) {
      playWrongBuzzer();
      setWrongShake(true);
      window.setTimeout(() => setWrongShake(false), 420);
      setFlippedIds((prev) => (prev.includes(cardId) ? prev : [...prev, cardId]));
      setFeedbackBanner(
        `Not ${guessedCard?.label_snapshot ?? 'that card'}! Flipped down${
          match.game_mode === 'structured' ? ' and turn passed.' : '.'
        }`
      );
    }

    const { data: refreshedMatch } = await supabase
      .from('matches')
      .select('*')
      .eq('id', match.id)
      .single();
    if (refreshedMatch) onMatchUpdated(refreshedMatch);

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

  if (match.status === 'picking') {
    return (
      <div className="mx-auto max-w-5xl py-3">
        <SecretPickView
          matchId={match.id}
          cards={cards}
          urls={urls}
          mySecretCardId={mySecretCardId}
          opponentName={opponentName}
          onPicked={(cardId) => setMySecretCardId(cardId)}
        />
      </div>
    );
  }

  const isStructured = match.game_mode === 'structured';
  const isMyTurn = match.current_turn_user_id === currentUserId;
  const isAnsweringQuestion =
    match.status === 'playing' && isStructured && !isMyTurn && match.turn_phase === 'answer';
  const isFlippingAfterAnswer =
    match.status === 'playing' && isStructured && isMyTurn && match.turn_phase === 'flip_or_guess';
  const needsMyAction =
    match.status === 'playing' &&
    isStructured &&
    ((isMyTurn && (match.turn_phase === 'ask' || match.turn_phase === 'flip_or_guess')) ||
      isAnsweringQuestion);

  const canGuessNow =
    match.status === 'playing' &&
    (!isStructured || (isMyTurn && match.turn_phase === 'ask'));

  const latestQuestionEvent = [...events].reverse().find((e) => e.event_type === 'question');
  const latestQuestionText =
    (latestQuestionEvent?.payload as { text?: string } | null)?.text ?? '';
  const latestAnswerEvent = [...events].reverse().find((e) => e.event_type === 'answer');
  const latestAnswerRaw = String(
    (latestAnswerEvent?.payload as { answer?: string } | null)?.answer ?? ''
  ).trim();

  const mySecretCard = mySecretCardId ? cardsById.get(mySecretCardId) ?? null : null;
  const opponentSecretCard = opponentSecretCardId
    ? cardsById.get(opponentSecretCardId) ?? null
    : null;

  const myRemaining = Math.max(0, cards.length - flippedIds.length);
  const opponentRemaining = isHost ? match.guest_remaining_count : match.host_remaining_count;
  const visibleCards = onlyStandingFilter
    ? cards.filter((c) => !flippedSet.has(c.id))
    : cards;

  const gridColsClass =
    cardsPerRow !== 'auto'
      ? ''
      : cards.length <= 12
        ? 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4'
        : cards.length <= 20
          ? 'grid-cols-3 sm:grid-cols-4 md:grid-cols-5'
          : 'grid-cols-3 sm:grid-cols-4 md:grid-cols-6';

  const gridGapClass =
    cardsPerRow === 'auto'
      ? 'gap-3'
      : cardsPerRow >= 6
        ? 'gap-1.5 sm:gap-2'
        : cardsPerRow >= 5
          ? 'gap-2 sm:gap-2.5'
          : 'gap-3';

  const customGridStyle =
    cardsPerRow !== 'auto'
      ? { gridTemplateColumns: `repeat(${cardsPerRow}, minmax(0, 1fr))` }
      : undefined;

  const isCompactCards = cardsPerRow !== 'auto' && cardsPerRow >= 6;

  const turnBannerText = !isStructured
    ? 'Free Play / Voice — Flip freely & guess when ready'
    : isMyTurn && match.turn_phase === 'ask'
      ? 'Your Turn — Ask a Yes/No question or guess!'
      : isMyTurn && match.turn_phase === 'answer'
        ? `Waiting for ${opponentName} to answer...`
        : isMyTurn && match.turn_phase === 'flip_or_guess'
          ? 'Flip down eliminated cards, then End Turn!'
          : !isMyTurn && match.turn_phase === 'answer'
            ? `${opponentName} asked you a question!`
            : `Waiting for ${opponentName}...`;

  const renderAnswerControls = ({
    showCheckSecret,
    closeZoomOnSubmit,
  }: {
    showCheckSecret: boolean;
    closeZoomOnSubmit: boolean;
  }) => (
    <div className="space-y-2">
      <div className="flex items-start justify-between gap-2 rounded-sm border-l-4 border-cobalt bg-cobalt-soft/50 px-3 py-2">
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-bold uppercase tracking-wider text-cobalt-dark">
            {opponentName} asked
          </p>
          <p className="mt-0.5 text-xs font-bold text-ink sm:text-sm">
            &ldquo;{latestQuestionText || 'Waiting for question...'}&rdquo;
          </p>
        </div>

        {showCheckSecret && mySecretCard && (
          <button
            type="button"
            onClick={() => setZoomCard(mySecretCard)}
            className="inline-flex shrink-0 items-center gap-1 rounded-sm border border-border-warm bg-card-paper px-2 py-1 text-[11px] font-bold text-ink transition hover:border-cobalt hover:text-cobalt-dark"
          >
            <Maximize2 className="h-3 w-3" />
            Show Photo
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={submittingAction}
          onClick={() => void handleAnswerQuestion('yes', closeZoomOnSubmit)}
          className="inline-flex items-center justify-center gap-1.5 rounded-sm bg-sage px-4 py-2 text-xs font-bold text-white hover:opacity-90 disabled:opacity-50"
        >
          <ThumbsUp className="h-3.5 w-3.5" />
          YES
        </button>
        <button
          type="button"
          disabled={submittingAction}
          onClick={() => void handleAnswerQuestion('no', closeZoomOnSubmit)}
          className="wg-btn-primary inline-flex items-center justify-center gap-1.5 rounded-sm px-4 py-2 text-xs font-bold disabled:opacity-50"
        >
          <ThumbsDown className="h-3.5 w-3.5" />
          NO
        </button>
      </div>

      {match.allow_free_text_answers && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleAnswerQuestion(customAnswerText, closeZoomOnSubmit);
          }}
          className="flex gap-1.5"
        >
          <input
            type="text"
            maxLength={240}
            value={customAnswerText}
            onChange={(e) => setCustomAnswerText(e.target.value)}
            placeholder="Or type a custom answer..."
            className="min-w-0 flex-1 rounded-sm border border-border-warm bg-tabletop px-2.5 py-1.5 text-xs font-medium text-ink outline-none focus:border-cobalt focus:bg-card-paper"
          />
          <button
            type="submit"
            disabled={submittingAction || !customAnswerText.trim()}
            aria-label="Send custom answer"
            className="wg-btn-secondary inline-flex shrink-0 items-center gap-1 rounded-sm px-3 py-1.5 text-xs font-bold disabled:opacity-40"
          >
            {submittingAction ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
            Reply
          </button>
        </form>
      )}
    </div>
  );

  const renderQaReferenceBar = () => {
    const qText = latestQuestionText || lastAskedQuestion;
    const ansLower = latestAnswerRaw.toLowerCase();
    const isYes = ansLower === 'yes';
    const isNo = ansLower === 'no';

    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border-l-4 border-cobalt bg-cobalt-soft/40 px-3 py-2">
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">
            Your question
          </p>
          <p className="text-xs font-bold text-ink sm:text-sm">
            &ldquo;{qText || 'Question answered'}&rdquo;
          </p>
        </div>

        {latestAnswerRaw && (
          <div className="flex shrink-0 items-center gap-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">
              {opponentName}:
            </span>
            {isYes || isNo ? (
              <span
                className={`rounded-sm px-2.5 py-0.5 text-xs font-extrabold uppercase tracking-wider text-white ${
                  isYes ? 'bg-sage' : 'bg-coral'
                }`}
              >
                {ansLower.toUpperCase()}
              </span>
            ) : (
              <span className="max-w-[200px] truncate rounded-sm border border-border-warm bg-card-paper px-2.5 py-0.5 text-xs font-bold text-ink sm:max-w-xs">
                &ldquo;{latestAnswerRaw}&rdquo;
              </span>
            )}
          </div>
        )}
      </div>
    );
  };

  const renderDesktopBottomDock = () => {
    if (isAnsweringQuestion) {
      return renderAnswerControls({ showCheckSecret: true, closeZoomOnSubmit: false });
    }

    if (isStructured && isMyTurn && match.turn_phase === 'answer') {
      const pendingQuestion = latestQuestionText || lastAskedQuestion;
      return (
        <div className="wg-turn-sweep rounded-sm border-l-4 border-cobalt bg-cobalt-soft/45 px-3 py-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-cobalt-dark">
              You asked
            </span>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-ink-muted">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Waiting for {opponentName} to answer...
            </span>
          </div>
          <p className="mt-1 text-sm font-bold text-ink">
            &ldquo;{pendingQuestion || 'Waiting for question...'}&rdquo;
          </p>
        </div>
      );
    }

    if (isFlippingAfterAnswer) {
      return (
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">{renderQaReferenceBar()}</div>
          <button
            type="button"
            disabled={submittingAction}
            onClick={() => void handleEndTurn()}
            className="wg-btn-secondary inline-flex shrink-0 items-center justify-center gap-1.5 rounded-sm px-4 py-3 text-xs font-bold uppercase tracking-wider disabled:opacity-50"
          >
            {submittingAction ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <ArrowRight className="h-3.5 w-3.5" />
            )}
            End Turn
          </button>
        </div>
      );
    }

    if (isStructured && isMyTurn && match.turn_phase === 'ask') {
      return (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-ink">
              Your Turn — Ask a question or make a guess
            </span>
          </div>
          <form onSubmit={(e) => void handleAskQuestion(e)} className="flex items-center gap-2">
            <input
              type="text"
              maxLength={240}
              value={questionText}
              onChange={(e) => setQuestionText(e.target.value)}
              placeholder={
                match.allow_free_text_answers
                  ? 'Ask a question...'
                  : 'Ask a Yes/No question...'
              }
              className="min-w-0 flex-1 rounded-sm border border-border-warm bg-tabletop px-3.5 py-2.5 text-xs font-semibold text-ink outline-none focus:border-cobalt focus:bg-card-paper"
            />
            <button
              type="submit"
              disabled={submittingAction || !questionText.trim()}
              className="wg-btn-secondary inline-flex shrink-0 items-center justify-center gap-1.5 rounded-sm px-4 py-2.5 text-xs font-bold uppercase tracking-wider disabled:opacity-50"
            >
              {submittingAction ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <HelpCircle className="h-3.5 w-3.5" />
              )}
              Ask
            </button>
            <button
              type="button"
              disabled={!canGuessNow || submittingAction}
              onClick={() => setGuessModalOpen(true)}
              className="wg-btn-primary inline-flex shrink-0 items-center justify-center gap-1.5 rounded-sm px-4 py-2.5 text-xs font-bold uppercase tracking-wider disabled:opacity-40"
            >
              <Target className="h-3.5 w-3.5" />
              Final Guess
            </button>
          </form>
        </div>
      );
    }

    if (!isStructured) {
      return (
        <div className="flex items-center gap-2">
          <form onSubmit={(e) => void handleSendChat(e)} className="flex min-w-0 flex-1 gap-1.5">
            <input
              type="text"
              maxLength={240}
              value={chatText}
              onChange={(e) => setChatText(e.target.value)}
              placeholder="Free Play / Voice — optional note or chat..."
              className="min-w-0 flex-1 rounded-sm border border-border-warm bg-tabletop px-3.5 py-2.5 text-xs text-ink outline-none focus:border-cobalt focus:bg-card-paper"
            />
            <button
              type="submit"
              disabled={!chatText.trim()}
              aria-label="Send message"
              className="wg-btn-secondary shrink-0 rounded-sm px-3.5 py-2.5 disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
          <button
            type="button"
            disabled={!canGuessNow || submittingAction}
            onClick={() => setGuessModalOpen(true)}
            className="wg-btn-primary inline-flex shrink-0 items-center justify-center gap-1.5 rounded-sm px-4 py-2.5 text-xs font-bold uppercase tracking-wider disabled:opacity-40"
          >
            <Target className="h-3.5 w-3.5" />
            Final Guess
          </button>
        </div>
      );
    }

    return (
      <div className="flex items-center justify-between gap-3 px-1 py-0.5">
        <span className="inline-flex items-center gap-2 text-xs font-bold text-ink-muted">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          Waiting for {opponentName}...
        </span>
        <span className="font-mono text-[11px] font-semibold text-ink-muted">
          Their turn
        </span>
      </div>
    );
  };

  const renderGuessBox = (variant: 'desktop' | 'mobile') => {
    const isMobile = variant === 'mobile';

    // On mobile, an active question (asked or being answered) cleanly replaces the bottom bar
    if (isMobile && isStructured && match.turn_phase === 'answer') {
      if (!isMyTurn) {
        return renderAnswerControls({ showCheckSecret: true, closeZoomOnSubmit: false });
      }
      const pendingQuestion = latestQuestionText || lastAskedQuestion;
      return (
        <div className="wg-turn-sweep rounded-sm border-l-4 border-cobalt bg-cobalt-soft/45 px-3 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-cobalt-dark">
              You asked
            </span>
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-ink-muted">
              <Loader2 className="h-3 w-3 animate-spin" />
              Waiting for {opponentName}...
            </span>
          </div>
          <p className="mt-1 text-xs font-bold text-ink">
            &ldquo;{pendingQuestion || 'Waiting for question...'}&rdquo;
          </p>
        </div>
      );
    }

    return (
      <div
        className={
          isMobile
            ? 'space-y-2'
            : 'wg-surface space-y-3 border-2 border-border-warm p-4 shadow-lg'
        }
      >
        {isMobile && isFlippingAfterAnswer ? (
          renderQaReferenceBar()
        ) : (
          <div
            key={`${match.current_turn_user_id}-${match.turn_phase}-${variant}`}
            className={`wg-turn-sweep rounded-sm px-2.5 py-1.5 font-bold ${
              isMobile ? 'text-[11px]' : 'px-3 py-2 text-xs'
            } ${
              needsMyAction
                ? 'border-l-4 border-coral bg-coral-soft text-coral-dark'
                : 'bg-tabletop text-ink-muted'
            }`}
          >
            {turnBannerText}
          </div>
        )}

        {isStructured && isMyTurn && match.turn_phase === 'ask' && (
          <form
            onSubmit={(e) => void handleAskQuestion(e)}
            className={isMobile ? 'flex gap-1.5' : 'space-y-2'}
          >
            <input
              type="text"
              maxLength={240}
              value={questionText}
              onChange={(e) => setQuestionText(e.target.value)}
              placeholder={
                match.allow_free_text_answers
                  ? 'Ask a question...'
                  : 'Ask a Yes/No question...'
              }
              className={`min-w-0 flex-1 rounded-sm border border-border-warm bg-tabletop px-3 text-xs font-semibold text-ink outline-none focus:border-cobalt focus:bg-card-paper ${
                isMobile ? 'py-2' : 'w-full py-2.5'
              }`}
            />
            <button
              type="submit"
              disabled={submittingAction || !questionText.trim()}
              className={`wg-btn-secondary inline-flex items-center justify-center gap-1.5 rounded-sm text-xs font-bold uppercase tracking-wider disabled:opacity-50 ${
                isMobile ? 'shrink-0 px-3.5 py-2' : 'w-full px-4 py-2.5'
              }`}
            >
              {submittingAction ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <HelpCircle className="h-3.5 w-3.5" />
              )}
              {isMobile ? 'Ask' : 'Ask Question'}
            </button>
          </form>
        )}

        {!isStructured && (
          <form onSubmit={(e) => void handleSendChat(e)} className="flex gap-1.5">
            <input
              type="text"
              maxLength={240}
              value={chatText}
              onChange={(e) => setChatText(e.target.value)}
              placeholder="Send a note or chat..."
              className="min-w-0 flex-1 rounded-sm border border-border-warm bg-tabletop px-3 py-2 text-xs text-ink outline-none focus:border-cobalt focus:bg-card-paper"
            />
            <button
              type="submit"
              disabled={!chatText.trim()}
              aria-label="Send message"
              className="wg-btn-secondary shrink-0 rounded-sm px-3 py-2 disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        )}

        {isStructured && isMyTurn && match.turn_phase === 'flip_or_guess' ? (
          <button
            type="button"
            disabled={submittingAction}
            onClick={() => void handleEndTurn()}
            className="wg-btn-secondary flex w-full items-center justify-center gap-1.5 rounded-sm px-3 py-2.5 text-xs font-bold uppercase tracking-wider disabled:opacity-50"
          >
            {submittingAction ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <ArrowRight className="h-3.5 w-3.5" />
            )}
            End Turn
          </button>
        ) : (
          <button
            type="button"
            disabled={!canGuessNow || submittingAction}
            onClick={() => setGuessModalOpen(true)}
            className={`wg-btn-primary flex w-full items-center justify-center gap-2 rounded-sm px-4 text-xs font-bold uppercase tracking-wider disabled:opacity-40 ${
              isMobile ? 'py-2.5' : 'py-3'
            }`}
          >
            <Target className="h-4 w-4" />
            Make Final Guess
          </button>
        )}
      </div>
    );
  };

  const renderHistoryCard = (variant: 'desktop' | 'mobile') => (
    <div className="wg-card flex flex-col p-4">
      <h3 className="font-mono text-[11px] font-bold uppercase tracking-wider text-ink-muted">
        {isStructured ? 'Q&A History' : 'Match Feed & Chat'}
      </h3>
      <div
        className={`mt-3 space-y-2 overflow-y-auto pr-1 ${
          variant === 'desktop' ? 'max-h-72' : 'max-h-80'
        }`}
      >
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
        <div ref={variant === 'desktop' ? eventsEndRef : undefined} />
      </div>
    </div>
  );

  const desktopSecretCard = (
    <div className="wg-card overflow-hidden border-2 border-black">
      {/* Header across the top */}
      <div className="flex items-center justify-center border-b border-black bg-tabletop/60 px-4 py-2.5">
        <span className="font-mono text-[11px] font-bold uppercase tracking-widest text-ink">
          Your Secret Card
        </span>
      </div>

      <div className="flex flex-col items-center py-4">
        {mySecretCard ? (
          <>
            {/* Framed Secret Card — 90% wide, neutral black lines, photo + title bar underneath */}
            <div className="w-[90%] overflow-hidden rounded-sm border-2 border-black bg-card-paper shadow-sm">
              {hideSecret ? (
                <div className="flex aspect-square w-full flex-col items-center justify-center bg-tabletop px-4 text-center">
                  <EyeOff className="h-6 w-6 text-ink-muted" />
                  <p className="mt-2 text-xs font-bold text-ink">Card Hidden</p>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setZoomCard(mySecretCard)}
                  title="Click image to enlarge"
                  aria-label={`Enlarge ${mySecretCard.label_snapshot}`}
                  className="wg-foil-sheen group relative block aspect-square w-full overflow-hidden bg-tabletop focus:outline-none"
                >
                  {urls[mySecretCard.storage_path_snapshot] ? (
                    <img
                      src={urls[mySecretCard.storage_path_snapshot]}
                      alt={mySecretCard.label_snapshot}
                      className="h-full w-full object-cover transition duration-200 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center">
                      <Loader2 className="h-5 w-5 animate-spin text-ink-muted" />
                    </div>
                  )}
                </button>
              )}

              {/* Title right under the photo inside the card's white nameplate bar */}
              <div className="border-t-2 border-black bg-card-paper px-3 py-2 text-center">
                <p
                  className="truncate font-display text-base font-bold leading-tight text-ink"
                  title={hideSecret ? 'Hidden' : mySecretCard.label_snapshot}
                >
                  {hideSecret ? 'Hidden' : mySecretCard.label_snapshot}
                </p>
              </div>
            </div>

            {/* Wide Hide / Show button right underneath the card */}
            <button
              type="button"
              onClick={() => setHideSecret((v) => !v)}
              className="mt-3 flex w-[90%] items-center justify-center gap-1.5 rounded-sm border border-border-warm bg-tabletop py-2 text-xs font-bold text-ink transition hover:bg-tabletop-deep"
            >
              {hideSecret ? (
                <>
                  <Eye className="h-3.5 w-3.5" /> Show
                </>
              ) : (
                <>
                  <EyeOff className="h-3.5 w-3.5" /> Hide
                </>
              )}
            </button>

            {/* Muted hint at the bottom */}
            <p className="mt-2 px-4 text-center text-[11px] text-ink-muted">
              {hideSecret ? 'Click Show to reveal' : 'Click image to enlarge'}
            </p>
          </>
        ) : (
          <div className="flex items-center justify-center gap-2 py-10 text-xs text-ink-muted">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading secret card...
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div
      className={`space-y-4 pb-60 ${
        match.status === 'playing'
          ? isAnsweringQuestion
            ? 'lg:pb-48'
            : 'lg:pb-32'
          : 'lg:pb-4'
      } ${wrongShake ? 'wg-wrong-shake' : ''}`}
    >
      {/* Clean Single-Line Top Match Header */}
      <div className="flex items-center justify-between gap-2 border-b border-border-warm pb-2.5">
        <div className="flex items-center gap-2">
          <Link
            to="/play"
            title="Back to Play Hub"
            className="rounded-sm border border-border-warm bg-card-paper p-2 text-ink-muted hover:text-ink"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>

          {/* Match Menu (Room Code, Game Properties & Forfeit) */}
          <div ref={matchMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setMatchMenuOpen((v) => !v)}
              aria-expanded={matchMenuOpen}
              aria-label="Match info and options"
              className="inline-flex items-center gap-1.5 rounded-sm border border-border-warm bg-card-paper px-2.5 py-2 text-xs font-bold text-ink transition hover:bg-tabletop"
            >
              <Menu className="h-4 w-4" />
              <span>Match</span>
            </button>

            {matchMenuPresence.mounted && (
              <div
                data-state={matchMenuPresence.state}
                style={{ transformOrigin: 'top left' }}
                className="wg-surface wg-popover absolute left-0 top-11 z-50 w-64 space-y-3 p-3.5"
              >
                {/* Room Code */}
                <div className="flex items-center justify-between gap-2 rounded-sm border border-border-warm bg-tabletop px-2.5 py-2">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                      Room Code
                    </p>
                    <p className="font-mono text-sm font-bold tracking-widest text-ink">
                      {match.room_code}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(match.room_code);
                      setCopiedRoomCode(true);
                      window.setTimeout(() => setCopiedRoomCode(false), 1800);
                    }}
                    className="inline-flex items-center gap-1 rounded-sm border border-border-warm bg-card-paper px-2 py-1 text-[11px] font-bold text-ink hover:bg-tabletop-deep"
                  >
                    {copiedRoomCode ? (
                      <>
                        <Check className="h-3 w-3 text-sage" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        Copy
                      </>
                    )}
                  </button>
                </div>

                {/* Match Properties */}
                <div className="space-y-1.5 border-t border-border-warm pt-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-ink-muted">Mode</span>
                    <span className="inline-flex items-center gap-1 font-bold text-ink">
                      {isStructured ? (
                        <MessageSquare className="h-3 w-3 text-cobalt" />
                      ) : (
                        <Mic className="h-3 w-3 text-cobalt" />
                      )}
                      {isStructured ? 'Structured Q&A' : 'Free Play'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-ink-muted">Wrong Guess</span>
                    <span className="font-bold text-ink">
                      {match.wrong_guess_rule === 'sudden_death' ? 'Sudden Death' : 'Forgiving'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-ink-muted">Deck Size</span>
                    <span className="font-mono font-bold text-ink">{cards.length} cards</span>
                  </div>
                  {isStructured && (
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-ink-muted">Free-Text Answers</span>
                      {match.status === 'playing' ? (
                        <button
                          type="button"
                          disabled={togglingAnswerMode}
                          onClick={() => void handleToggleFreeTextAnswers()}
                          className={`rounded-sm border px-2 py-0.5 text-[11px] font-bold transition disabled:opacity-50 ${
                            match.allow_free_text_answers
                              ? 'border-sage/50 bg-sage-soft text-sage'
                              : 'border-border-warm bg-tabletop text-ink-muted hover:text-ink'
                          }`}
                        >
                          {togglingAnswerMode
                            ? '...'
                            : match.allow_free_text_answers
                              ? 'Allowed'
                              : 'Yes/No Only'}
                        </button>
                      ) : (
                        <span className="font-bold text-ink">
                          {match.allow_free_text_answers ? 'Allowed' : 'Yes/No Only'}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Actions (Forfeit / Results) */}
                <div className="border-t border-border-warm pt-2.5">
                  {match.status === 'playing' ? (
                    <button
                      type="button"
                      disabled={submittingAction}
                      onClick={() => {
                        setMatchMenuOpen(false);
                        void handleForfeit();
                      }}
                      className="flex w-full items-center justify-center gap-1.5 rounded-sm border border-coral/40 bg-coral-soft px-3 py-2 text-xs font-bold text-coral-dark transition hover:bg-coral hover:text-white disabled:opacity-50"
                    >
                      <Flag className="h-3.5 w-3.5" />
                      Forfeit Match
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setMatchMenuOpen(false);
                        setShowGameOverModal(true);
                      }}
                      className="wg-btn-primary flex w-full items-center justify-center gap-1.5 rounded-sm px-3 py-2 text-xs font-bold"
                    >
                      <Trophy className="h-3.5 w-3.5" />
                      View Results
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {match.status === 'finished' && (
            <button
              type="button"
              onClick={() => setShowGameOverModal(true)}
              className="wg-btn-primary inline-flex items-center gap-1.5 rounded-sm px-2.5 py-2 text-xs font-bold"
            >
              <Trophy className="h-3.5 w-3.5" />
              Results
            </button>
          )}

          <button
            type="button"
            onClick={toggleSound}
            title={soundEnabled ? 'Mute sound' : 'Unmute sound'}
            className="rounded-sm border border-border-warm bg-card-paper p-2 text-ink-muted hover:text-ink"
          >
            {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>

          <CustomizePopover compact />
        </div>
      </div>

      {match.status === 'playing' && !opponentOnline && (
        <div className="flex items-center gap-2 rounded-sm border border-amber-warm/40 bg-amber-soft px-3.5 py-2 text-xs font-bold text-amber-warm">
          <WifiOff className="h-4 w-4 shrink-0" />
          <span>{opponentName} is currently offline — they can rejoin anytime.</span>
        </div>
      )}

      {actionError && (
        <div className="flex items-start gap-2 rounded-sm border border-coral/40 bg-coral-soft px-4 py-2.5 text-xs font-semibold text-coral-dark">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      {feedbackBanner && (
        <div className="flex items-center justify-between gap-2 rounded-sm border border-cobalt/40 bg-cobalt-soft px-4 py-2.5 text-xs font-bold text-cobalt-dark">
          <span>{feedbackBanner}</span>
          <button type="button" onClick={() => setFeedbackBanner(null)} className="underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Main Tabletop Stage */}
      <div className="grid gap-6 lg:grid-cols-12 lg:items-stretch">
        {/* Left/Center Tabletop: Opponent Across -> Your Cards -> Mobile Guess History Underneath */}
        <section className="space-y-5 lg:col-span-8 xl:col-span-9">
          {/* 1. OPPONENT'S BOARD ACROSS FROM YOU */}
          <div className="border-b border-border-warm pb-4">
            <OpponentMiniBoard
              opponentName={opponentName}
              colorHex={opponentBoardColor}
              totalCards={cards.length}
              remainingCards={opponentRemaining}
              online={opponentOnline}
            />
          </div>

          {/* 2. YOUR BOARD CONTROLS (Minimal, no heavy box) */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 bg-tray" />
              <p className="text-xs font-bold uppercase tracking-wider text-ink">
                Your Board:{' '}
                <span className="font-mono text-tray">
                  {myRemaining} / {cards.length}
                </span>{' '}
                standing
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {match.status === 'playing' && undoHistory.length > 0 && (
                <button
                  type="button"
                  onClick={handleUndoFlip}
                  className="inline-flex items-center gap-1 rounded-sm border border-border-warm bg-card-paper px-2.5 py-1 text-[11px] font-bold text-ink hover:bg-tabletop"
                >
                  <Undo2 className="h-3 w-3" />
                  Undo
                </button>
              )}

              <button
                type="button"
                onClick={() => setOnlyStandingFilter((v) => !v)}
                className={`rounded-sm border px-2.5 py-1 text-[11px] font-bold transition ${
                  onlyStandingFilter
                    ? 'border-cobalt bg-cobalt-soft text-cobalt-dark'
                    : 'border-border-warm bg-card-paper text-ink-muted hover:text-ink'
                }`}
              >
                {onlyStandingFilter ? 'Standing Only' : 'Hide Flipped'}
              </button>

              {match.status === 'playing' && flippedIds.length > 0 && (
                <button
                  type="button"
                  onClick={handleResetAllFlips}
                  className="inline-flex items-center gap-1 rounded-sm border border-border-warm bg-card-paper px-2.5 py-1 text-[11px] font-bold text-ink-muted hover:text-ink"
                >
                  <RotateCcw className="h-3 w-3" />
                  Flip All Up
                </button>
              )}
            </div>
          </div>

          {/* 3. YOUR CARDS (Individual Personal Color Borders, Open Table) */}
          <div
            style={customGridStyle}
            className={`grid ${gridGapClass} ${gridColsClass}`}
          >
            {visibleCards.map((card, index) => (
              <FlipCard
                key={card.id}
                label={card.label_snapshot}
                imageUrl={urls[card.storage_path_snapshot]}
                flipped={flippedSet.has(card.id)}
                disabled={match.status !== 'playing'}
                compact={isCompactCards}
                dealIndex={index}
                onClick={() => handleToggleCard(card.id)}
                onZoom={() => setZoomCard(card)}
              />
            ))}
          </div>

          {/* 4. MOBILE ONLY: GUESS HISTORY UNDERNEATH ALL PHOTOS */}
          <div className="border-t border-border-warm pt-4 lg:hidden">
            {renderHistoryCard('mobile')}
          </div>
        </section>

        {/* Right Side Panel (Desktop): Secret Card at Top -> History */}
        <aside className="hidden lg:sticky lg:top-4 lg:col-span-4 lg:flex lg:flex-col lg:gap-4 lg:self-start xl:col-span-3">
          {desktopSecretCard}
          {renderHistoryCard('desktop')}
        </aside>
      </div>

      {/* Desktop Unified Centered Bottom Dock (Aligned strictly to board column — never overlaps right sidebar) */}
      {desktopBottomDockPresence.mounted && (
        <div className="pointer-events-none fixed inset-x-0 bottom-4 z-30 hidden lg:block">
          <div className="mx-auto w-full max-w-7xl px-3 sm:px-5">
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="flex justify-center lg:col-span-8 xl:col-span-9">
                <div
                  data-state={desktopBottomDockPresence.state}
                  className={`wg-surface wg-zoom-dock pointer-events-auto w-full max-w-2xl border-2 p-3.5 shadow-2xl ${
                    isAnsweringQuestion || isFlippingAfterAnswer
                      ? 'border-cobalt'
                      : isStructured && isMyTurn && match.turn_phase === 'ask'
                        ? 'border-coral'
                        : 'border-border-warm'
                  }`}
                >
                  {renderDesktopBottomDock()}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Fixed Bottom Stack: Slide-Out Secret Card (Bottom-Right) + Flush Bottom Guess Box */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 lg:hidden">
        {/* Clean Mobile Secret Card — black border, zero overlays, full-height thin side arrow */}
        {mySecretCard && (
          <div className="flex justify-end overflow-hidden pb-2">
            <div
              className={`pointer-events-auto flex items-stretch pr-2 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform ${
                mobileSecretMinimized ? 'translate-x-[6.5rem]' : 'translate-x-0'
              }`}
            >
              {/* Thin full-height pull-out / minimize tab across the entire left border */}
              <button
                type="button"
                onClick={() => setMobileSecretMinimized((v) => !v)}
                aria-label={
                  mobileSecretMinimized ? 'Show your secret card' : 'Minimize your secret card'
                }
                title={mobileSecretMinimized ? 'Show secret card' : 'Hide to side'}
                className="flex h-24 w-5 shrink-0 items-center justify-center rounded-l-sm border-y-2 border-l-2 border-black bg-card-paper text-ink shadow-md transition-colors active:bg-tabletop"
              >
                <ChevronRight
                  className={`h-3.5 w-3.5 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    mobileSecretMinimized ? 'rotate-180' : 'rotate-0'
                  }`}
                />
              </button>

              {/* Clean photo button — tap to enlarge, black border, no title or overlay */}
              <button
                type="button"
                tabIndex={mobileSecretMinimized ? -1 : 0}
                onClick={() => setZoomCard(mySecretCard)}
                aria-label="Enlarge your secret card"
                className="h-24 w-24 shrink-0 overflow-hidden rounded-r-sm border-y-2 border-r-2 border-l border-black bg-tabletop shadow-lg"
              >
                {urls[mySecretCard.storage_path_snapshot] ? (
                  <img
                    src={urls[mySecretCard.storage_path_snapshot]}
                    alt="Your secret card"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center">
                    <Loader2 className="h-5 w-5 animate-spin text-ink-muted" />
                  </div>
                )}
              </button>
            </div>
          </div>
        )}

        {/* Flush Bottom-Connected Guess Box on Mobile */}
        {match.status === 'playing' && (
          <div className="pointer-events-auto border-t-2 border-border-warm bg-card-paper/98 px-3 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] shadow-[0_-4px_16px_rgba(0,0,0,0.08)] backdrop-blur-md">
            {renderGuessBox('mobile')}
          </div>
        )}
      </div>

      {/* Suspense Overlay during Final Guess Beat */}
      {suspensePresence.mounted && (
        <div
          data-state={suspensePresence.state}
          className="wg-backdrop fixed inset-0 z-[55] flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
        >
          <div
            data-state={suspensePresence.state}
            className="wg-surface wg-modal px-8 py-6 text-center"
          >
            <Loader2 className="mx-auto h-8 w-8 animate-spin text-coral" />
            <p className="mt-3 font-display text-xl font-bold text-ink">
              Checking &ldquo;{lastSuspenseLabel}&rdquo;...
            </p>
          </div>
        </div>
      )}

      {/* Card Zoom Lightbox (Works for BOTH board cards AND Your Secret Card; keeps active Q/A pinned at bottom!) */}
      <CardZoomModal
        open={Boolean(zoomCard)}
        label={zoomCard?.label_snapshot ?? ''}
        imageUrl={zoomCard ? urls[zoomCard.storage_path_snapshot] : undefined}
        bottomBar={
          isAnsweringQuestion
            ? renderAnswerControls({ showCheckSecret: false, closeZoomOnSubmit: true })
            : isFlippingAfterAnswer
              ? renderQaReferenceBar()
              : undefined
        }
        onClose={() => setZoomCard(null)}
      />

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
      {match.status === 'finished' && (
        <GameOverModal
          open={showGameOverModal}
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
      <div
        className={`rounded-sm px-3 py-2 text-xs ${
          isMe ? 'bg-coral-soft text-ink' : 'bg-cobalt-soft text-ink'
        }`}
      >
        <span className="font-bold">{actor} asked:</span> {String(payload.text ?? '')}
      </div>
    );
  }

  if (event.event_type === 'answer') {
    const rawAns = String(payload.answer ?? '');
    const lower = rawAns.trim().toLowerCase();
    const isYes = lower === 'yes';
    const isNo = lower === 'no';
    return (
      <div className="flex items-start gap-1.5 rounded-sm bg-tabletop px-3 py-1.5 text-xs font-bold text-ink">
        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sage" />
        <span className="min-w-0 break-words">
          {actor} answered:{' '}
          {isYes || isNo ? (
            <span className={isYes ? 'text-sage' : 'text-coral'}>{lower.toUpperCase()}</span>
          ) : (
            <span className="font-semibold text-ink">&ldquo;{rawAns}&rdquo;</span>
          )}
        </span>
      </div>
    );
  }

  if (event.event_type === 'guess') {
    const correct = Boolean(payload.correct);
    const label = String(payload.label ?? 'a character');
    return (
      <div
        className={`rounded-sm px-3 py-2 text-xs font-bold ${
          correct ? 'bg-sage-soft text-sage' : 'bg-coral-soft text-coral-dark'
        }`}
      >
        {actor} guessed <strong>{label}</strong> — {correct ? 'CORRECT!' : 'Wrong!'}
      </div>
    );
  }

  if (event.event_type === 'chat') {
    return (
      <div className="rounded-sm bg-tabletop px-3 py-2 text-xs text-ink">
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

  return <p className="text-center text-[11px] font-medium text-ink-muted">{text}</p>;
}
