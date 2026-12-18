import { CheckCircle2, Maximize2, RotateCcw } from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext';
import CardPhoto from '../CardPhoto';

interface FlipCardProps {
  label: string;
  imageUrl?: string;
  imageUnavailable?: boolean;
  hideName?: boolean;
  foundSecret?: boolean;
  flipped: boolean;
  disabled?: boolean;
  compact?: boolean;
  dealIndex?: number;
  onClick: () => void;
  onZoom?: () => void;
}

export default function FlipCard({
  label,
  imageUrl,
  imageUnavailable = false,
  hideName = false,
  foundSecret = false,
  flipped,
  disabled = false,
  compact = false,
  dealIndex = 0,
  onClick,
  onZoom,
}: FlipCardProps) {
  const { flipStyle, reducedMotion } = useTheme();
  const dealStyle =
    !reducedMotion && dealIndex < 36
      ? { animationDelay: `${Math.min(dealIndex * 20, 380)}ms` }
      : undefined;

  const frontContent = (
    <>
      <div className="relative flex-1 overflow-hidden bg-tabletop">
        <CardPhoto
          src={imageUrl}
          alt={hideName ? 'Character card' : label}
          unavailable={imageUnavailable}
          draggable={false}
          className="h-full w-full object-cover"
        />
        {foundSecret && (
          <span className="absolute left-1.5 top-1.5 inline-flex items-center gap-1 rounded-sm bg-sage px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white shadow">
            <CheckCircle2 className="h-3 w-3" />
            Found
          </span>
        )}
        {hideName && onZoom && (
          <button
            type="button"
            tabIndex={flipped ? -1 : 0}
            onClick={(e) => {
              e.stopPropagation();
              onZoom();
            }}
            title="Enlarge photo"
            aria-label="Enlarge photo"
            className={`absolute bottom-1.5 right-1.5 flex shrink-0 items-center justify-center rounded-sm bg-black/70 text-white transition hover:bg-tray hover:text-tray-ink ${
              compact ? 'h-5 w-5' : 'h-6 w-6'
            }`}
          >
            <Maximize2 className={compact ? 'h-2.5 w-2.5' : 'h-3 w-3'} />
          </button>
        )}
      </div>
      {!hideName && (
        <div
          className={`flex items-center justify-between gap-1 border-t-2 border-tray bg-card-paper ${
            compact ? 'px-1.5 py-1' : 'px-2 py-1.5'
          }`}
        >
          <p
            className={`min-w-0 flex-1 truncate text-left font-bold text-ink ${
              compact ? 'text-[10px]' : 'text-xs'
            }`}
            title={label}
          >
            {label}
          </p>
          {onZoom && (
            <button
              type="button"
              tabIndex={flipped ? -1 : 0}
              onClick={(e) => {
                e.stopPropagation();
                onZoom();
              }}
              title={`Enlarge ${label}`}
              aria-label={`Enlarge ${label}`}
              className={`flex shrink-0 items-center justify-center rounded-sm border border-border-warm bg-tabletop text-ink-muted transition hover:border-tray hover:bg-tray hover:text-tray-ink ${
                compact ? 'h-5 w-5' : 'h-6 w-6'
              }`}
            >
              <Maximize2 className={compact ? 'h-2.5 w-2.5' : 'h-3 w-3'} />
            </button>
          )}
        </div>
      )}
    </>
  );

  const backContent = (
    <>
      <RotateCcw className="h-4 w-4 opacity-0 transition-opacity duration-150 group-hover:opacity-90" />
      {!hideName && (
        <span className="line-clamp-2 w-full px-1 text-xs font-bold opacity-85">{label}</span>
      )}
    </>
  );

  // MODE 1 (DEFAULT) & MODE 2: UNIFIED SINGLE-CARD 3D FLIP (VERTICAL OR SIDEWAYS)
  if (flipStyle === 'hinge' || flipStyle === 'spin') {
    const isHorizontal = flipStyle === 'spin';
    const flippedClass = isHorizontal ? 'wg-flip-horizontal-down' : 'wg-flip-vertical-down';
    const backFaceClass = isHorizontal ? 'wg-face-back-y' : 'wg-face-back-x';

    return (
      <div
        style={dealStyle}
        className="wg-deal-in group perspective-1000 relative aspect-[4/5] w-full"
      >
        <div
          role="button"
          tabIndex={disabled ? -1 : 0}
          aria-pressed={flipped}
          aria-label={flipped ? `Flip ${label} up` : `Flip ${label} down`}
          onClick={() => !disabled && onClick()}
          onKeyDown={(e) => {
            if (!disabled && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault();
              onClick();
            }
          }}
          className="h-full w-full cursor-pointer text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-tray"
        >
          <div
            className={`wg-flip-inner relative h-full w-full ${
              flipped ? flippedClass : 'group-hover:-translate-y-0.5'
            }`}
          >
            {/* Front Face */}
            <div
              className={`wg-face-front absolute inset-0 flex flex-col overflow-hidden rounded-sm border-2 border-tray bg-card-paper shadow-sm ${
                flipped ? 'pointer-events-none' : ''
              }`}
            >
              {frontContent}
            </div>

            {/* Solid Full-Color Back Face */}
            <div
              className={`${backFaceClass} absolute inset-0 flex flex-col items-center justify-center gap-1.5 rounded-sm border-2 border-tray-dark bg-tray p-2 text-center text-tray-ink transition-colors hover:brightness-105 ${
                flipped ? '' : 'pointer-events-none'
              }`}
            >
              {backContent}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // MODE 3: QUICK FADE SOLID COLOR FLIP
  return (
    <div style={dealStyle} className="wg-deal-in group relative aspect-[4/5] w-full">
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-pressed={flipped}
        aria-label={flipped ? `Flip ${label} up` : `Flip ${label} down`}
        onClick={() => !disabled && onClick()}
        onKeyDown={(e) => {
          if (!disabled && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            onClick();
          }
        }}
        className="relative h-full w-full cursor-pointer overflow-hidden rounded-sm text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-tray"
      >
        <div
          className={`absolute inset-0 flex flex-col overflow-hidden rounded-sm border-2 border-tray bg-card-paper shadow-sm transition-all duration-150 ${
            flipped ? 'pointer-events-none scale-95 opacity-0' : 'scale-100 opacity-100 group-hover:-translate-y-0.5'
          }`}
        >
          {frontContent}
        </div>

        <div
          className={`absolute inset-0 flex flex-col items-center justify-center gap-1.5 rounded-sm border-2 border-tray-dark bg-tray p-2 text-center text-tray-ink transition-all duration-150 hover:brightness-105 ${
            flipped ? 'scale-100 opacity-100' : 'pointer-events-none scale-95 opacity-0'
          }`}
        >
          {backContent}
        </div>
      </div>
    </div>
  );
}
