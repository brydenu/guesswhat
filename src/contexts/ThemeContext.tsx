import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  BOARD_COLOR_PRESETS,
  DEFAULT_BOARD_COLOR,
  getBorderShadeHex,
  getContrastTextColor,
  hexToRgba,
  isValidHexColor,
  normalizeHexColor,
} from '../lib/color';
import { playTick, setSoundEnabled as syncAudioEnabled } from '../lib/sound';
import { supabase } from '../lib/supabase';
import { useAuth } from './AuthContext';

export type AppTheme = 'classic' | 'classic-dark' | 'press' | 'felt';
export type FlipStyle = 'hinge' | 'spin' | 'stamp';
export type CardsPerRow = 'auto' | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export const CARDS_PER_ROW_OPTIONS: CardsPerRow[] = ['auto', 2, 3, 4, 5, 6, 7, 8];

export interface ThemePreferences {
  theme: AppTheme;
  trayColor: string; // Persisted personal hex color (#rrggbb)
  flipStyle: FlipStyle;
  cardsPerRow: CardsPerRow;
  soundEnabled: boolean;
  reducedMotion: boolean;
}

interface ThemeContextValue extends ThemePreferences {
  savingBoardColor: boolean;
  setTheme: (theme: AppTheme) => void;
  setTrayColor: (hex: string, options?: { silent?: boolean; immediate?: boolean }) => void;
  setFlipStyle: (style: FlipStyle) => void;
  setCardsPerRow: (cols: CardsPerRow) => void;
  setSoundEnabled: (enabled: boolean) => void;
  toggleSound: () => void;
  setReducedMotion: (reduced: boolean) => void;
}

const STORAGE_KEY = 'whoguesser_prefs_v3';

export const THEME_OPTIONS: Array<{
  id: AppTheme;
  name: string;
  tagline: string;
  swatches: [string, string, string];
}> = [
  {
    id: 'classic',
    name: 'Red & Blue Light',
    tagline: 'Sharp classic board colors',
    swatches: ['#ffffff', '#dc2626', '#1d4ed8'],
  },
  {
    id: 'classic-dark',
    name: 'Red & Blue Dark',
    tagline: 'Sharp carbon dark mode',
    swatches: ['#0c0f14', '#ef4444', '#2563eb'],
  },
  {
    id: 'press',
    name: 'High Contrast',
    tagline: 'Bold black ink & 0px edges',
    swatches: ['#ffffff', '#e11d2a', '#09090b'],
  },
  {
    id: 'felt',
    name: 'Card Club',
    tagline: 'Deep baize green table',
    swatches: ['#10211b', '#dc2626', '#2563eb'],
  },
];

export const TRAY_COLOR_OPTIONS = BOARD_COLOR_PRESETS;

export const FLIP_STYLE_OPTIONS: Array<{ id: FlipStyle; label: string; hint: string }> = [
  { id: 'hinge', label: 'Vertical Flip', hint: 'Clean 3D flip over' },
  { id: 'spin', label: 'Side Spin', hint: 'Sideways 180° card turn' },
  { id: 'stamp', label: 'Quick Fade', hint: 'Instant solid color flip' },
];

