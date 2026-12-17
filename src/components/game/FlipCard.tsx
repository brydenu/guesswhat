import { Loader2, RotateCcw } from 'lucide-react';

interface FlipCardProps {
  label: string;
  imageUrl?: string;
  flipped: boolean;
  accent: 'coral' | 'cobalt';
  disabled?: boolean;
  highlight?: boolean;
  onClick: () => void;
}

export default function FlipCard({
  label,
  imageUrl,
  flipped,
  accent,
  disabled = false,
  highlight = false,
  onClick,
}: FlipCardProps) {
  const backBg =
    accent === 'coral'
      ? 'bg-coral border-coral-dark text-white'
      : 'bg-cobalt border-cobalt-dark text-white';

  const ringClass = highlight
    ? 'ring-3 ring-amber-warm border-amber-warm'
    : 'border-border-warm hover:border-ink/40';

  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={flipped}
      onClick={onClick}
      className="group perspective-1000 w-full cursor-pointer text-left focus:outline-none disabled:cursor-default"
    >
      <div
        className={`relative aspect-[4/5] w-full preserve-3d transition-transform duration-300 ease-out ${
          flipped ? 'rotate-y-180' : 'group-hover:-translate-y-0.5'
        }`}
      >
        {/* Front Face (Standing Up) */}
        <div
          className={`absolute inset-0 flex flex-col overflow-hidden rounded-2xl border-2 bg-card-paper shadow-[var(--shadow-card)] backface-hidden ${ringClass}`}
        >
          <div className="relative flex-1 overflow-hidden bg-tabletop">
            {imageUrl ? (
              <img
                src={imageUrl}
                alt={label}
                draggable={false}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-ink-muted">
                <Loader2 className="h-5 w-5 animate-spin" />
              </div>
            )}
          </div>
          <div className="border-t border-border-warm bg-card-paper px-2 py-1.5 text-center">
            <p className="truncate text-xs font-bold text-ink" title={label}>
              {label}
            </p>
          </div>
        </div>

        {/* Back Face (Flipped Down / Eliminated) */}
        <div
          className={`absolute inset-0 flex flex-col items-center justify-center gap-1.5 rounded-2xl border-2 p-2 text-center shadow-inner backface-hidden rotate-y-180 opacity-85 ${backBg}`}
        >
          <RotateCcw className="h-5 w-5 opacity-75" />
          <p className="line-clamp-2 w-full px-1 text-[11px] font-bold opacity-90">{label}</p>
          <span className="text-[10px] font-semibold uppercase tracking-wide opacity-70">
            Flipped
          </span>
        </div>
      </div>
    </button>
  );
}
