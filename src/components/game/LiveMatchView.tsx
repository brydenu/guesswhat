import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronRight,
  Clock,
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
  Search,
  Send,
  Shuffle,
  SmilePlus,
  Star,
  Target,
  ThumbsDown,
  ThumbsUp,
  Trophy,
  Undo2,
  WifiOff,
  X,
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
  playTick,
  playWrongBuzzer,
} from '../../lib/sound';
import { supabase } from '../../lib/supabase';
import type { Tables } from '../../types/database';
import CustomizePopover from '../CustomizePopover';
import CardPhoto from '../CardPhoto';
import CardZoomModal from './CardZoomModal';
import FlipCard from './FlipCard';
import GameOverModal from './GameOverModal';
import GuessModal from './GuessModal';
import OpponentMiniBoard from './OpponentMiniBoard';
import SecretPickView from './SecretPickView';
import SessionScorePill, { type SessionScore } from './SessionScorePill';

type MatchRow = Tables<'matches'>;
type MatchCardRow = Tables<'match_cards'>;
type MatchEventRow = Tables<'match_events'>;

const QUICK_REACTIONS = [
  { id: 'nice', label: 'Nice!' },
  { id: 'whoa', label: 'Whoa!' },
  { id: 'hmm', label: 'Hmm...' },
  { id: 'close', label: 'So Close!' },
  { id: 'haha', label: 'Haha!' },
  { id: 'gg', label: 'GG!' },
] as const;

interface FloatingReaction {
  uid: string;
  label: string;
  senderName: string;
  isMine: boolean;
}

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
  failedPaths?: Set<string>;
  currentUserId: string;
  hostProfile: SeatProfile | null;
  guestProfile: SeatProfile | null;
  onlineUserIds: Set<string>;
  sessionScore: SessionScore;
  onMatchUpdated: (updated: MatchRow) => void;
}

