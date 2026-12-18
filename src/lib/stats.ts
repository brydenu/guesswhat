export interface OpponentInfo {
  id: string;
  username: string | null;
  display_name: string | null;
  avatar_path: string | null;
  board_color: string | null;
}

export interface FinishedMatchRaw {
  id: number;
  room_code: string;
  host_id: string;
  guest_id: string | null;
  winner_id: string | null;
  win_reason: string | null;
  game_mode: string;
  wrong_guess_rule: string;
  card_count: number;
  board_title_snapshot: string | null;
  host_remaining_count: number;
  guest_remaining_count: number;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  host: OpponentInfo | null;
  guest: OpponentInfo | null;
  source_board: { title: string } | null;
}

export interface MatchEventLite {
  id: number;
  match_id: number;
  actor_id: string | null;
  event_type: string;
  payload: Record<string, unknown> | null;
}

export interface MatchSecretLite {
  match_id: number;
  user_id: string;
  label: string | null;
}

export interface MatchHistoryItem {
  id: number;
  roomCode: string;
  finishedAt: string;
  gameMode: string;
  wrongGuessRule: string;
  cardCount: number;
  boardTitle: string | null;
  opponent: OpponentInfo;
  didWin: boolean;
  winReason: string | null;
  outcomeReasonLabel: string;
  myQuestionsCount: number;
  questionsBeforeFirstGuess: number | null;
  myGuessesCount: number;
  myCorrectGuessesCount: number;
  mySecretLabel: string | null;
  opponentSecretLabel: string | null;
}

export interface StatsSummary {
  totalMatches: number;
  wins: number;
  losses: number;
  winRate: number | null; // 0..100

  avgQuestionsBeforeGuess: number | null;
  guessedMatchesCount: number;

  totalGuesses: number;
  correctGuesses: number;
  guessAccuracy: number | null; // 0..100

  winsByCorrectGuess: number;
  winsByCorrectGuessPctOfWins: number | null;
  winsByCorrectGuessPctOfGames: number | null;

  winsByOpponentWrongGuess: number;
  winsByOpponentWrongGuessPctOfWins: number | null;
  winsByOpponentWrongGuessPctOfGames: number | null;

  winsByForfeit: number;
  winsByForfeitPctOfWins: number | null;
  winsByForfeitPctOfGames: number | null;
}

export interface OpponentStatsEntry {
  opponent: OpponentInfo;
  stats: StatsSummary;
  lastPlayedAt: string;
}

export function formatPlayerName(player: Pick<OpponentInfo, 'display_name' | 'username'>): string {
  if (player.display_name) return player.display_name;
  if (player.username) return `@${player.username}`;
  return 'Opponent';
}

export function formatPercent(value: number | null, decimals = 1): string {
  if (value === null || Number.isNaN(value)) return '—';
  const rounded = Number(value.toFixed(decimals));
  return `${rounded}%`;
}

export function formatDecimal(value: number | null, decimals = 1): string {
  if (value === null || Number.isNaN(value)) return '—';
  return Number(value.toFixed(decimals)).toString();
}

function getOutcomeReasonLabel(didWin: boolean, winReason: string | null): string {
  if (winReason === 'correct_guess') {
    return didWin ? 'Correct Guess' : 'Opponent Guessed Correctly';
  }
  if (winReason === 'opponent_wrong_guess') {
    return didWin ? 'Opponent Wrong Guess' : 'Wrong Final Guess';
  }
  if (winReason === 'forfeit') {
    return didWin ? 'Opponent Forfeited' : 'You Forfeited';
  }
  if (winReason === 'timeout') {
    return didWin ? 'Opponent Timed Out' : 'Timed Out';
  }
  return didWin ? 'Victory' : 'Defeat';
}