function loadInitialPrefs(): ThemePreferences {
  const osReduced =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  const defaults: ThemePreferences = {
    theme: 'classic',
    trayColor: DEFAULT_BOARD_COLOR,
    flipStyle: 'hinge',
    cardsPerRow: 'auto',
    soundEnabled: true,
    reducedMotion: Boolean(osReduced),
  };

  if (typeof window === 'undefined') return defaults;

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<ThemePreferences>;
    return {
      theme:
        parsed.theme && ['classic', 'classic-dark', 'press', 'felt'].includes(parsed.theme)
          ? parsed.theme
          : defaults.theme,
      trayColor: normalizeHexColor(parsed.trayColor, defaults.trayColor),
      flipStyle:
        parsed.flipStyle && ['hinge', 'spin', 'stamp'].includes(parsed.flipStyle)
          ? parsed.flipStyle
          : defaults.flipStyle,
      cardsPerRow:
        parsed.cardsPerRow && CARDS_PER_ROW_OPTIONS.includes(parsed.cardsPerRow)
          ? parsed.cardsPerRow
          : defaults.cardsPerRow,
      soundEnabled: typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : defaults.soundEnabled,
      reducedMotion:
        typeof parsed.reducedMotion === 'boolean' ? parsed.reducedMotion : defaults.reducedMotion,
    };
  } catch {
    return defaults;
  }
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const { user, profile } = useAuth();
  const [prefs, setPrefs] = useState<ThemePreferences>(loadInitialPrefs);
  const [savingBoardColor, setSavingBoardColor] = useState(false);

  const saveTimerRef = useRef<number | null>(null);
  const lastSavedHexRef = useRef<string | null>(null);
  const hydratedProfileIdRef = useRef<string | null>(null);

  // Hydrate personal board color from Supabase profile when signed in
  useEffect(() => {
    if (!user || !profile) {
      hydratedProfileIdRef.current = null;
      lastSavedHexRef.current = null;
      return;
    }

    const dbColor = isValidHexColor(profile.board_color)
      ? profile.board_color.trim().toLowerCase()
      : null;

    if (dbColor) {
      lastSavedHexRef.current = dbColor;
      if (hydratedProfileIdRef.current !== `${user.id}:${dbColor}`) {
        hydratedProfileIdRef.current = `${user.id}:${dbColor}`;
        setPrefs((prev) => (prev.trayColor === dbColor ? prev : { ...prev, trayColor: dbColor }));
      }
    }
  }, [user, profile]);

  // Apply theme attributes + dynamic custom hex CSS variables
  useEffect(() => {
    const root = document.documentElement;
    const hex = normalizeHexColor(prefs.trayColor);

    root.setAttribute('data-theme', prefs.theme);
    root.setAttribute('data-reduced-motion', prefs.reducedMotion ? 'true' : 'false');

    root.style.setProperty('--wg-tray', hex);
    root.style.setProperty('--wg-tray-dark', getBorderShadeHex(hex, 0.24));
    root.style.setProperty('--wg-tray-soft', hexToRgba(hex, 0.16));
    root.style.setProperty('--wg-tray-rim', hex);
    root.style.setProperty('--wg-tray-ink', getContrastTextColor(hex));

    syncAudioEnabled(prefs.soundEnabled);

    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...prefs, trayColor: hex }));
    } catch {
      // ignore storage quota errors
    }
  }, [prefs]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  const persistBoardColor = useCallback(
    (hex: string, immediate: boolean) => {
      if (!user) return;
      if (lastSavedHexRef.current === hex) return;

      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }

      const runSave = async () => {
        setSavingBoardColor(true);
        const { error } = await supabase
          .from('profiles')
          .update({ board_color: hex })
          .eq('id', user.id);
        if (!error) {
          lastSavedHexRef.current = hex;
          hydratedProfileIdRef.current = `${user.id}:${hex}`;
        }
        setSavingBoardColor(false);
      };

      if (immediate) {
        void runSave();
      } else {
        saveTimerRef.current = window.setTimeout(() => {
          saveTimerRef.current = null;
          void runSave();
        }, 280);
      }
    },
    [user]
  );

  const setTheme = (theme: AppTheme) => {
    setPrefs((prev) => ({ ...prev, theme }));
    playTick();
  };

  const setTrayColor = useCallback(
    (hex: string, options?: { silent?: boolean; immediate?: boolean }) => {
      if (!isValidHexColor(hex)) return;
      const normalized = hex.trim().toLowerCase();
      setPrefs((prev) => (prev.trayColor === normalized ? prev : { ...prev, trayColor: normalized }));
      if (!options?.silent) playTick();
      persistBoardColor(normalized, Boolean(options?.immediate));
    },
    [persistBoardColor]
  );

  const setFlipStyle = (flipStyle: FlipStyle) => {
    setPrefs((prev) => ({ ...prev, flipStyle }));
    playTick();
  };

  const setCardsPerRow = (cardsPerRow: CardsPerRow) => {
    setPrefs((prev) => ({ ...prev, cardsPerRow }));
    playTick();
  };

  const setSoundEnabled = (soundEnabled: boolean) => {
    syncAudioEnabled(soundEnabled);
    setPrefs((prev) => ({ ...prev, soundEnabled }));
    if (soundEnabled) playTick();
  };

  const toggleSound = () => {
    setSoundEnabled(!prefs.soundEnabled);
  };

  const setReducedMotion = (reducedMotion: boolean) => {
    setPrefs((prev) => ({ ...prev, reducedMotion }));
    playTick();
  };

  return (
    <ThemeContext.Provider
      value={{
        ...prefs,
        savingBoardColor,
        setTheme,
        setTrayColor,
        setFlipStyle,
        setCardsPerRow,
        setSoundEnabled,
        toggleSound,
        setReducedMotion,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used inside ThemeProvider');
  }
  return ctx;
}
