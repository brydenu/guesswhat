export const DEFAULT_BOARD_COLOR = '#dc2626';
export const DEFAULT_OPPONENT_COLOR = '#1d4ed8';

export const BOARD_COLOR_PRESETS: Array<{ label: string; hex: string }> = [
  { label: 'Classic Red', hex: '#dc2626' },
  { label: 'Classic Blue', hex: '#1d4ed8' },
  { label: 'Cyan', hex: '#06b6d4' },
  { label: 'Emerald', hex: '#16a34a' },
  { label: 'Violet', hex: '#7c3aed' },
  { label: 'Gold', hex: '#eab308' },
  { label: 'Hot Pink', hex: '#ec4899' },
  { label: 'Orange', hex: '#f97316' },
];

const LEGACY_TRAY_MAP: Record<string, string> = {
  coral: '#dc2626',
  cobalt: '#1d4ed8',
  emerald: '#15803d',
  violet: '#6d28d9',
  gold: '#ca8a04',
};

const HEX_6_REGEX = /^#[0-9a-f]{6}$/i;

export function isValidHexColor(value: string | null | undefined): value is string {
  return typeof value === 'string' && HEX_6_REGEX.test(value.trim());
}

export function normalizeHexColor(
  value: string | null | undefined,
  fallback = DEFAULT_BOARD_COLOR
): string {
  if (!value) return fallback;
  const trimmed = value.trim().toLowerCase();
  if (LEGACY_TRAY_MAP[trimmed]) return LEGACY_TRAY_MAP[trimmed];
  if (HEX_6_REGEX.test(trimmed)) return trimmed;
  if (/^[0-9a-f]{6}$/i.test(trimmed)) return `#${trimmed}`;
  return fallback;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = normalizeHexColor(hex).slice(1);
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((c) => c.toString(16).padStart(2, '0'))
      .join('')
  );
}

function relativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const toLinear = (channel: number) => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

/**
 * Picks crisp dark ink or pure white depending on WCAG contrast against `hex`.
 */
export function getContrastTextColor(hex: string): '#0f172a' | '#ffffff' {
  const lum = relativeLuminance(hex);
  const contrastWithWhite = 1.05 / (lum + 0.05);
  const darkLum = 0.007; // #0f172a
  const contrastWithDark = (lum + 0.05) / (darkLum + 0.05);
  return contrastWithDark >= contrastWithWhite ? '#0f172a' : '#ffffff';
}

/**
 * Produces a darker border/rim shade for any picked color (or slightly lighter if near-black).
 */
export function getBorderShadeHex(hex: string, amount = 0.24): string {
  const { r, g, b } = hexToRgb(hex);
  const lum = relativeLuminance(hex);
  if (lum < 0.04) {
    // Near-black color: lift slightly so borders remain visible
    return rgbToHex(r + (255 - r) * 0.28, g + (255 - g) * 0.28, b + (255 - b) * 0.28);
  }
  const factor = 1 - amount;
  return rgbToHex(r * factor, g * factor, b * factor);
}

export function hexToRgba(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Resolves the color to display for an opponent's board.
 * If the opponent has picked a personal color (live presence or persisted profile), always show it.
 * Otherwise fall back to classic contrasting Red or Blue.
 */
export function resolveOpponentBoardColor(
  opponentColor: string | null | undefined,
  myColor: string,
  amIHost: boolean
): string {
  if (isValidHexColor(opponentColor)) {
    return opponentColor.trim().toLowerCase();
  }
  const normalizedMine = normalizeHexColor(myColor);
  if (normalizedMine === DEFAULT_OPPONENT_COLOR) {
    return DEFAULT_BOARD_COLOR;
  }
  return amIHost ? DEFAULT_OPPONENT_COLOR : DEFAULT_BOARD_COLOR;
}
