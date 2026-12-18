import { Wifi, WifiOff } from 'lucide-react';
import { getBorderShadeHex, hexToRgba, normalizeHexColor } from '../../lib/color';

interface OpponentMiniBoardProps {
  opponentName: string;
  colorHex: string;
  totalCards: number;
  remainingCards: number;
  online: boolean;
}

/**
 * Minimal "across-the-table" opponent board strip placed directly above your own board.
 * Renders upright mini card-backs in the opponent's chosen personal color (standing vs. folded flat)
 * showing remaining count only — never revealing which specific cards the opponent flipped.
 */
export default function OpponentMiniBoard({
  opponentName,
  colorHex,
  totalCards,
  remainingCards,
  online,
}: OpponentMiniBoardProps) {
  const standingCount = Math.max(0, Math.min(totalCards, remainingCards));
  const tileCount = Math.min(totalCards, 32);
  const scaledStanding =
    totalCards > 32 ? Math.round((standingCount / totalCards) * tileCount) : standingCount;

  const normalizedColor = normalizeHexColor(colorHex);
  const borderShade = getBorderShadeHex(normalizedColor);

  return (
    <div className="flex flex-col items-center gap-2.5 pb-1">
      {/* Minimal Header Line */}
      <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 font-display font-bold tracking-tight text-ink">
          <span
            className="h-2.5 w-2.5 shrink-0 rounded-[2px] border"
            style={{ backgroundColor: normalizedColor, borderColor: borderShade }}
          />
          {opponentName}&apos;s Board
        </span>
        <span className="text-border-warm">·</span>
        <span className="font-mono text-[11px] font-bold text-ink">
          {standingCount} <span className="font-normal text-ink-muted">/ {totalCards} up</span>
        </span>
        <span
          className={`inline-flex items-center gap-1 rounded-sm px-1.5 py-0.5 text-[10px] font-semibold ${
            online ? 'bg-sage-soft text-sage' : 'bg-amber-soft text-amber-warm'
          }`}
        >
          {online ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
          {online ? 'Online' : 'Offline'}
        </span>
      </div>

      {/* Standing mini card-backs across the table in opponent's personal color */}
      <div
        className="flex flex-wrap items-end justify-center gap-1.5 px-2"
        style={{ perspective: '420px' }}
        aria-label={`${opponentName} has ${standingCount} of ${totalCards} cards standing`}
      >
        {Array.from({ length: tileCount }).map((_, idx) => {
          const isUp = idx < scaledStanding;
          return (
            <div
              key={idx}
              className="flex h-7 w-4 items-end justify-center sm:h-8 sm:w-5"
            >
              <span
                className={`wg-opp-tile block h-full w-full rounded-[2px] border-2 ${
                  isUp ? 'shadow-xs' : 'wg-opp-tile-down'
                }`}
                style={
                  isUp
                    ? {
                        backgroundColor: normalizedColor,
                        borderColor: borderShade,
                      }
                    : {
                        backgroundColor: hexToRgba(normalizedColor, 0.12),
                        borderColor: normalizedColor,
                      }
                }
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}
