import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  HelpCircle,
  History,
  Loader2,
  Play,
  ShieldAlert,
  Target,
  Trophy,
  Users,
} from 'lucide-react';
import { getAvatarPublicUrl, useAuth } from '../contexts/AuthContext';
import { getBorderShadeHex, isValidHexColor } from '../lib/color';
import {
  buildMatchHistory,
  computeOpponentStats,
  computeStatsSummary,
  formatDecimal,
  formatPercent,
  formatPlayerName,
  type FinishedMatchRaw,
  type MatchEventLite,
  type MatchHistoryItem,
  type MatchSecretLite,
  type OpponentInfo,
  type StatsSummary,
} from '../lib/stats';
import { supabase } from '../lib/supabase';

type StatsTab = 'overview' | 'opponents' | 'history';
type OutcomeFilter = 'all' | 'wins' | 'losses';

function formatMatchDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export default function StatsPage() {
  const { user } = useAuth();

  const [tab, setTab] = useState<StatsTab>('overview');
  const [historyItems, setHistoryItems] = useState<MatchHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedOpponentId, setSelectedOpponentId] = useState<string>('');
  const [historyOpponentFilter, setHistoryOpponentFilter] = useState<string>('all');
  const [outcomeFilter, setOutcomeFilter] = useState<OutcomeFilter>('all');

  const loadStats = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);

    const { data: rawMatches, error: matchErr } = await supabase
      .from('matches')
      .select(
        `
        id,
        room_code,
        host_id,
        guest_id,
        winner_id,
        win_reason,
        game_mode,
        wrong_guess_rule,
        card_count,
        board_title_snapshot,
        host_remaining_count,
        guest_remaining_count,
        created_at,
        started_at,
        finished_at,
        host:profiles!matches_host_id_fkey ( id, username, display_name, avatar_path, board_color ),
        guest:profiles!matches_guest_id_fkey ( id, username, display_name, avatar_path, board_color ),
        source_board:boards!matches_source_board_id_fkey ( title )
      `
      )
      .eq('status', 'finished')
      .or(`host_id.eq.${user.id},guest_id.eq.${user.id}`)
      .order('finished_at', { ascending: false, nullsFirst: false });

    if (matchErr) {
      setError(matchErr.message);
      setLoading(false);
      return;
    }

    const finishedMatches = (rawMatches ?? []) as unknown as FinishedMatchRaw[];
    if (finishedMatches.length === 0) {
      setHistoryItems([]);
      setLoading(false);
      return;
    }

    const matchIds = finishedMatches.map((m) => m.id);

    const [eventsRes, secretsRes] = await Promise.all([
      supabase
        .from('match_events')
        .select('id, match_id, actor_id, event_type, payload')
        .in('match_id', matchIds)
        .in('event_type', ['question', 'guess'])
        .order('id', { ascending: true }),
      supabase
        .from('match_secrets')
        .select(
          `
          match_id,
          user_id,
          card:match_cards!match_secrets_secret_match_card_id_fkey ( label_snapshot )
        `
        )
        .in('match_id', matchIds),
    ]);

    if (eventsRes.error) {
      setError(eventsRes.error.message);
      setLoading(false);
      return;
    }

    const events = (eventsRes.data ?? []) as unknown as MatchEventLite[];
    const secrets: MatchSecretLite[] = (secretsRes.data ?? []).map((row) => {
      const card = row.card as { label_snapshot: string } | null;
      return {
        match_id: row.match_id,
        user_id: row.user_id,
        label: card?.label_snapshot ?? null,
      };
    });

    const built = buildMatchHistory(finishedMatches, events, secrets, user.id);
    setHistoryItems(built);
    setLoading(false);
  }, [user]);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  const overallStats = useMemo(() => computeStatsSummary(historyItems), [historyItems]);
  const opponentEntries = useMemo(() => computeOpponentStats(historyItems), [historyItems]);

  useEffect(() => {
    if (opponentEntries.length > 0 && !selectedOpponentId) {
      setSelectedOpponentId(opponentEntries[0].opponent.id);
    }
  }, [opponentEntries, selectedOpponentId]);

  const selectedOpponentEntry = useMemo(
    () => opponentEntries.find((e) => e.opponent.id === selectedOpponentId) ?? opponentEntries[0] ?? null,
    [opponentEntries, selectedOpponentId]
  );

  const filteredHistory = useMemo(() => {
    return historyItems.filter((item) => {
      if (historyOpponentFilter !== 'all' && item.opponent.id !== historyOpponentFilter) {
        return false;
      }
      if (outcomeFilter === 'wins' && !item.didWin) return false;
      if (outcomeFilter === 'losses' && item.didWin) return false;
      return true;
    });
  }, [historyItems, historyOpponentFilter, outcomeFilter]);

  const jumpToOpponentHistory = (opponentId: string) => {
    setHistoryOpponentFilter(opponentId);
    setOutcomeFilter('all');
    setTab('history');
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-coral" />
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-20 md:pb-4">
      {/* Header + Tabs */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold text-ink">Stats &amp; History</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Track your win rate, guessing accuracy, head-to-head matchups, and past games.
          </p>
        </div>

        <div className="inline-flex rounded-sm border border-border-warm bg-card-paper p-1">
          {(
            [
              { id: 'overview', label: 'Overview', icon: BarChart3 },
              { id: 'opponents', label: `Opponents (${opponentEntries.length})`, icon: Users },
              { id: 'history', label: `History (${historyItems.length})`, icon: History },
            ] as const
          ).map(({ id, label, icon: Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`inline-flex items-center gap-1.5 rounded-sm px-3 py-1.5 text-xs font-bold transition ${
                  active ? 'bg-cobalt text-white' : 'text-ink-muted hover:text-ink'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-sm border border-coral/40 bg-coral-soft px-4 py-3 text-xs font-semibold text-coral-dark">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {historyItems.length === 0 ? (
        <div className="wg-surface p-10 text-center">
          <Trophy className="mx-auto h-10 w-10 text-ink-muted/60" />
          <h2 className="mt-3 text-xl font-bold text-ink">No finished matches yet</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-ink-muted">
            Finish your first match to start tracking your win rate, average questions before
            guessing, guess accuracy, and head-to-head stats against friends.
          </p>
          <div className="mt-5 flex justify-center gap-2.5">
            <Link
              to="/play/new"
              className="wg-btn-primary inline-flex items-center gap-1.5 rounded-sm px-5 py-2.5 text-xs font-bold uppercase tracking-wider"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              Host a Match
            </Link>
            <Link
              to="/play"
              className="rounded-sm border border-border-warm bg-tabletop px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-ink hover:bg-tabletop-deep"
            >
              Join a Room
            </Link>
          </div>
        </div>
      ) : (
        <>
          {/* TAB 1: OVERALL STATS */}
          {tab === 'overview' && (
            <div className="space-y-6">
              <StatsDashboard stats={overallStats} scopeTitle="Overall Career" />

              {/* Head-to-Head Quick Preview */}
              {opponentEntries.length > 0 && (
                <section className="wg-surface overflow-hidden">
                  <div className="flex items-center justify-between border-b border-border-warm px-5 py-3.5">
                    <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-ink-muted">
                      Top Opponents
                    </h2>
                    <button
                      type="button"
                      onClick={() => setTab('opponents')}
                      className="text-xs font-bold text-cobalt hover:underline"
                    >
                      View all ({opponentEntries.length}) →
                    </button>
                  </div>
                  <div className="divide-y divide-border-warm">
                    {opponentEntries.slice(0, 4).map((entry) => (
                      <button
                        key={entry.opponent.id}
                        type="button"
                        onClick={() => {
                          setSelectedOpponentId(entry.opponent.id);
                          setTab('opponents');
                        }}
                        className="flex w-full items-center justify-between gap-3 px-5 py-3 text-left transition hover:bg-tabletop"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <OpponentAvatar opponent={entry.opponent} size="sm" />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold text-ink">
                              {formatPlayerName(entry.opponent)}
                            </p>
                            {entry.opponent.username && entry.opponent.display_name && (
                              <p className="truncate text-[11px] text-ink-muted">
                                @{entry.opponent.username}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-4 text-right">
                          <div>
                            <p className="font-mono text-xs font-bold text-ink">
                              {entry.stats.wins}W – {entry.stats.losses}L
                            </p>
                            <p className="text-[11px] text-ink-muted">
                              {formatPercent(entry.stats.winRate)} win rate
                            </p>
                          </div>
                          <ArrowUpRight className="h-4 w-4 text-ink-muted" />
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {/* Recent Matches Preview */}
              <section className="wg-surface overflow-hidden">
                <div className="flex items-center justify-between border-b border-border-warm px-5 py-3.5">
                  <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-ink-muted">
                    Recent Matches
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      setHistoryOpponentFilter('all');
                      setOutcomeFilter('all');
                      setTab('history');
                    }}
                    className="text-xs font-bold text-cobalt hover:underline"
                  >
                    Full History ({historyItems.length}) →
                  </button>
                </div>
                <div className="divide-y divide-border-warm">
                  {historyItems.slice(0, 5).map((item) => (
                    <MatchHistoryRow key={item.id} item={item} />
                  ))}
                </div>
              </section>
            </div>
          )}

          {/* TAB 2: HEAD-TO-HEAD BY OPPONENT */}
          {tab === 'opponents' && (
            <div className="grid items-start gap-6 lg:grid-cols-12">
              {/* Opponent Roster */}
              <aside className="wg-surface overflow-hidden lg:col-span-4">
                <div className="border-b border-border-warm px-4 py-3">
                  <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                    Select Opponent ({opponentEntries.length})
                  </p>
                </div>
                <div className="max-h-[32rem] divide-y divide-border-warm overflow-y-auto">
                  {opponentEntries.map((entry) => {
                    const active = selectedOpponentEntry?.opponent.id === entry.opponent.id;
                    return (
                      <button
                        key={entry.opponent.id}
                        type="button"
                        onClick={() => setSelectedOpponentId(entry.opponent.id)}
                        className={`flex w-full items-center justify-between gap-2.5 px-4 py-3 text-left transition ${
                          active ? 'bg-cobalt-soft/70' : 'hover:bg-tabletop'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <OpponentAvatar opponent={entry.opponent} size="sm" />
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold text-ink">
                              {formatPlayerName(entry.opponent)}
                            </p>
                            <p className="text-[11px] text-ink-muted">
                              {entry.stats.totalMatches}{' '}
                              {entry.stats.totalMatches === 1 ? 'match' : 'matches'}
                            </p>
                          </div>
                        </div>

                        <div className="shrink-0 text-right">
                          <p className="font-mono text-xs font-bold text-ink">
                            {entry.stats.wins}–{entry.stats.losses}
                          </p>
                          <p className="font-mono text-[10px] font-semibold text-ink-muted">
                            {formatPercent(entry.stats.winRate, 0)}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </aside>

              {/* Selected Opponent Full Breakdown */}
              <div className="space-y-4 lg:col-span-8">
                {selectedOpponentEntry && (
                  <>
                    <div className="wg-surface flex flex-wrap items-center justify-between gap-3 p-4">
                      <div className="flex items-center gap-3">
                        <OpponentAvatar opponent={selectedOpponentEntry.opponent} size="md" />
                        <div>
                          <h2 className="text-lg font-bold text-ink">
                            vs. {formatPlayerName(selectedOpponentEntry.opponent)}
                          </h2>
                          <p className="text-xs text-ink-muted">
                            {selectedOpponentEntry.opponent.username
                              ? `@${selectedOpponentEntry.opponent.username} · `
                              : ''}
                            Last played {formatMatchDate(selectedOpponentEntry.lastPlayedAt)}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => jumpToOpponentHistory(selectedOpponentEntry.opponent.id)}
                        className="inline-flex items-center gap-1.5 rounded-sm border border-border-warm bg-tabletop px-3 py-2 text-xs font-bold text-ink transition hover:border-cobalt hover:text-cobalt-dark"
                      >
                        <History className="h-3.5 w-3.5" />
                        Match History
                      </button>
                    </div>

                    <StatsDashboard
                      stats={selectedOpponentEntry.stats}
                      scopeTitle={`Head-to-Head vs. ${formatPlayerName(selectedOpponentEntry.opponent)}`}
                    />
                  </>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: FULL MATCH HISTORY */}
          {tab === 'history' && (
            <div className="space-y-4">
              {/* Filter Controls */}
              <div className="wg-card flex flex-wrap items-center justify-between gap-3 p-3.5">
                <div className="flex flex-wrap items-center gap-2">
                  <label
                    htmlFor="history-opponent-filter"
                    className="text-xs font-bold text-ink-muted"
                  >
                    Opponent:
                  </label>
                  <select
                    id="history-opponent-filter"
                    value={historyOpponentFilter}
                    onChange={(e) => setHistoryOpponentFilter(e.target.value)}
                    className="rounded-sm border border-border-warm bg-tabletop px-3 py-1.5 text-xs font-bold text-ink outline-none focus:border-cobalt"
                  >
                    <option value="all">All Opponents ({historyItems.length})</option>
                    {opponentEntries.map((entry) => (
                      <option key={entry.opponent.id} value={entry.opponent.id}>
                        {formatPlayerName(entry.opponent)} ({entry.stats.totalMatches})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="inline-flex rounded-sm border border-border-warm bg-tabletop p-0.5">
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'wins', label: 'Wins' },
                      { id: 'losses', label: 'Losses' },
                    ] as const
                  ).map((opt) => {
                    const active = outcomeFilter === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setOutcomeFilter(opt.id)}
                        className={`rounded-[2px] px-3 py-1 text-xs font-bold transition ${
                          active ? 'bg-cobalt text-white' : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Match List */}
              {filteredHistory.length === 0 ? (
                <div className="wg-surface p-8 text-center text-sm text-ink-muted">
                  No matches match the current filters.
                </div>
              ) : (
                <div className="wg-surface divide-y divide-border-warm overflow-hidden">
                  {filteredHistory.map((item) => (
                    <MatchHistoryRow key={item.id} item={item} />
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function StatsDashboard({ stats, scopeTitle }: { stats: StatsSummary; scopeTitle: string }) {
  const winBarWidth = stats.winRate ?? 0;

  return (
    <div className="space-y-4">
      {/* Primary 4 Metric Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          icon={<Trophy className="h-4 w-4 text-sage" />}
          label="Total Wins"
          value={String(stats.wins)}
          sub={`${stats.wins}W – ${stats.losses}L (${stats.totalMatches} ${
            stats.totalMatches === 1 ? 'match' : 'matches'
          })`}
        />

        <MetricCard
          icon={<BarChart3 className="h-4 w-4 text-cobalt" />}
          label="Win Percentage"
          value={formatPercent(stats.winRate)}
          sub={
            stats.totalMatches > 0 ? (
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-coral/25">
                <div
                  className="h-full bg-sage transition-all duration-300"
                  style={{ width: `${Math.min(100, Math.max(0, winBarWidth))}%` }}
                />
              </div>
            ) : (
              'No matches yet'
            )
          }
        />

        <MetricCard
          icon={<HelpCircle className="h-4 w-4 text-cobalt" />}
          label="Avg Qs Before Guess"
          value={formatDecimal(stats.avgQuestionsBeforeGuess)}
          sub={
            stats.guessedMatchesCount > 0
              ? `Across ${stats.guessedMatchesCount} structured ${
                  stats.guessedMatchesCount === 1 ? 'game' : 'games'
                }`
              : 'No structured guesses yet'
          }
        />

        <MetricCard
          icon={<Target className="h-4 w-4 text-coral" />}
          label="Guess Accuracy"
          value={formatPercent(stats.guessAccuracy)}
          sub={
            stats.totalGuesses > 0
              ? `${stats.correctGuesses} / ${stats.totalGuesses} guesses correct`
              : 'No guesses made yet'
          }
        />
      </div>

      {/* Win Method Breakdown */}
      <section className="wg-surface p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-ink-muted">
              Win Breakdown · {scopeTitle}
            </h3>
            <p className="mt-0.5 text-xs text-ink-muted">
              How your wins happen — both as a share of your wins and across all finished matches.
            </p>
          </div>
          <span className="font-mono text-xs font-bold text-ink">
            {stats.wins} {stats.wins === 1 ? 'Win' : 'Wins'} Total
          </span>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          {/* Wins by Correct Guess */}
          <div className="rounded-sm border border-border-warm bg-tabletop p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-ink">
                <CheckCircle2 className="h-4 w-4 text-sage" />
                Wins by Guessing Correctly
              </span>
              <span className="font-display text-2xl font-bold text-ink">
                {stats.winsByCorrectGuess}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 border-t border-border-warm pt-2.5 text-xs">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                  % of Your Wins
                </p>
                <p className="mt-0.5 font-mono text-sm font-bold text-sage">
                  {formatPercent(stats.winsByCorrectGuessPctOfWins)}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                  % of All Matches
                </p>
                <p className="mt-0.5 font-mono text-sm font-bold text-ink">
                  {formatPercent(stats.winsByCorrectGuessPctOfGames)}
                </p>
              </div>
            </div>
          </div>

          {/* Wins from Opponent Guessing Wrong */}
          <div className="rounded-sm border border-border-warm bg-tabletop p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-ink">
                <ShieldAlert className="h-4 w-4 text-cobalt" />
                Wins from Opponent&apos;s Wrong Guess
              </span>
              <span className="font-display text-2xl font-bold text-ink">
                {stats.winsByOpponentWrongGuess}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 border-t border-border-warm pt-2.5 text-xs">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                  % of Your Wins
                </p>
                <p className="mt-0.5 font-mono text-sm font-bold text-cobalt">
                  {formatPercent(stats.winsByOpponentWrongGuessPctOfWins)}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                  % of All Matches
                </p>
                <p className="mt-0.5 font-mono text-sm font-bold text-ink">
                  {formatPercent(stats.winsByOpponentWrongGuessPctOfGames)}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Visual Split Bar + Optional Forfeit Note */}
        {stats.wins > 0 && (
          <div className="space-y-2 pt-1">
            <div className="flex h-2.5 w-full overflow-hidden rounded-sm bg-tabletop-deep">
              {stats.winsByCorrectGuess > 0 && (
                <div
                  title={`Correct Guess: ${stats.winsByCorrectGuess}`}
                  className="bg-sage transition-all duration-300"
                  style={{ width: `${(stats.winsByCorrectGuess / stats.wins) * 100}%` }}
                />
              )}
              {stats.winsByOpponentWrongGuess > 0 && (
                <div
                  title={`Opponent Wrong Guess: ${stats.winsByOpponentWrongGuess}`}
                  className="bg-cobalt transition-all duration-300"
                  style={{ width: `${(stats.winsByOpponentWrongGuess / stats.wins) * 100}%` }}
                />
              )}
              {stats.winsByForfeit > 0 && (
                <div
                  title={`Opponent Forfeit: ${stats.winsByForfeit}`}
                  className="bg-amber-warm transition-all duration-300"
                  style={{ width: `${(stats.winsByForfeit / stats.wins) * 100}%` }}
                />
              )}
            </div>

            <div className="flex flex-wrap items-center gap-4 text-[11px] font-semibold text-ink-muted">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 bg-sage" />
                Correct Guess ({formatPercent(stats.winsByCorrectGuessPctOfWins, 0)})
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 bg-cobalt" />
                Opponent Wrong Guess ({formatPercent(stats.winsByOpponentWrongGuessPctOfWins, 0)})
              </span>
              {stats.winsByForfeit > 0 && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 bg-amber-warm" />
                  Opponent Forfeit: {stats.winsByForfeit} (
                  {formatPercent(stats.winsByForfeitPctOfWins, 0)} of wins ·{' '}
                  {formatPercent(stats.winsByForfeitPctOfGames, 0)} of matches)
                </span>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

function MetricCard({
  icon,
  label,
  value,
  sub,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub: React.ReactNode;
}) {
  return (
    <div className="wg-surface flex flex-col justify-between p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-ink-muted">
          {label}
        </span>
        {icon}
      </div>
      <p className="mt-2 font-display text-3xl font-bold tracking-tight text-ink">{value}</p>
      <div className="mt-1 text-[11px] font-medium text-ink-muted">{sub}</div>
    </div>
  );
}

function OpponentAvatar({
  opponent,
  size = 'sm',
}: {
  opponent: OpponentInfo;
  size?: 'sm' | 'md';
}) {
  const avatarUrl = getAvatarPublicUrl(opponent.avatar_path);
  const dim = size === 'md' ? 'h-10 w-10 text-sm' : 'h-8 w-8 text-xs';
  const hasColor = isValidHexColor(opponent.board_color);

  return (
    <div className="relative shrink-0">
      {avatarUrl ? (
        <img
          src={avatarUrl}
          alt={formatPlayerName(opponent)}
          className={`${dim} rounded-sm border border-border-warm object-cover`}
        />
      ) : (
        <div
          className={`${dim} flex items-center justify-center rounded-sm border border-border-warm bg-cobalt-soft font-display font-bold text-cobalt-dark`}
        >
          {formatPlayerName(opponent)[0].toUpperCase()}
        </div>
      )}
      {hasColor && (
        <span
          title="Opponent board color"
          className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-[2px] border"
          style={{
            backgroundColor: opponent.board_color!,
            borderColor: getBorderShadeHex(opponent.board_color!),
          }}
        />
      )}
    </div>
  );
}

function MatchHistoryRow({ item }: { item: MatchHistoryItem }) {
  return (
    <div className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-start gap-3">
        <span
          className={`mt-0.5 inline-flex w-12 shrink-0 items-center justify-center rounded-sm py-1 font-mono text-[10px] font-extrabold uppercase tracking-wider ${
            item.didWin ? 'bg-sage-soft text-sage' : 'bg-coral-soft text-coral-dark'
          }`}
        >
          {item.didWin ? 'WIN' : 'LOSS'}
        </span>

        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <OpponentAvatar opponent={item.opponent} size="sm" />
            <p className="truncate text-sm font-bold text-ink">
              vs. {formatPlayerName(item.opponent)}
            </p>
            <span className="rounded-sm bg-tabletop px-2 py-0.5 text-[10px] font-bold text-ink-muted">
              {item.outcomeReasonLabel}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-muted">
            <span>{formatMatchDate(item.finishedAt)}</span>
            <span>·</span>
            <span>
              {item.boardTitle ? `${item.boardTitle} (${item.cardCount})` : `${item.cardCount} cards`}
            </span>
            <span>·</span>
            <span>{item.gameMode === 'structured' ? 'Structured Q&A' : 'Free Play'}</span>
            {item.gameMode === 'structured' && (
              <>
                <span>·</span>
                <span className="font-mono font-semibold text-ink">
                  {item.myQuestionsCount} {item.myQuestionsCount === 1 ? 'Q' : 'Qs'}
                </span>
              </>
            )}
            {item.myGuessesCount > 0 && (
              <>
                <span>·</span>
                <span className="font-mono font-semibold text-ink">
                  {item.myCorrectGuessesCount}/{item.myGuessesCount} guess
                </span>
              </>
            )}
          </div>

          {(item.mySecretLabel || item.opponentSecretLabel) && (
            <p className="text-[11px] text-ink-muted">
              {item.mySecretLabel && (
                <span>
                  Your card: <strong className="text-ink">{item.mySecretLabel}</strong>
                </span>
              )}
              {item.mySecretLabel && item.opponentSecretLabel && <span> · </span>}
              {item.opponentSecretLabel && (
                <span>
                  Their card: <strong className="text-ink">{item.opponentSecretLabel}</strong>
                </span>
              )}
            </p>
          )}
        </div>
      </div>

      <Link
        to={`/room/${item.roomCode}`}
        className="inline-flex shrink-0 items-center justify-center gap-1 self-start rounded-sm border border-border-warm bg-tabletop px-3 py-1.5 text-xs font-bold text-ink transition hover:border-cobalt hover:text-cobalt-dark sm:self-center"
      >
        Review
        <ArrowUpRight className="h-3.5 w-3.5" />
      </Link>
    </div>
  );
}
