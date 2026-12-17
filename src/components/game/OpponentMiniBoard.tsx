import { Wifi, WifiOff } from 'lucide-react';

interface OpponentMiniBoardProps {
  opponentName: string;
  accent: 'coral' | 'cobalt';
  totalCards: number;
  remainingCards: number;
  online: boolean;
}

export default function OpponentMiniBoard({
  opponentName,
  accent,
  totalCards,
  remainingCards,
  online,
}: OpponentMiniBoardProps) {
  const standingCount = Math.max(0, Math.min(totalCards, remainingCards));
  const standingColor = accent === 'coral' ? 'bg-coral' : 'bg-cobalt';
  const tileCount = Math.min(totalCards, 32);
  const scaledStanding =
    totalCards > 32 ? Math.round((standingCount / totalCards) * tileCount) : standingCount;

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl border-2 border-border-warm bg-card-paper px-3.5 py-2 shadow-xs">
      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          <span className="truncate text-xs font-bold text-ink">{opponentName}</span>
          {online ? (
            <Wifi className="h-3.5 w-3.5 shrink-0 text-sage" aria-label="Opponent online" />
          ) : (
            <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-warm" aria-label="Opponent disconnected" />
          )}
        </div>
        <p className="text-[11px] font-semibold text-ink-muted">
          <span className="text-ink">{standingCount}</span> / {totalCards} standing
        </p>
      </div>

      {/* Mini progress tiles (shows count only — never reveals which cards were flipped) */}
      <div className="flex max-w-[160px] flex-wrap gap-1" aria-hidden="true">
        {Array.from({ length: tileCount }).map((_, idx) => (
          <span
            key={idx}
            className={`h-2.5 w-2.5 rounded-[3px] transition-all duration-300 ${
              idx < scaledStanding ? standingColor : 'bg-tabletop-deep opacity-60'
            }`}
          />
        ))}
      </div>
    </div>
  );
}
