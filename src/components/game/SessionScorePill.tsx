import { Crown, Trophy } from 'lucide-react';

export interface SessionScore {
  myWins: number;
  opponentWins: number;
  roundsCompleted: number;
  bestOf: number | null;
  targetWins: number | null;
  seriesClinched: boolean;
  didIWinSeries: boolean;
}

export function computeSessionScore(
  finishedSeriesMatches: ReadonlyArray<{ winner_id: string | null }>,
  currentUserId: string,
  bestOf: number | null
): SessionScore {
  let myWins = 0;
  let opponentWins = 0;

  for (const row of finishedSeriesMatches) {
    if (!row.winner_id) continue;
    if (row.winner_id === currentUserId) {
      myWins += 1;
    } else {
      opponentWins += 1;
    }
  }

  const targetWins = bestOf ? Math.floor((bestOf + 1) / 2) : null;
  const seriesClinched = Boolean(targetWins && (myWins >= targetWins || opponentWins >= targetWins));
  const didIWinSeries = Boolean(targetWins && myWins >= targetWins);

  return {
    myWins,
    opponentWins,
    roundsCompleted: finishedSeriesMatches.length,
    bestOf,
    targetWins,
    seriesClinched,
    didIWinSeries,
  };
}

interface SessionScorePillProps {
  score: SessionScore;
  myName: string;
  opponentName: string;
  variant?: 'compact' | 'card';
}

export default function SessionScorePill({
  score,
  myName,
  opponentName,
  variant = 'compact',
}: SessionScorePillProps) {
  if (variant === 'compact') {
    return (
      <div
        title={
          score.bestOf
            ? `Best of ${score.bestOf} series (first to ${score.targetWins})`
            : 'Current rematch session score'
        }
        className="inline-flex items-center gap-2 rounded-sm border border-border-warm bg-card-paper px-2.5 py-1 text-[11px] font-bold text-ink"
      >
        <span className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
          {score.bestOf ? `BO${score.bestOf}` : 'Session'}
        </span>
        <span className="h-3 w-px bg-border-warm" />
        <span className="inline-flex items-center gap-1.5 font-mono text-xs">
          <span className={score.myWins > score.opponentWins ? 'text-sage' : 'text-ink'}>
            {score.myWins}
          </span>
          <span className="text-ink-muted">–</span>
          <span className={score.opponentWins > score.myWins ? 'text-coral' : 'text-ink'}>
            {score.opponentWins}
          </span>
        </span>
      </div>
    );
  }

  return (
    <div
      className={`rounded-sm border-2 px-4 py-3 text-left ${
        score.seriesClinched
          ? score.didIWinSeries
            ? 'border-sage bg-sage-soft/50'
            : 'border-coral bg-coral-soft/50'
          : 'border-border-warm bg-tabletop'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-widest text-ink-muted">
          {score.seriesClinched ? (
            <Crown className={`h-3.5 w-3.5 ${score.didIWinSeries ? 'text-sage' : 'text-coral'}`} />
          ) : (
            <Trophy className="h-3.5 w-3.5 text-cobalt" />
          )}
          {score.bestOf
            ? score.seriesClinched
              ? score.didIWinSeries
                ? `Series Champion · Best of ${score.bestOf}`
                : `Series Complete · Best of ${score.bestOf}`
              : `Best of ${score.bestOf} · First to ${score.targetWins}`
            : 'Session Score'}
        </span>
        <span className="font-mono text-[10px] font-semibold text-ink-muted">
          {score.roundsCompleted} {score.roundsCompleted === 1 ? 'game' : 'games'}
        </span>
      </div>

      <div className="mt-2 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
        <div className="min-w-0">
          <p className="truncate text-xs font-bold text-ink">{myName}</p>
        </div>

        <div className="flex items-center gap-2 rounded-sm border border-border-warm bg-card-paper px-3 py-1 font-mono text-lg font-extrabold">
          <span className={score.myWins > score.opponentWins ? 'text-sage' : 'text-ink'}>
            {score.myWins}
          </span>
          <span className="text-xs text-ink-muted">–</span>
          <span className={score.opponentWins > score.myWins ? 'text-coral' : 'text-ink'}>
            {score.opponentWins}
          </span>
        </div>

        <div className="min-w-0 text-right">
          <p className="truncate text-xs font-bold text-ink">{opponentName}</p>
        </div>
      </div>
    </div>
  );
}
