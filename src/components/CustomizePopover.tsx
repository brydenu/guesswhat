import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronDown,
  Minus,
  Pipette,
  Plus,
  Settings,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  CARDS_PER_ROW_OPTIONS,
  FLIP_STYLE_OPTIONS,
  THEME_OPTIONS,
  TRAY_COLOR_OPTIONS,
  useTheme,
} from '../contexts/ThemeContext';
import { useAnimatedPresence } from '../hooks/useAnimatedPresence';
import { getContrastTextColor, isValidHexColor } from '../lib/color';

interface CustomizePopoverProps {
  compact?: boolean;
}

const FLIP_SHORT_LABELS: Record<string, string> = {
  hinge: 'Vertical',
  spin: 'Spin',
  stamp: 'Fade',
};

export default function CustomizePopover({ compact = false }: CustomizePopoverProps) {
  const { user } = useAuth();
  const {
    theme,
    trayColor,
    flipStyle,
    cardsPerRow,
    soundEnabled,
    reducedMotion,
    savingBoardColor,
    setTheme,
    setTrayColor,
    setFlipStyle,
    setCardsPerRow,
    setSoundEnabled,
    setReducedMotion,
  } = useTheme();

  const [open, setOpen] = useState(false);
  const [themeExpanded, setThemeExpanded] = useState(false);
  const [colorPickerOpen, setColorPickerOpen] = useState(false);
  const [hexDraft, setHexDraft] = useState(trayColor);

  const { mounted, state } = useAnimatedPresence(open, 170);
  const colorPickerPresence = useAnimatedPresence(colorPickerOpen && open, 150);

  const colorPickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setHexDraft(trayColor);
  }, [trayColor]);

  // Reset sub-panels when closing the modal
  useEffect(() => {
    if (!open) {
      setThemeExpanded(false);
      setColorPickerOpen(false);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (colorPickerOpen) {
          setColorPickerOpen(false);
        } else {
          setOpen(false);
        }
      }
    };
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [open, colorPickerOpen]);

  useEffect(() => {
    if (!colorPickerOpen) return;
    const handleClickOutsidePicker = (e: MouseEvent) => {
      if (colorPickerRef.current && !colorPickerRef.current.contains(e.target as Node)) {
        setColorPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutsidePicker);
    return () => document.removeEventListener('mousedown', handleClickOutsidePicker);
  }, [colorPickerOpen]);

  const handleHexInputChange = (raw: string) => {
    const cleaned = raw.startsWith('#') ? raw : `#${raw}`;
    setHexDraft(cleaned.slice(0, 7));
    if (isValidHexColor(cleaned)) {
      setTrayColor(cleaned, { silent: true });
    }
  };

  const activeTheme = THEME_OPTIONS.find((opt) => opt.id === theme) ?? THEME_OPTIONS[0];
  const currentRowIndex = Math.max(0, CARDS_PER_ROW_OPTIONS.indexOf(cardsPerRow));
  const canDecrementRow = currentRowIndex > 0;
  const canIncrementRow = currentRowIndex < CARDS_PER_ROW_OPTIONS.length - 1;

  const modalContent = mounted ? (
    <div
      data-state={state}
      onClick={() => setOpen(false)}
      className="wg-backdrop fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/60 p-4 backdrop-blur-[2px]"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
        data-state={state}
        onClick={(e) => e.stopPropagation()}
        className="wg-surface wg-modal my-auto flex w-full max-w-md flex-col shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border-warm bg-tabletop/70 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Settings className="h-4 w-4 text-cobalt" />
            <h2 className="font-display text-base font-bold uppercase tracking-wider text-ink">
              Settings
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close settings"
            className="rounded-sm p-1.5 text-ink-muted transition hover:bg-card-paper hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Settings Rows */}
        <div className="space-y-3 p-5">
          {/* 1. Collapsible Theme Row (Starts Minimized) */}
          <div className="rounded-sm border border-border-warm bg-tabletop/60">
            <button
              type="button"
              onClick={() => setThemeExpanded((v) => !v)}
              aria-expanded={themeExpanded}
              className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left transition hover:bg-tabletop"
            >
              <span className="text-xs font-bold text-ink">Theme</span>
              <span className="flex items-center gap-2">
                <span className="flex items-center gap-0.5">
                  {activeTheme.swatches.map((hex, i) => (
                    <span
                      key={i}
                      className="h-3 w-3 rounded-[1px] border border-black/20"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </span>
                <span className="text-xs font-semibold text-ink-muted">{activeTheme.name}</span>
                <ChevronDown
                  className={`h-4 w-4 text-ink-muted transition-transform duration-200 ${
                    themeExpanded ? 'rotate-180' : ''
                  }`}
                />
              </span>
            </button>

            <div className="wg-accordion" data-open={themeExpanded ? 'true' : 'false'}>
              <div>
                <div className="grid grid-cols-2 gap-2 border-t border-border-warm p-2.5">
                  {THEME_OPTIONS.map((opt) => {
                    const active = theme === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setTheme(opt.id)}
                        className={`rounded-sm border-2 p-2.5 text-left transition ${
                          active
                            ? 'border-coral bg-coral-soft'
                            : 'border-border-warm bg-card-paper hover:bg-tabletop-deep'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <div className="flex items-center gap-1">
                            {opt.swatches.map((hex, i) => (
                              <span
                                key={i}
                                className="h-3 w-3 rounded-[1px] border border-black/15"
                                style={{ backgroundColor: hex }}
                              />
                            ))}
                          </div>
                          {active && <Check className="h-3.5 w-3.5 text-coral" />}
                        </div>
                        <p className="mt-1.5 text-xs font-bold leading-tight text-ink">
                          {opt.name}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* 2. Personal Color Row (Clean Color Box -> Opens Color Picker Popup) */}
          <div ref={colorPickerRef} className="relative">
            <div className="flex items-center justify-between gap-2 rounded-sm border border-border-warm bg-tabletop/60 px-3.5 py-2.5">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-ink">Your Color</span>
                {user && savingBoardColor && (
                  <span className="font-mono text-[10px] text-ink-muted">Saving...</span>
                )}
              </div>

              <button
                type="button"
                onClick={() => setColorPickerOpen((v) => !v)}
                aria-expanded={colorPickerOpen}
                aria-label="Open color picker"
                title="Pick your personal color"
                className="h-7 w-12 rounded-sm border-2 border-black/25 shadow-xs transition hover:scale-105 focus:outline-none focus:ring-2 focus:ring-cobalt"
                style={{ backgroundColor: trayColor }}
              />
            </div>

            {colorPickerPresence.mounted && (
              <div
                data-state={colorPickerPresence.state}
                className="wg-surface wg-popover absolute right-0 top-13 z-[60] w-64 space-y-2.5 p-3 shadow-xl"
              >
                <div className="flex items-center gap-2">
                  <label
                    title="Open spectrum color picker"
                    className="relative flex h-8 flex-1 cursor-pointer items-center justify-between gap-2 rounded-sm border border-border-warm bg-tabletop px-2.5 transition hover:border-ink"
                  >
                    <span className="flex items-center gap-2">
                      <span
                        className="h-4 w-4 shrink-0 rounded-[2px] border border-black/20"
                        style={{ backgroundColor: trayColor }}
                      />
                      <span className="text-[11px] font-bold text-ink">Picker</span>
                    </span>
                    <Pipette className="h-3.5 w-3.5 text-ink-muted" />
                    <input
                      type="color"
                      aria-label="Pick any custom color"
                      value={trayColor}
                      onChange={(e) => setTrayColor(e.target.value, { silent: true })}
                      className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                    />
                  </label>

                  <input
                    type="text"
                    value={hexDraft}
                    onChange={(e) => handleHexInputChange(e.target.value)}
                    onBlur={() => setHexDraft(trayColor)}
                    maxLength={7}
                    spellCheck={false}
                    aria-label="Hex color code"
                    className="h-8 w-20 rounded-sm border border-border-warm bg-tabletop px-1.5 text-center font-mono text-[11px] font-bold uppercase text-ink outline-none focus:border-cobalt focus:bg-card-paper"
                  />
                </div>

                <div className="grid grid-cols-8 gap-1">
                  {TRAY_COLOR_OPTIONS.map((opt) => {
                    const active = trayColor.toLowerCase() === opt.hex.toLowerCase();
                    const checkColor = getContrastTextColor(opt.hex);
                    return (
                      <button
                        key={opt.hex}
                        type="button"
                        onClick={() => setTrayColor(opt.hex, { immediate: true })}
                        title={opt.label}
                        className={`flex h-6 w-6 items-center justify-center rounded-[2px] border transition ${
                          active
                            ? 'scale-110 border-ink ring-1 ring-ink/30'
                            : 'border-black/15 hover:scale-105'
                        }`}
                        style={{ backgroundColor: opt.hex }}
                      >
                        {active && <Check className="h-3 w-3" style={{ color: checkColor }} />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* 3. Cards Per Row Stepper (Auto -> 2..8) */}
          <div className="flex items-center justify-between gap-2 rounded-sm border border-border-warm bg-tabletop/60 px-3.5 py-2">
            <span className="text-xs font-bold text-ink">Cards / Row</span>
            <div className="inline-flex items-center rounded-sm border border-border-warm bg-card-paper">
              <button
                type="button"
                disabled={!canDecrementRow}
                onClick={() =>
                  canDecrementRow && setCardsPerRow(CARDS_PER_ROW_OPTIONS[currentRowIndex - 1])
                }
                aria-label="Decrease cards per row"
                className="flex h-7 w-7 items-center justify-center text-ink transition hover:bg-tabletop disabled:opacity-35"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <span className="min-w-[3.25rem] px-1.5 text-center font-mono text-xs font-bold text-ink">
                {cardsPerRow === 'auto' ? 'Auto' : cardsPerRow}
              </span>
              <button
                type="button"
                disabled={!canIncrementRow}
                onClick={() =>
                  canIncrementRow && setCardsPerRow(CARDS_PER_ROW_OPTIONS[currentRowIndex + 1])
                }
                aria-label="Increase cards per row"
                className="flex h-7 w-7 items-center justify-center text-ink transition hover:bg-tabletop disabled:opacity-35"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* 4. Card Flip Animation Row (Right Above SFX / Motion Buttons) */}
          <div className="flex items-center justify-between gap-2 rounded-sm border border-border-warm bg-tabletop/60 px-3.5 py-2">
            <span className="text-xs font-bold text-ink">Card Flip</span>
            <div className="inline-flex rounded-sm border border-border-warm bg-card-paper p-0.5">
              {FLIP_STYLE_OPTIONS.map((opt) => {
                const active = flipStyle === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setFlipStyle(opt.id)}
                    className={`rounded-[2px] px-2.5 py-1 text-xs font-bold transition ${
                      active ? 'bg-cobalt text-white' : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    {FLIP_SHORT_LABELS[opt.id] ?? opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 5. Sound & Motion Toggles */}
          <div className="grid grid-cols-2 gap-2.5 pt-0.5">
            <button
              type="button"
              onClick={() => setSoundEnabled(!soundEnabled)}
              className={`flex items-center justify-center gap-1.5 rounded-sm border px-3 py-2.5 text-xs font-bold transition ${
                soundEnabled
                  ? 'border-sage/40 bg-sage-soft text-sage'
                  : 'border-border-warm bg-tabletop text-ink-muted'
              }`}
            >
              {soundEnabled ? (
                <Volume2 className="h-4 w-4" />
              ) : (
                <VolumeX className="h-4 w-4" />
              )}
              {soundEnabled ? 'SFX On' : 'SFX Off'}
            </button>

            <button
              type="button"
              onClick={() => setReducedMotion(!reducedMotion)}
              className={`flex items-center justify-center gap-1.5 rounded-sm border px-3 py-2.5 text-xs font-bold transition ${
                reducedMotion
                  ? 'border-cobalt bg-cobalt-soft text-cobalt-dark'
                  : 'border-border-warm bg-tabletop text-ink-muted'
              }`}
            >
              <Sparkles className="h-4 w-4" />
              {reducedMotion ? 'Reduced' : 'Full Motion'}
            </button>
          </div>
        </div>

        {/* Footer */}
        <div className="flex justify-end border-t border-border-warm bg-tabletop/50 px-5 py-3">
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="wg-btn-secondary rounded-sm px-5 py-2 text-xs font-bold uppercase tracking-wider"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  ) : null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Settings — theme, personal color & board layout"
        aria-label="Settings"
        aria-haspopup="dialog"
        aria-expanded={open}
        className={`inline-flex items-center gap-1.5 rounded-sm border border-border-warm transition ${
          compact
            ? 'bg-card-paper p-2 text-ink-muted hover:bg-tabletop hover:text-ink'
            : 'bg-tabletop px-3 py-2 text-xs font-bold text-ink hover:bg-tabletop-deep'
        }`}
      >
        <Settings className="h-4 w-4 shrink-0" />
        {!compact && <span className="hidden md:inline">Settings</span>}
      </button>

      {modalContent && typeof document !== 'undefined'
        ? createPortal(modalContent, document.body)
        : null}
    </>
  );
}