export function buildMatchHistory(
  matches: FinishedMatchRaw[],
  events: MatchEventLite[],
  secrets: MatchSecretLite[],
  currentUserId: string
): MatchHistoryItem[] {
  const eventsByMatch = new Map<number, MatchEventLite[]>();
  for (const ev of events) {
    const list = eventsByMatch.get(ev.match_id);
    if (list) {
      list.push(ev);
    } else {
      eventsByMatch.set(ev.match_id, [ev]);
    }
  }

  const secretsByMatch = new Map<number, MatchSecretLite[]>();
  for (const s of secrets) {
    const list = secretsByMatch.get(s.match_id);
    if (list) {
      list.push(s);
    } else {
      secretsByMatch.set(s.match_id, [s]);
    }
  }

  const items: MatchHistoryItem[] = [];

  for (const m of matches) {
    const isHost = m.host_id === currentUserId;
    const opponentId = isHost ? m.guest_id : m.host_id;
    const opponentProfile = isHost ? m.guest : m.host;
    const opponent: OpponentInfo = opponentProfile ?? {
      id: opponentId ?? 'unknown',
      username: null,
      display_name: 'Unknown Opponent',
      avatar_path: null,
      board_color: null,
    };

    const matchEvents = eventsByMatch.get(m.id) ?? [];
    const myQuestions = matchEvents.filter(
      (ev) => ev.event_type === 'question' && ev.actor_id === currentUserId
    );
    const myGuesses = matchEvents.filter(
      (ev) => ev.event_type === 'guess' && ev.actor_id === currentUserId
    );
    const myCorrectGuesses = myGuesses.filter((ev) => Boolean(ev.payload?.correct));

    // For structured matches where the user made at least one guess, count questions asked before their first guess
    let questionsBeforeFirstGuess: number | null = null;
    if (m.game_mode === 'structured' && myGuesses.length > 0) {
      const firstGuessId = myGuesses[0].id;
      questionsBeforeFirstGuess = myQuestions.filter((q) => q.id < firstGuessId).length;
    }

    const matchSecrets = secretsByMatch.get(m.id) ?? [];
    const mySecret = matchSecrets.find((s) => s.user_id === currentUserId);
    const oppSecret = matchSecrets.find((s) => s.user_id !== currentUserId);

    const didWin = m.winner_id === currentUserId;

    items.push({
      id: m.id,
      roomCode: m.room_code,
      finishedAt: m.finished_at ?? m.created_at,
      gameMode: m.game_mode,
      wrongGuessRule: m.wrong_guess_rule,
      cardCount: m.card_count,
      boardTitle: m.board_title_snapshot ?? m.source_board?.title ?? null,
      opponent,
      didWin,
      winReason: m.win_reason,
      outcomeReasonLabel: getOutcomeReasonLabel(didWin, m.win_reason),
      myQuestionsCount: myQuestions.length,
      questionsBeforeFirstGuess,
      myGuessesCount: myGuesses.length,
      myCorrectGuessesCount: myCorrectGuesses.length,
      mySecretLabel: mySecret?.label ?? null,
      opponentSecretLabel: oppSecret?.label ?? null,
    });
  }

  return items.sort(
    (a, b) => new Date(b.finishedAt).getTime() - new Date(a.finishedAt).getTime()
  );
}

export function computeStatsSummary(items: MatchHistoryItem[]): StatsSummary {
  const totalMatches = items.length;
  let wins = 0;
  let losses = 0;
  let winsByCorrectGuess = 0;
  let winsByOpponentWrongGuess = 0;
  let winsByForfeit = 0;

  let totalGuesses = 0;
  let correctGuesses = 0;

  let questionsBeforeGuessSum = 0;
  let guessedMatchesCount = 0;

  for (const item of items) {
    if (item.didWin) {
      wins += 1;
      if (item.winReason === 'correct_guess') winsByCorrectGuess += 1;
      else if (item.winReason === 'opponent_wrong_guess') winsByOpponentWrongGuess += 1;
      else if (item.winReason === 'forfeit' || item.winReason === 'timeout') winsByForfeit += 1;
    } else {
      losses += 1;
    }

    totalGuesses += item.myGuessesCount;
    correctGuesses += item.myCorrectGuessesCount;

    if (item.questionsBeforeFirstGuess !== null) {
      questionsBeforeGuessSum += item.questionsBeforeFirstGuess;
      guessedMatchesCount += 1;
    }
  }

  const pct = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : null);

  return {
    totalMatches,
    wins,
    losses,
    winRate: pct(wins, totalMatches),

    avgQuestionsBeforeGuess:
      guessedMatchesCount > 0 ? questionsBeforeGuessSum / guessedMatchesCount : null,
    guessedMatchesCount,

    totalGuesses,
    correctGuesses,
    guessAccuracy: pct(correctGuesses, totalGuesses),

    winsByCorrectGuess,
    winsByCorrectGuessPctOfWins: pct(winsByCorrectGuess, wins),
    winsByCorrectGuessPctOfGames: pct(winsByCorrectGuess, totalMatches),

    winsByOpponentWrongGuess,
    winsByOpponentWrongGuessPctOfWins: pct(winsByOpponentWrongGuess, wins),
    winsByOpponentWrongGuessPctOfGames: pct(winsByOpponentWrongGuess, totalMatches),

    winsByForfeit,
    winsByForfeitPctOfWins: pct(winsByForfeit, wins),
    winsByForfeitPctOfGames: pct(winsByForfeit, totalMatches),
  };
}

export function computeOpponentStats(items: MatchHistoryItem[]): OpponentStatsEntry[] {
  const grouped = new Map<string, { opponent: OpponentInfo; items: MatchHistoryItem[] }>();

  for (const item of items) {
    const key = item.opponent.id;
    const existing = grouped.get(key);
    if (existing) {
      existing.items.push(item);
    } else {
      grouped.set(key, { opponent: item.opponent, items: [item] });
    }
  }

  const entries: OpponentStatsEntry[] = [];
  for (const { opponent, items: oppItems } of grouped.values()) {
    const sorted = [...oppItems].sort(
      (a, b) => new Date(b.finishedAt).getTime() - new Date(a.finishedAt).getTime()
    );
    entries.push({
      opponent,
      stats: computeStatsSummary(sorted),
      lastPlayedAt: sorted[0]?.finishedAt ?? '',
    });
  }

  // Sort by most games played, then most recently played
  return entries.sort((a, b) => {
    if (b.stats.totalMatches !== a.stats.totalMatches) {
      return b.stats.totalMatches - a.stats.totalMatches;
    }
    return new Date(b.lastPlayedAt).getTime() - new Date(a.lastPlayedAt).getTime();
  });
}