export default function LiveMatchView({
  match,
  cards,
  urls,
  failedPaths,
  currentUserId,
  hostProfile,
  guestProfile,
  onlineUserIds,
  sessionScore,
  onMatchUpdated,
}: LiveMatchViewProps) {
  const navigate = useNavigate();
  const { trayColor, cardsPerRow, reducedMotion } = useTheme();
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
  const [mySecondSecretCardId, setMySecondSecretCardId] = useState<number | null>(null);
  const [opponentSecretCardId, setOpponentSecretCardId] = useState<number | null>(null);
  const [opponentSecondSecretCardId, setOpponentSecondSecretCardId] = useState<number | null>(null);
  const [hideSecret, setHideSecret] = useState(false);

  // Live Turn Timer state
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const timeoutEnforcedForTurnRef = useRef<string | null>(null);
  const timerBuzzPlayedForTurnRef = useRef<string | null>(null);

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

  // Phase D: History/Chat Tab, Suspect Stars, Local Board Search & Shuffle, Quick Reactions
  const [historyTab, setHistoryTab] = useState<'qa' | 'chat'>('qa');
  const historyTabRef = useRef(historyTab);
  useEffect(() => {
    historyTabRef.current = historyTab;
  }, [historyTab]);
  const [unreadChatCount, setUnreadChatCount] = useState(0);

  const [starredIds, setStarredIds] = useState<number[]>(() => {
    try {
      const raw = window.localStorage.getItem(`wg-stars-${match.id}`);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((n): n is number => typeof n === 'number') : [];
    } catch {
      return [];
    }
  });
  const [boardSearch, setBoardSearch] = useState('');
  const [shuffledCardIds, setShuffledCardIds] = useState<number[] | null>(null);

  const [reactionMenuOpen, setReactionMenuOpen] = useState(false);
  const desktopReactionMenuRef = useRef<HTMLDivElement>(null);
  const mobileReactionMenuRef = useRef<HTMLDivElement>(null);
  const reactionMenuPresence = useAnimatedPresence(reactionMenuOpen, 140);
  const [floatingReactions, setFloatingReactions] = useState<FloatingReaction[]>([]);
  const fxChannelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const lastReactionSentAtRef = useRef(0);

  // Sync starred cards when navigating between matches (e.g. instant rematch)
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(`wg-stars-${match.id}`);
      if (!raw) {
        setStarredIds([]);
      } else {
        const parsed = JSON.parse(raw);
        setStarredIds(
          Array.isArray(parsed) ? parsed.filter((n): n is number => typeof n === 'number') : []
        );
      }
    } catch {
      setStarredIds([]);
    }
    setShuffledCardIds(null);
    setBoardSearch('');
    setUnreadChatCount(0);
  }, [match.id]);

  // Persist suspect stars locally per match
  useEffect(() => {
    try {
      window.localStorage.setItem(`wg-stars-${match.id}`, JSON.stringify(starredIds));
    } catch {
      // ignore storage quota errors
    }
  }, [match.id, starredIds]);

  // Browser tab "(Your Turn!)" / "(Answer!)" alert
  useEffect(() => {
    if (match.status === 'picking') {
      document.title = '(Pick Secret) WhoGuesser';
    } else if (match.status === 'playing' && match.game_mode === 'structured') {
      const waitingOnMyAnswer =
        match.turn_phase === 'answer' && match.current_turn_user_id !== currentUserId;
      const waitingOnMyTurn =
        match.current_turn_user_id === currentUserId &&
        (match.turn_phase === 'ask' || match.turn_phase === 'flip_or_guess');

      if (waitingOnMyAnswer) {
        document.title = '(Answer!) WhoGuesser';
      } else if (waitingOnMyTurn) {
        document.title = '(Your Turn!) WhoGuesser';
      } else {
        document.title = 'WhoGuesser';
      }
    } else {
      document.title = 'WhoGuesser';
    }

    return () => {
      document.title = 'WhoGuesser';
    };
  }, [
    match.status,
    match.game_mode,
    match.turn_phase,
    match.current_turn_user_id,
    currentUserId,
  ]);

  // Close reaction popover on outside click / Escape
  useEffect(() => {
    if (!reactionMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      const inDesktop = desktopReactionMenuRef.current?.contains(target) ?? false;
      const inMobile = mobileReactionMenuRef.current?.contains(target) ?? false;
      if (!inDesktop && !inMobile) {
        setReactionMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setReactionMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [reactionMenuOpen]);

  // Ephemeral Quick Reactions channel (Realtime Broadcast, zero DB writes)
  const pushFloatingReaction = useCallback(
    (label: string, senderName: string, isMine: boolean) => {
      const uid = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setFloatingReactions((prev) => [...prev.slice(-4), { uid, label, senderName, isMine }]);
      window.setTimeout(() => {
        setFloatingReactions((prev) => prev.filter((item) => item.uid !== uid));
      }, 2450);
    },
    []
  );

  useEffect(() => {
    const fxChannel = supabase
      .channel(`room-fx:${match.id}`, {
        config: { broadcast: { self: false } },
      })
      .on('broadcast', { event: 'reaction' }, ({ payload }) => {
        const data = payload as {
          label?: string;
          senderName?: string;
          senderId?: string;
        } | null;
        if (!data?.label || data.senderId === currentUserId) return;
        playTick();
        pushFloatingReaction(data.label, data.senderName || opponentName, false);
      })
      .subscribe();

    fxChannelRef.current = fxChannel;
    return () => {
      fxChannelRef.current = null;
      void supabase.removeChannel(fxChannel);
    };
  }, [match.id, currentUserId, opponentName, pushFloatingReaction]);

  const handleSendReaction = (label: string) => {
    const now = Date.now();
    if (now - lastReactionSentAtRef.current < 650) return;
    lastReactionSentAtRef.current = now;
    setReactionMenuOpen(false);
    playTick();
    pushFloatingReaction(label, myName, true);
    void fxChannelRef.current?.send({
      type: 'broadcast',
      event: 'reaction',
      payload: { label, senderName: myName, senderId: currentUserId },
    });
  };

  const starredSet = useMemo(() => new Set(starredIds), [starredIds]);

  const handleToggleStar = (cardId: number) => {
    playTick();
    setStarredIds((prev) =>
      prev.includes(cardId) ? prev.filter((id) => id !== cardId) : [...prev, cardId]
    );
  };

  const handleShuffleBoard = () => {
    playTick();
    const ids = cards.map((c) => c.id);
    for (let i = ids.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    setShuffledCardIds(ids);
  };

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
      supabase
        .from('match_secrets')
        .select('user_id, secret_match_card_id, second_secret_match_card_id')
        .eq('match_id', match.id),
      supabase
        .from('match_events')
        .select('*')
        .eq('match_id', match.id)
        .order('created_at', { ascending: true }),
    ]);

    if (stateRes.data) setFlippedIds(stateRes.data.flipped_card_ids ?? []);

    if (secretsRes.data) {
      const mine = secretsRes.data.find((s) => s.user_id === currentUserId);
      if (mine) {
        setMySecretCardId(mine.secret_match_card_id);
        setMySecondSecretCardId(mine.second_secret_match_card_id);
      }
      const theirs = secretsRes.data.find((s) => s.user_id !== currentUserId);
      if (theirs) {
        setOpponentSecretCardId(theirs.secret_match_card_id);
        setOpponentSecondSecretCardId(theirs.second_secret_match_card_id);
      }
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
              } else if (nextEvent.event_type === 'chat') {
                playTick();
                if (historyTabRef.current !== 'chat') {
                  setUnreadChatCount((c) => c + 1);
                }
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

  // Turn Timer countdown & optional server-verified auto_pass / forfeit enforcement
  useEffect(() => {
    if (
      match.status !== 'playing' ||
      match.game_mode !== 'structured' ||
      !match.turn_timer_seconds ||
      !match.turn_started_at
    ) {
      setSecondsLeft(null);
      return;
    }

    const turnKey = `${match.id}:${match.turn_started_at}:${match.turn_phase}`;
    const deadlineMs =
      new Date(match.turn_started_at).getTime() + match.turn_timer_seconds * 1000;
    const isClockOnMe =
      match.turn_phase === 'answer'
        ? match.current_turn_user_id !== currentUserId
        : match.current_turn_user_id === currentUserId;

    const tick = () => {
      const remaining = Math.max(0, Math.ceil((deadlineMs - Date.now()) / 1000));
      setSecondsLeft(remaining);

      if (remaining === 0) {
        if (isClockOnMe && timerBuzzPlayedForTurnRef.current !== turnKey) {
          timerBuzzPlayedForTurnRef.current = turnKey;
          playWrongBuzzer();
        }
        if (
          match.turn_timer_action !== 'soft' &&
          timeoutEnforcedForTurnRef.current !== turnKey
        ) {
          timeoutEnforcedForTurnRef.current = turnKey;
          void supabase
            .rpc('enforce_turn_timeout', { p_match_id: match.id })
            .then(({ data }) => {
              if (data) onMatchUpdated(data);
            });
        }
      }
    };

    tick();
    const interval = window.setInterval(tick, 300);
    return () => window.clearInterval(interval);
  }, [
    match.id,
    match.status,
    match.game_mode,
    match.turn_timer_seconds,
    match.turn_timer_action,
    match.turn_started_at,
    match.turn_phase,
    match.current_turn_user_id,
    currentUserId,
    onMatchUpdated,
  ]);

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

  const handleConfirmGuess = async (cardId: number, secondCardId?: number) => {
    const guessedCard = cardsById.get(cardId);
    const secondCard = secondCardId ? cardsById.get(secondCardId) : null;
    const guessDisplay = match.hide_card_names
      ? secondCard
        ? '2 Secret Cards'
        : 'Secret Card'
      : secondCard
        ? `${guessedCard?.label_snapshot ?? 'Card 1'} & ${secondCard.label_snapshot}`
        : guessedCard?.label_snapshot ?? 'Final Guess';

    setSubmittingAction(true);
    setActionError(null);
    setFeedbackBanner(null);
    setGuessModalOpen(false);

    if (!reducedMotion) {
      setSuspenseLabel(guessDisplay);
      playGuessSuspense();
    }

    const suspenseDelay = reducedMotion
      ? Promise.resolve()
      : new Promise((resolve) => window.setTimeout(resolve, 560));

    const [rpcRes] = await Promise.all([
      supabase.rpc('submit_guess', {
        p_match_id: match.id,
        p_guessed_match_card_id: cardId,
        p_second_guessed_match_card_id: secondCardId ?? undefined,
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
      partial?: boolean;
      bonus_turn?: boolean;
      match_finished?: boolean;
    } | null;

    if (result && result.correct && result.partial && !result.match_finished) {
      playAnswerTone('yes');
      setFeedbackBanner(
        result.bonus_turn
          ? `Found 1 of 2 secrets (${guessDisplay})! Bonus turn — go again!`
          : `Found 1 of 2 secrets (${guessDisplay})! Turn passed.`
      );
    } else if (result && !result.correct && !result.match_finished) {
      playWrongBuzzer();
      setWrongShake(true);
      window.setTimeout(() => setWrongShake(false), 420);
      if (!secondCardId) {
        setFlippedIds((prev) => (prev.includes(cardId) ? prev : [...prev, cardId]));
      }
      setFeedbackBanner(
        `Not ${guessDisplay}!${
          !secondCardId ? ' Flipped down' : ''
        }${match.game_mode === 'structured' ? ' and turn passed.' : '.'}`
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
          failedPaths={failedPaths}
          secretCount={match.secret_count}
          hideCardNames={match.hide_card_names}
          mySecretCardId={mySecretCardId}
          mySecondSecretCardId={mySecondSecretCardId}
          opponentName={opponentName}
          onPicked={(cardId, secondId) => {
            setMySecretCardId(cardId);
            setMySecondSecretCardId(secondId);
          }}
        />
      </div>
    );
  }

  const isStructured = match.game_mode === 'structured';
  const isDoubleSecret = match.secret_count === 2;
  const hideNamesNow = Boolean(match.hide_card_names && match.status !== 'finished');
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

  const myQuestionsAskedCount = events.filter(
    (e) => e.event_type === 'question' && e.actor_id === currentUserId
  ).length;
  const questionsRemaining =
    isStructured && match.question_limit !== null
      ? Math.max(0, match.question_limit - myQuestionsAskedCount)
      : null;
  const outOfQuestions = questionsRemaining !== null && questionsRemaining <= 0;

  const myFoundSecretIds = new Set<number>();
  for (const ev of events) {
    if (ev.event_type === 'guess' && ev.actor_id === currentUserId) {
      const p = ev.payload as { card_id?: number; correct?: boolean } | null;
      if (p?.correct && typeof p.card_id === 'number') {
        myFoundSecretIds.add(p.card_id);
      }
    }
  }

  const latestQuestionEvent = [...events].reverse().find((e) => e.event_type === 'question');
  const latestQuestionText =
    (latestQuestionEvent?.payload as { text?: string } | null)?.text ?? '';
  const latestAnswerEvent = [...events].reverse().find((e) => e.event_type === 'answer');
  const latestAnswerRaw = String(
    (latestAnswerEvent?.payload as { answer?: string } | null)?.answer ?? ''
  ).trim();

  const mySecretCard = mySecretCardId ? cardsById.get(mySecretCardId) ?? null : null;
  const mySecondSecretCard = mySecondSecretCardId
    ? cardsById.get(mySecondSecretCardId) ?? null
    : null;
  const opponentSecretCard = opponentSecretCardId
    ? cardsById.get(opponentSecretCardId) ?? null
    : null;
  const opponentSecondSecretCard = opponentSecondSecretCardId
    ? cardsById.get(opponentSecondSecretCardId) ?? null
    : null;

  const myRemaining = Math.max(0, cards.length - flippedIds.length);
  const opponentRemaining = isHost ? match.guest_remaining_count : match.host_remaining_count;

  const orderedCards = shuffledCardIds
    ? shuffledCardIds
        .map((id) => cardsById.get(id))
        .filter((c): c is MatchCardRow => Boolean(c))
    : cards;
  const searchTrimmed = !hideNamesNow ? boardSearch.trim().toLowerCase() : '';
  const visibleCards = orderedCards.filter((c) => {
    if (onlyStandingFilter && flippedSet.has(c.id)) return false;
    if (searchTrimmed && !c.label_snapshot.toLowerCase().includes(searchTrimmed)) return false;
    return true;
  });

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
      <div
        className="flex items-start justify-between gap-2 rounded-sm border-l-4 px-3 py-2"
        style={{
          borderLeftColor: opponentBoardColor,
          backgroundColor: `color-mix(in srgb, ${opponentBoardColor} 14%, transparent)`,
        }}
      >
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">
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
      <div
        className="flex flex-wrap items-center justify-between gap-2 rounded-sm border-l-4 px-3 py-2"
        style={{
          borderLeftColor: trayColor,
          backgroundColor: `color-mix(in srgb, ${trayColor} 14%, transparent)`,
        }}
      >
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
        <div
          className="wg-turn-sweep rounded-sm border-l-4 px-3 py-2"
          style={{
            borderLeftColor: trayColor,
            backgroundColor: `color-mix(in srgb, ${trayColor} 14%, transparent)`,
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">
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
              {outOfQuestions
                ? 'Question limit reached — make your guess!'
                : 'Your Turn — Ask a question or make a guess'}
            </span>
            <div className="flex items-center gap-2">
              {isDoubleSecret && match.double_secret_guess_mode !== 'both_at_once' && (
                <span className="rounded-sm bg-sage-soft px-2 py-0.5 font-mono text-[10px] font-bold text-sage">
                  {myFoundSecretIds.size}/2 Found
                </span>
              )}
              {questionsRemaining !== null && (
                <span
                  className={`rounded-sm px-2 py-0.5 font-mono text-[10px] font-bold ${
                    outOfQuestions
                      ? 'bg-coral-soft text-coral-dark'
                      : 'bg-tabletop text-ink-muted'
                  }`}
                >
                  {questionsRemaining} {questionsRemaining === 1 ? 'Q' : 'Qs'} left
                </span>
              )}
            </div>
          </div>
          {outOfQuestions ? (
            <button
              type="button"
              disabled={!canGuessNow || submittingAction}
              onClick={() => setGuessModalOpen(true)}
              className="wg-btn-primary flex w-full items-center justify-center gap-1.5 rounded-sm px-4 py-2.5 text-xs font-bold uppercase tracking-wider disabled:opacity-40"
            >
              <Target className="h-4 w-4" />
              Make Final Guess
            </button>
          ) : (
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
          )}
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
        <div
          className="wg-turn-sweep rounded-sm border-l-4 px-3 py-2.5"
          style={{
            borderLeftColor: trayColor,
            backgroundColor: `color-mix(in srgb, ${trayColor} 14%, transparent)`,
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">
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

        {isStructured && isMyTurn && match.turn_phase === 'ask' && !outOfQuestions && (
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
                questionsRemaining !== null
                  ? `Ask (${questionsRemaining} left)...`
                  : match.allow_free_text_answers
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

        {isStructured && isMyTurn && match.turn_phase === 'ask' && outOfQuestions && (
          <p className="text-center text-[11px] font-bold text-coral-dark">
            Question limit reached — make your guess!
          </p>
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

  const qaEvents = events.filter((e) => e.event_type !== 'chat');
  const questionCount = events.filter((e) => e.event_type === 'question').length;
  const chatEvents = events.filter((e) => e.event_type === 'chat');

  const renderHistoryCard = (variant: 'desktop' | 'mobile') => {
    const displayedEvents = historyTab === 'chat' ? chatEvents : qaEvents;

    return (
      <div className="wg-card flex flex-col p-4">
        <div className="flex items-center gap-2 border-b border-border-warm pb-2.5">
          <div className="grid min-w-0 flex-1 grid-cols-2 gap-1 rounded-sm bg-tabletop p-0.5">
            <button
              type="button"
              onClick={() => setHistoryTab('qa')}
              className={`rounded-sm px-2 py-1 font-mono text-[11px] font-bold uppercase tracking-wider transition ${
                historyTab === 'qa'
                  ? 'bg-card-paper text-ink shadow-xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              {isStructured ? `Q&A (${questionCount})` : `Log (${qaEvents.length})`}
            </button>
            <button
              type="button"
              onClick={() => {
                setHistoryTab('chat');
                setUnreadChatCount(0);
              }}
              className={`inline-flex items-center justify-center gap-1 rounded-sm px-2 py-1 font-mono text-[11px] font-bold uppercase tracking-wider transition ${
                historyTab === 'chat'
                  ? 'bg-card-paper text-ink shadow-xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              <span>Chat</span>
              {unreadChatCount > 0 ? (
                <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-coral px-1 text-[9px] font-extrabold text-white">
                  {unreadChatCount}
                </span>
              ) : (
                chatEvents.length > 0 && (
                  <span className="text-[10px] opacity-70">({chatEvents.length})</span>
                )
              )}
            </button>
          </div>

          {/* Square Quick Reaction Button */}
          <div
            ref={variant === 'desktop' ? desktopReactionMenuRef : mobileReactionMenuRef}
            className="relative shrink-0"
          >
            <button
              type="button"
              onClick={() => setReactionMenuOpen((v) => !v)}
              aria-expanded={reactionMenuOpen}
              title="Send a quick reaction"
              aria-label="Send a quick reaction"
              className={`inline-flex h-7 w-7 items-center justify-center rounded-sm border transition ${
                reactionMenuOpen
                  ? 'border-cobalt bg-cobalt-soft text-cobalt-dark'
                  : 'border-border-warm bg-tabletop text-ink-muted hover:border-cobalt hover:bg-card-paper hover:text-ink'
              }`}
            >
              <SmilePlus className="h-3.5 w-3.5" />
            </button>

            {reactionMenuPresence.mounted && (
              <div
                data-state={reactionMenuPresence.state}
                className="wg-surface wg-popover absolute right-0 top-9 z-50 w-48 p-2"
              >
                <p className="mb-1.5 px-1 font-mono text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                  Quick Reaction
                </p>
                <div className="grid grid-cols-2 gap-1">
                  {QUICK_REACTIONS.map((rx) => (
                    <button
                      key={rx.id}
                      type="button"
                      onClick={() => handleSendReaction(rx.label)}
                      className="rounded-sm border border-border-warm bg-tabletop px-2 py-1.5 text-xs font-bold text-ink transition hover:border-cobalt hover:bg-cobalt-soft hover:text-cobalt-dark"
                    >
                      {rx.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        <div
          className={`mt-3 space-y-2 overflow-y-auto pr-1 ${
            variant === 'desktop' ? 'max-h-72' : 'max-h-80'
          }`}
        >
          {displayedEvents.length === 0 ? (
            <p className="py-4 text-center text-xs text-ink-muted">
              {historyTab === 'chat'
                ? 'No chat messages yet. Say hi!'
                : 'Match started!'}
            </p>
          ) : (
            displayedEvents.map((ev) => (
              <EventBubble
                key={ev.id}
                event={ev}
                currentUserId={currentUserId}
                myName={myName}
                opponentName={opponentName}
                myColorHex={trayColor}
                opponentColorHex={opponentBoardColor}
                hideCardNames={hideNamesNow}
              />
            ))
          )}
          <div ref={variant === 'desktop' ? eventsEndRef : undefined} />
        </div>

        {historyTab === 'chat' && match.status === 'playing' && (
          <form
            onSubmit={(e) => void handleSendChat(e)}
            className="mt-3 flex items-center gap-1.5 border-t border-border-warm pt-2.5"
          >
            <input
              type="text"
              maxLength={240}
              value={chatText}
              onChange={(e) => setChatText(e.target.value)}
              placeholder={`Chat with ${opponentName}...`}
              className="min-w-0 flex-1 rounded-sm border border-border-warm bg-tabletop px-2.5 py-1.5 text-xs text-ink outline-none focus:border-cobalt focus:bg-card-paper"
            />
            <button
              type="submit"
              disabled={!chatText.trim()}
              aria-label="Send chat message"
              className="wg-btn-secondary shrink-0 rounded-sm p-2 disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        )}
      </div>
    );
  };

  const mySecretCardsList = [mySecretCard, mySecondSecretCard].filter(
    (c): c is MatchCardRow => Boolean(c)
  );

  const desktopSecretCard = (
    <div className="wg-card overflow-hidden border-2 border-ink/75">
      {/* Header across the top */}
      <div className="flex items-center justify-center border-b border-ink/25 bg-tabletop/60 px-4 py-2.5">
        <span className="font-mono text-[11px] font-bold uppercase tracking-widest text-ink">
          {isDoubleSecret ? 'Your Secret Cards' : 'Your Secret Card'}
        </span>
      </div>

      <div className="flex flex-col items-center py-4">
        {mySecretCardsList.length > 0 ? (
          <>
            {isDoubleSecret && mySecretCardsList.length > 1 ? (
              <div className="grid w-[90%] grid-cols-2 gap-2">
                {mySecretCardsList.map((secretCard) => (
                  <div
                    key={secretCard.id}
                    className="overflow-hidden rounded-sm border-2 border-ink/75 bg-card-paper shadow-sm"
                  >
                    {hideSecret ? (
                      <div className="flex aspect-square w-full flex-col items-center justify-center bg-tabletop px-2 text-center">
                        <EyeOff className="h-5 w-5 text-ink-muted" />
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setZoomCard(secretCard)}
                        title="Click image to enlarge"
                        aria-label="Enlarge secret card"
                        className="group relative block aspect-square w-full overflow-hidden bg-tabletop focus:outline-none"
                      >
                        <CardPhoto
                          src={urls[secretCard.storage_path_snapshot]}
                          alt={hideNamesNow ? 'Secret card' : secretCard.label_snapshot}
                          unavailable={failedPaths?.has(secretCard.storage_path_snapshot)}
                          className="h-full w-full object-cover transition duration-200 group-hover:scale-[1.03]"
                        />
                      </button>
                    )}
                    {!hideNamesNow && (
                      <div className="border-t-2 border-ink/75 bg-card-paper px-1.5 py-1.5 text-center">
                        <p className="truncate font-display text-xs font-bold leading-tight text-ink">
                          {hideSecret ? 'Hidden' : secretCard.label_snapshot}
                        </p>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              /* Framed Single Secret Card — 90% wide, theme-adaptive neutral frame, photo + title bar underneath */
              <div className="w-[90%] overflow-hidden rounded-sm border-2 border-ink/75 bg-card-paper shadow-sm">
                {hideSecret ? (
                  <div className="flex aspect-square w-full flex-col items-center justify-center bg-tabletop px-4 text-center">
                    <EyeOff className="h-6 w-6 text-ink-muted" />
                    <p className="mt-2 text-xs font-bold text-ink">Card Hidden</p>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setZoomCard(mySecretCardsList[0])}
                    title="Click image to enlarge"
                    aria-label={
                      hideNamesNow
                        ? 'Enlarge secret card'
                        : `Enlarge ${mySecretCardsList[0].label_snapshot}`
                    }
                    className="group relative block aspect-square w-full overflow-hidden bg-tabletop focus:outline-none"
                  >
                    <CardPhoto
                      src={urls[mySecretCardsList[0].storage_path_snapshot]}
                      alt={hideNamesNow ? 'Secret card' : mySecretCardsList[0].label_snapshot}
                      unavailable={failedPaths?.has(mySecretCardsList[0].storage_path_snapshot)}
                      showUnavailableLabel
                      className="h-full w-full object-cover transition duration-200 group-hover:scale-[1.03]"
                    />
                  </button>
                )}

                {!hideNamesNow && (
                  <div className="border-t-2 border-ink/75 bg-card-paper px-3 py-2 text-center">
                    <p
                      className="truncate font-display text-base font-bold leading-tight text-ink"
                      title={hideSecret ? 'Hidden' : mySecretCardsList[0].label_snapshot}
                    >
                      {hideSecret ? 'Hidden' : mySecretCardsList[0].label_snapshot}
                    </p>
                  </div>
                )}
              </div>
            )}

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
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-ink-muted">Deck</span>
                    <span className="truncate font-bold text-ink">
                      {match.board_title_snapshot ?? 'Custom Mix'} ({cards.length})
                    </span>
                  </div>
                  {(sessionScore.roundsCompleted > 0 || sessionScore.bestOf) && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-ink-muted">
                        {sessionScore.bestOf ? `Best of ${sessionScore.bestOf}` : 'Session'}
                      </span>
                      <span className="font-mono font-bold text-ink">
                        {sessionScore.myWins} – {sessionScore.opponentWins}
                      </span>
                    </div>
                  )}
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
                  {match.hide_card_names && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-ink-muted">Card Names</span>
                      <span className="font-bold text-cobalt-dark">Hidden (No-Names)</span>
                    </div>
                  )}
                  {isDoubleSecret && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-ink-muted">Double Secret</span>
                      <span className="font-bold text-ink">
                        {match.double_secret_guess_mode === 'bonus_turn'
                          ? 'Bonus Turn'
                          : match.double_secret_guess_mode === 'both_at_once'
                            ? 'Both at Once'
                            : 'One by One'}
                      </span>
                    </div>
                  )}
                  {isStructured && match.question_limit && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-ink-muted">Question Limit</span>
                      <span className="font-mono font-bold text-ink">
                        {questionsRemaining} / {match.question_limit} left
                      </span>
                    </div>
                  )}
                  {isStructured && match.turn_timer_seconds && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-ink-muted">Turn Timer</span>
                      <span className="font-mono font-bold text-ink">
                        {match.turn_timer_seconds}s ({match.turn_timer_action.replace('_', ' ')})
                      </span>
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

          {(sessionScore.roundsCompleted > 0 || sessionScore.bestOf) && (
            <SessionScorePill
              score={sessionScore}
              myName={myName}
              opponentName={opponentName}
              variant="compact"
            />
          )}

          {secondsLeft !== null && (
            <span
              title={`Turn timer (${match.turn_timer_action.replace('_', ' ')})`}
              className={`inline-flex items-center gap-1 rounded-sm border px-2 py-1 font-mono text-xs font-bold transition ${
                secondsLeft === 0
                  ? 'animate-pulse border-coral bg-coral text-white'
                  : secondsLeft <= 10
                    ? 'border-coral bg-coral-soft text-coral-dark'
                    : 'border-border-warm bg-card-paper text-ink'
              }`}
            >
              <Clock className="h-3 w-3" />
              {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, '0')}
            </span>
          )}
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
              {starredIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setStarredIds([])}
                  title="Clear all suspect stars"
                  className="inline-flex items-center gap-1 rounded-sm border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-bold text-amber-600 transition hover:bg-amber-500/20"
                >
                  <Star className="h-2.5 w-2.5 fill-current" />
                  {starredIds.length}
                  <X className="h-2.5 w-2.5" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {cards.length >= 16 && !hideNamesNow && (
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-ink-muted" />
                  <input
                    type="text"
                    value={boardSearch}
                    onChange={(e) => setBoardSearch(e.target.value)}
                    placeholder="Find card..."
                    aria-label="Search cards on board"
                    className="w-28 rounded-sm border border-border-warm bg-card-paper py-1 pl-6 pr-6 text-[11px] font-medium text-ink outline-none transition focus:w-36 focus:border-cobalt sm:w-32 sm:focus:w-40"
                  />
                  {boardSearch && (
                    <button
                      type="button"
                      onClick={() => setBoardSearch('')}
                      aria-label="Clear card search"
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={handleShuffleBoard}
                title="Shuffle your local board order"
                className={`inline-flex items-center gap-1 rounded-sm border px-2.5 py-1 text-[11px] font-bold transition ${
                  shuffledCardIds
                    ? 'border-cobalt bg-cobalt-soft text-cobalt-dark'
                    : 'border-border-warm bg-card-paper text-ink-muted hover:text-ink'
                }`}
              >
                <Shuffle className="h-3 w-3" />
                Shuffle
              </button>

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
                  Unflip All
                </button>
              )}
            </div>
          </div>

          {/* 3. YOUR CARDS (Individual Personal Color Borders, Open Table) */}
          {visibleCards.length === 0 ? (
            <div className="rounded-sm border border-dashed border-border-warm bg-card-paper px-4 py-10 text-center text-xs font-medium text-ink-muted">
              No cards match your current filter.
            </div>
          ) : (
            <div
              style={customGridStyle}
              className={`grid ${gridGapClass} ${gridColsClass}`}
            >
              {visibleCards.map((card, index) => (
                <FlipCard
                  key={card.id}
                  label={card.label_snapshot}
                  imageUrl={urls[card.storage_path_snapshot]}
                  imageUnavailable={failedPaths?.has(card.storage_path_snapshot)}
                  hideName={hideNamesNow}
                  foundSecret={myFoundSecretIds.has(card.id)}
                  starred={starredSet.has(card.id)}
                  flipped={flippedSet.has(card.id)}
                  disabled={match.status !== 'playing'}
                  compact={isCompactCards}
                  dealIndex={index}
                  onClick={() => handleToggleCard(card.id)}
                  onZoom={() => setZoomCard(card)}
                  onToggleStar={
                    match.status === 'playing' ? () => handleToggleStar(card.id) : undefined
                  }
                />
              ))}
            </div>
          )}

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
        {/* Clean Mobile Secret Card(s) — thin black border, zero overlays, full-height thin side arrow */}
        {mySecretCardsList.length > 0 && (
          <div className="flex justify-end overflow-hidden pb-2">
            <div
              className={`pointer-events-auto flex items-stretch pr-2 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform ${
                mobileSecretMinimized
                  ? mySecretCardsList.length > 1
                    ? 'translate-x-[10.75rem]'
                    : 'translate-x-[6.5rem]'
                  : 'translate-x-0'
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
                className={`flex w-5 shrink-0 items-center justify-center rounded-l-sm border-y border-l border-ink/60 bg-card-paper text-ink shadow-md transition-colors active:bg-tabletop ${
                  mySecretCardsList.length > 1 ? 'h-20' : 'h-24'
                }`}
              >
                <ChevronRight
                  className={`h-3.5 w-3.5 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    mobileSecretMinimized ? 'rotate-180' : 'rotate-0'
                  }`}
                />
              </button>

              {mySecretCardsList.length > 1 ? (
                <div className="flex overflow-hidden rounded-r-sm border border-ink/60 bg-tabletop shadow-lg">
                  {mySecretCardsList.map((secretCard, idx) => (
                    <button
                      key={secretCard.id}
                      type="button"
                      tabIndex={mobileSecretMinimized ? -1 : 0}
                      onClick={() => setZoomCard(secretCard)}
                      aria-label={`Enlarge secret card ${idx + 1}`}
                      className={`h-20 w-20 shrink-0 overflow-hidden bg-tabletop ${
                        idx > 0 ? 'border-l border-ink/60' : ''
                      }`}
                    >
                      <CardPhoto
                        src={urls[secretCard.storage_path_snapshot]}
                        alt={`Your secret card ${idx + 1}`}
                        unavailable={failedPaths?.has(secretCard.storage_path_snapshot)}
                        className="h-full w-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              ) : (
                <button
                  type="button"
                  tabIndex={mobileSecretMinimized ? -1 : 0}
                  onClick={() => setZoomCard(mySecretCardsList[0])}
                  aria-label="Enlarge your secret card"
                  className="h-24 w-24 shrink-0 overflow-hidden rounded-r-sm border border-ink/60 bg-tabletop shadow-lg"
                >
                  <CardPhoto
                    src={urls[mySecretCardsList[0].storage_path_snapshot]}
                    alt="Your secret card"
                    unavailable={failedPaths?.has(mySecretCardsList[0].storage_path_snapshot)}
                    className="h-full w-full object-cover"
                  />
                </button>
              )}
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

      {/* Ephemeral Floating Quick Mid-Game Reactions */}
      {floatingReactions.length > 0 && (
        <div
          aria-live="polite"
          className="pointer-events-none fixed left-1/2 top-20 z-50 flex -translate-x-1/2 flex-col items-center gap-1.5"
        >
          {floatingReactions.map((rx) => (
            <div
              key={rx.uid}
              style={{ borderColor: rx.isMine ? trayColor : opponentBoardColor }}
              className="wg-reaction-float inline-flex items-center gap-2 rounded-sm border-2 bg-card-paper px-3 py-1.5 text-xs font-extrabold shadow-md"
            >
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                {rx.senderName}
              </span>
              <span className="text-sm text-ink">{rx.label}</span>
            </div>
          ))}
        </div>
      )}

      {/* Card Zoom Lightbox (Works for BOTH board cards AND Your Secret Card; keeps active Q/A pinned at bottom!) */}
      <CardZoomModal
        open={Boolean(zoomCard)}
        label={zoomCard?.label_snapshot ?? ''}
        imageUrl={zoomCard ? urls[zoomCard.storage_path_snapshot] : undefined}
        imageUnavailable={Boolean(zoomCard && failedPaths?.has(zoomCard.storage_path_snapshot))}
        hideName={hideNamesNow}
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
        failedPaths={failedPaths}
        flippedSet={flippedSet}
        foundCardIds={myFoundSecretIds}
        requiredSelectionCount={
          isDoubleSecret && match.double_secret_guess_mode === 'both_at_once' ? 2 : 1
        }
        hideCardNames={hideNamesNow}
        wrongGuessRule={match.wrong_guess_rule}
        submitting={submittingAction}
        onClose={() => setGuessModalOpen(false)}
        onConfirmGuess={(firstId, secondId) => void handleConfirmGuess(firstId, secondId)}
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
          mySecondSecretCard={mySecondSecretCard}
          opponentSecretCard={opponentSecretCard}
          opponentSecondSecretCard={opponentSecondSecretCard}
          urls={urls}
          failedPaths={failedPaths}
          myRemaining={myRemaining}
          opponentRemaining={opponentRemaining}
          totalCards={cards.length}
          sessionScore={sessionScore}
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
  myColorHex,
  opponentColorHex,
  hideCardNames = false,
}: {
  event: MatchEventRow;
  currentUserId: string;
  myName: string;
  opponentName: string;
  myColorHex: string;
  opponentColorHex: string;
  hideCardNames?: boolean;
}) {
  const isMe = event.actor_id === currentUserId;
  const actor = isMe ? myName : opponentName;
  const actorColor = isMe ? myColorHex : opponentColorHex;
  const payload = (event.payload ?? {}) as Record<string, unknown>;

  if (event.event_type === 'question') {
    return (
      <div
        className="rounded-sm border-l-[3px] px-3 py-2 text-xs text-ink"
        style={{
          borderLeftColor: actorColor,
          backgroundColor: `color-mix(in srgb, ${actorColor} 16%, transparent)`,
        }}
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
    const partial = Boolean(payload.partial);
    const label = hideCardNames ? 'a secret card' : String(payload.label ?? 'a character');
    return (
      <div
        className={`rounded-sm px-3 py-2 text-xs font-bold ${
          correct ? 'bg-sage-soft text-sage' : 'bg-coral-soft text-coral-dark'
        }`}
      >
        {actor} guessed <strong>{label}</strong> —{' '}
        {correct ? (partial ? 'FOUND 1 OF 2!' : 'CORRECT!') : 'Wrong!'}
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
                : action === 'timeout_pass'
                  ? `${actor} ran out of time — turn passed`
                  : action === 'timeout_forfeit'
                    ? `${actor} ran out of time and forfeited`
                    : 'Match updated';

  return <p className="text-center text-[11px] font-medium text-ink-muted">{text}</p>;
}
