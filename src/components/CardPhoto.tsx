import { useEffect, useState } from 'react';
import { ImageOff, Loader2 } from 'lucide-react';

interface CardPhotoProps {
  src?: string;
  alt: string;
  unavailable?: boolean;
  draggable?: boolean;
  loading?: 'lazy' | 'eager';
  className?: string;
  iconSizeClass?: string;
  showUnavailableLabel?: boolean;
}

export default function CardPhoto({
  src,
  alt,
  unavailable = false,
  draggable = false,
  loading,
  className = 'h-full w-full object-cover',
  iconSizeClass = 'h-5 w-5',
  showUnavailableLabel = false,
}: CardPhotoProps) {
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    setBroken(false);
  }, [src]);

  if (unavailable || broken) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-tabletop-deep px-2 text-center text-ink-muted">
        <ImageOff className={`${iconSizeClass} opacity-60`} />
        {showUnavailableLabel && (
          <span className="text-[10px] font-semibold leading-tight opacity-75">
            Photo unavailable
          </span>
        )}
      </div>
    );
  }

  if (!src) {
    return (
      <div className="flex h-full w-full items-center justify-center text-ink-muted">
        <Loader2 className={`${iconSizeClass} animate-spin`} />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      draggable={draggable}
      loading={loading}
      onError={() => setBroken(true)}
      className={className}
    />
  );
}
