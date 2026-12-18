import { useEffect, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { useAnimatedPresence } from '../../hooks/useAnimatedPresence';
import CardPhoto from '../CardPhoto';

interface CardZoomModalProps {
  open: boolean;
  label: string;
  imageUrl?: string;
  imageUnavailable?: boolean;
  hideName?: boolean;
  bottomBar?: ReactNode;
  onClose: () => void;
}

export default function CardZoomModal({
  open,
  label,
  imageUrl,
  imageUnavailable = false,
  hideName = false,
  bottomBar,
  onClose,
}: CardZoomModalProps) {
  const { mounted, state } = useAnimatedPresence(open, 200);
  const [lastContent, setLastContent] = useState({ label, imageUrl, imageUnavailable });

  useEffect(() => {
    if (open && label) {
      setLastContent({ label, imageUrl, imageUnavailable });
    }
  }, [open, label, imageUrl, imageUnavailable]);

  useEffect(() => {
    if (!open) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onEsc);
    return () => document.removeEventListener('keydown', onEsc);
  }, [open, onClose]);

  if (!mounted) return null;

  return (
    <div
      data-state={state}
      onClick={onClose}
      className="wg-zoom-backdrop fixed inset-0 z-[55] flex flex-col bg-black/75 backdrop-blur-xs"
    >
      {/* Enlarged Photo Stage */}
      <div className="flex min-h-0 flex-1 items-center justify-center p-4">
        <div
          data-state={state}
          onClick={(e) => e.stopPropagation()}
          className={`wg-surface wg-zoom-card relative w-full overflow-hidden p-3 ${
            bottomBar ? 'max-w-xs sm:max-w-sm' : 'max-w-md'
          }`}
        >
          <button
            type="button"
            onClick={onClose}
            aria-label="Close zoom preview"
            className="absolute right-5 top-5 z-10 rounded-sm bg-black/70 p-2 text-white backdrop-blur transition hover:bg-black/90"
          >
            <X className="h-4 w-4" />
          </button>

          <div className="aspect-square overflow-hidden rounded-sm bg-tabletop">
            <CardPhoto
              src={lastContent.imageUrl}
              alt={lastContent.label}
              unavailable={lastContent.imageUnavailable}
              showUnavailableLabel
              iconSizeClass="h-7 w-7"
              className="h-full w-full object-cover"
            />
          </div>

          {!hideName && (
            <p className="py-2.5 text-center font-display text-lg font-bold text-ink sm:py-3 sm:text-xl">
              {lastContent.label}
            </p>
          )}
        </div>
      </div>

      {/* Optional Sticky Bottom Question / Answer Bar while inspecting card */}
      {bottomBar && (
        <div
          data-state={state}
          onClick={(e) => e.stopPropagation()}
          className="wg-zoom-dock shrink-0 lg:px-4 lg:pb-4"
        >
          <div className="border-t-2 border-border-warm bg-card-paper px-3 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] shadow-2xl lg:mx-auto lg:max-w-lg lg:rounded-sm lg:border-2 lg:p-4">
            {bottomBar}
          </div>
        </div>
      )}
    </div>
  );
}
