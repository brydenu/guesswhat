import { useEffect, useRef, useState } from 'react';
import { useTheme } from '../contexts/ThemeContext';

export type PresenceState = 'opening' | 'open' | 'closing';

/**
 * Keeps a menu/modal/drawer mounted during its CSS closing transition.
 * Automatically snaps immediately with zero delay when Reduced Motion is enabled.
 */
export function useAnimatedPresence(open: boolean, durationMs = 170) {
  const { reducedMotion } = useTheme();
  const [mounted, setMounted] = useState(open);
  const [state, setState] = useState<PresenceState>(open ? 'open' : 'closing');
  const closeTimerRef = useRef<number | null>(null);
  const raf1Ref = useRef<number | null>(null);
  const raf2Ref = useRef<number | null>(null);

  useEffect(() => {
    const clearTimers = () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      if (raf1Ref.current !== null) {
        window.cancelAnimationFrame(raf1Ref.current);
        raf1Ref.current = null;
      }
      if (raf2Ref.current !== null) {
        window.cancelAnimationFrame(raf2Ref.current);
        raf2Ref.current = null;
      }
    };

    clearTimers();

    if (reducedMotion) {
      setMounted(open);
      setState(open ? 'open' : 'closing');
      return clearTimers;
    }

    if (open) {
      setMounted(true);
      setState('opening');
      // Two rAFs guarantee the browser paints the initial 'opening' frame before transitioning to 'open'
      raf1Ref.current = window.requestAnimationFrame(() => {
        raf2Ref.current = window.requestAnimationFrame(() => {
          setState('open');
        });
      });
    } else if (mounted) {
      setState('closing');
      closeTimerRef.current = window.setTimeout(() => {
        setMounted(false);
      }, durationMs);
    }

    return clearTimers;
  }, [open, reducedMotion, durationMs]); // eslint-disable-line react-hooks/exhaustive-deps

  return {
    mounted: reducedMotion ? open : mounted,
    state: reducedMotion ? (open ? ('open' as const) : ('closing' as const)) : state,
  };
}
