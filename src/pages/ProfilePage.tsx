import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertCircle,
  AtSign,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  Loader2,
  Mail,
  Pipette,
  Save,
  Trash2,
  User as UserIcon,
} from 'lucide-react';
import { getAvatarPublicUrl, useAuth } from '../contexts/AuthContext';
import { CARDS_PER_ROW_OPTIONS, TRAY_COLOR_OPTIONS, useTheme } from '../contexts/ThemeContext';
import { getBorderShadeHex, getContrastTextColor, isValidHexColor } from '../lib/color';
import { supabase } from '../lib/supabase';
import { normalizeUsername, processSquareImage, validateUsername } from '../lib/validation';

type AvailabilityState = 'unchanged' | 'checking' | 'available' | 'taken' | 'invalid';

export default function ProfilePage() {
  const { user, profile, refreshProfile } = useAuth();
  const { trayColor, setTrayColor, savingBoardColor, cardsPerRow, setCardsPerRow } = useTheme();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [username, setUsername] = useState(profile?.username ?? '');
  const [displayName, setDisplayName] = useState(profile?.display_name ?? '');
  const [hexDraft, setHexDraft] = useState(trayColor);
  const [availability, setAvailability] = useState<AvailabilityState>('unchanged');
  const [availabilityHint, setAvailabilityHint] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    setHexDraft(trayColor);
  }, [trayColor]);

  useEffect(() => {
    if (profile) {
      setUsername(profile.username ?? '');
      setDisplayName(profile.display_name ?? '');
    }
  }, [profile]);

  useEffect(() => {
    const normalized = normalizeUsername(username);
    if (!normalized || normalized === (profile?.username ?? '')) {
      setAvailability('unchanged');
      setAvailabilityHint('');
      return;
    }

    const formatErr = validateUsername(normalized);
    if (formatErr) {
      setAvailability('invalid');
      setAvailabilityHint(formatErr);
      return;
    }

    setAvailability('checking');
    setAvailabilityHint('Checking availability...');

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const { data, error: queryError } = await supabase
        .from('profiles')
        .select('id')
        .eq('username', normalized)
        .maybeSingle();

      if (cancelled) return;
      if (queryError) {
        setAvailability('unchanged');
        setAvailabilityHint('');
        return;
      }

      if (data && data.id !== user?.id) {
        setAvailability('taken');
        setAvailabilityHint(`@${normalized} is already taken.`);
      } else {
        setAvailability('available');
        setAvailabilityHint(`@${normalized} is available!`);
      }
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [username, profile?.username, user?.id]);

  const avatarUrl = getAvatarPublicUrl(profile?.avatar_path);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError(null);
    setSuccess(null);

    const normalized = normalizeUsername(username);
    const formatErr = validateUsername(normalized);
    if (formatErr) {
      setError(formatErr);
      return;
    }

    if (availability === 'taken') {
      setError(`@${normalized} is already taken.`);
      return;
    }

    setSaving(true);
    try {
      const trimmedDisplay = displayName.trim();
      const { error: updateError } = await supabase
        .from('profiles')
        .update({
          username: normalized,
          display_name: trimmedDisplay || null,
        })
        .eq('id', user.id);

      if (updateError) {
        if (updateError.code === '23505') {
          setAvailability('taken');
          setAvailabilityHint(`@${normalized} is already taken.`);
          setError(`@${normalized} is already taken.`);
        } else {
          setError(updateError.message);
        }
        return;
      }

      await refreshProfile();
      setAvailability('unchanged');
      setAvailabilityHint('');
      setSuccess('Profile saved!');
    } finally {
      setSaving(false);
    }
  };

  const handleAvatarChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    e.target.value = '';

    setError(null);
    setSuccess(null);

    if (!file.type.startsWith('image/')) {
      setError('Please select a JPEG, PNG, or WebP image.');
      return;
    }

    setUploadingAvatar(true);
    try {
      const { blob, ext, mimeType } = await processSquareImage(file, 256, 0.85);
      const nextPath = `${user.id}/avatar-${Date.now()}.${ext}`;
      const previousPath = profile?.avatar_path;

      const { error: uploadError } = await supabase.storage
        .from('avatars')
        .upload(nextPath, blob, { contentType: mimeType, upsert: true });

      if (uploadError) {
        throw uploadError;
      }

      const { error: updateError } = await supabase
        .from('profiles')
        .update({ avatar_path: nextPath })
        .eq('id', user.id);

      if (updateError) {
        throw updateError;
      }

      if (previousPath && previousPath !== nextPath) {
        await supabase.storage.from('avatars').remove([previousPath]);
      }

      await refreshProfile();
      setSuccess('Avatar updated!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload avatar.');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleRemoveAvatar = async () => {
    if (!user || !profile?.avatar_path) return;
    setError(null);
    setSuccess(null);
    setUploadingAvatar(true);

    try {
      const oldPath = profile.avatar_path;
      const { error: updateError } = await supabase
        .from('profiles')
        .update({ avatar_path: null })
        .eq('id', user.id);

      if (updateError) throw updateError;

      await supabase.storage.from('avatars').remove([oldPath]);
      await refreshProfile();
      setSuccess('Avatar removed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove avatar.');
    } finally {
      setUploadingAvatar(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-ink">Profile Settings</h1>
        <p className="mt-1 text-sm text-ink-muted">
          Manage your player avatar, display name, and unique @username.
        </p>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-coral/30 bg-coral-soft px-4 py-3 text-xs font-semibold text-coral-dark">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-sage/30 bg-sage-soft px-4 py-3 text-xs font-semibold text-sage">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {/* Avatar Card */}
      <section className="rounded-3xl border-2 border-border-warm bg-card-paper p-6 shadow-[var(--shadow-card)]">
        <div className="flex flex-wrap items-center gap-5">
          <div className="relative">
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt={profile?.username ?? 'Player avatar'}
                className="h-24 w-24 rounded-2xl border-2 border-border-warm object-cover shadow-sm"
              />
            ) : (
              <div className="flex h-24 w-24 items-center justify-center rounded-2xl border-2 border-cobalt/30 bg-cobalt-soft font-display text-3xl font-bold text-cobalt-dark">
                {(profile?.display_name || profile?.username || user?.email || '?')[0].toUpperCase()}
              </div>
            )}
            {uploadingAvatar && (
              <div className="absolute inset-0 flex items-center justify-center rounded-2xl bg-black/50">
                <Loader2 className="h-6 w-6 animate-spin text-white" />
              </div>
            )}
          </div>

          <div className="flex-1 space-y-2">
            <h2 className="text-lg font-bold text-ink">
              {profile?.display_name || (profile?.username ? `@${profile.username}` : 'Player')}
            </h2>
            <p className="text-xs text-ink-muted">
              Auto-cropped to a crisp 256×256 square. JPEG, PNG, or WebP up to 2 MB.
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => void handleAvatarChange(e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploadingAvatar}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-cobalt px-3.5 py-2 text-xs font-bold text-white shadow-[var(--shadow-button-cobalt)] transition hover:bg-cobalt-dark disabled:opacity-50"
              >
                <Camera className="h-3.5 w-3.5" />
                Upload Photo
              </button>
              {profile?.avatar_path && (
                <button
                  type="button"
                  disabled={uploadingAvatar}
                  onClick={() => void handleRemoveAvatar()}
                  className="inline-flex items-center gap-1.5 rounded-xl border-2 border-border-warm bg-tabletop px-3.5 py-2 text-xs font-bold text-ink-muted transition hover:border-coral/40 hover:bg-coral-soft hover:text-coral-dark disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Remove
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Profile Form */}
      <section className="rounded-3xl border-2 border-border-warm bg-card-paper p-6 shadow-[var(--shadow-card)]">
        <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-4">
          <div>
            <label htmlFor="profile-username" className="block text-xs font-bold text-ink">
              Unique @username
            </label>
            <div className="relative mt-1.5">
              <AtSign className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
              <input
                id="profile-username"
                type="text"
                required
                maxLength={20}
                value={username}
                onChange={(e) => setUsername(normalizeUsername(e.target.value))}
                className="w-full rounded-xl border-2 border-border-warm bg-tabletop py-2.5 pl-10 pr-10 text-sm font-semibold text-ink outline-none transition focus:border-cobalt focus:bg-card-paper"
              />
              <div className="absolute right-3.5 top-1/2 -translate-y-1/2">
                {availability === 'checking' && (
                  <Loader2 className="h-4 w-4 animate-spin text-ink-muted" />
                )}
                {availability === 'available' && <CheckCircle2 className="h-4 w-4 text-sage" />}
                {(availability === 'taken' || availability === 'invalid') && (
                  <AlertCircle className="h-4 w-4 text-coral" />
                )}
              </div>
            </div>
            {availabilityHint && (
              <p
                className={`mt-1.5 text-xs font-medium ${
                  availability === 'available'
                    ? 'text-sage'
                    : availability === 'taken' || availability === 'invalid'
                      ? 'text-coral-dark'
                      : 'text-ink-muted'
                }`}
              >
                {availabilityHint}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="profile-display-name" className="block text-xs font-bold text-ink">
              Display Name
            </label>
            <div className="relative mt-1.5">
              <UserIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
              <input
                id="profile-display-name"
                type="text"
                maxLength={40}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Optional display name"
                className="w-full rounded-xl border-2 border-border-warm bg-tabletop py-2.5 pl-10 pr-3.5 text-sm font-medium text-ink outline-none transition focus:border-cobalt focus:bg-card-paper"
              />
            </div>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={
                saving ||
                availability === 'taken' ||
                availability === 'invalid' ||
                availability === 'checking'
              }
              className="inline-flex items-center gap-2 rounded-xl bg-coral px-5 py-2.5 text-sm font-bold text-white shadow-[var(--shadow-button-coral)] transition hover:bg-coral-dark active:translate-y-0.5 disabled:opacity-50"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Save Changes
            </button>
          </div>
        </form>
      </section>

      {/* Personal Board Color */}
      <section className="rounded-3xl border-2 border-border-warm bg-card-paper p-6 shadow-[var(--shadow-card)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-ink">Personal Board Color</h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              Saved to your account. Colors your card borders, flipped cards, and how your opponent sees your board.
            </p>
          </div>
          <span className="font-mono text-[11px] font-bold text-ink-muted">
            {savingBoardColor ? 'Saving...' : trayColor.toUpperCase()}
          </span>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <label className="relative inline-flex h-10 cursor-pointer items-center gap-2.5 rounded-sm border-2 border-border-warm bg-tabletop px-3.5 transition hover:border-ink">
            <span
              className="h-5 w-5 rounded-[2px] border border-black/20"
              style={{ backgroundColor: trayColor }}
            />
            <span className="text-xs font-bold text-ink">Pick Any Color</span>
            <Pipette className="h-3.5 w-3.5 text-ink-muted" />
            <input
              type="color"
              aria-label="Choose your personal board color"
              value={trayColor}
              onChange={(e) => setTrayColor(e.target.value, { silent: true })}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
          </label>

          <input
            type="text"
            value={hexDraft}
            onChange={(e) => {
              const cleaned = e.target.value.startsWith('#') ? e.target.value : `#${e.target.value}`;
              setHexDraft(cleaned.slice(0, 7));
              if (isValidHexColor(cleaned)) {
                setTrayColor(cleaned, { silent: true });
              }
            }}
            onBlur={() => setHexDraft(trayColor)}
            maxLength={7}
            spellCheck={false}
            aria-label="Personal hex color"
            className="h-10 w-28 rounded-sm border-2 border-border-warm bg-tabletop px-3 text-center font-mono text-xs font-bold uppercase text-ink outline-none focus:border-cobalt focus:bg-card-paper"
          />

          <div className="flex flex-wrap items-center gap-1.5">
            {TRAY_COLOR_OPTIONS.map((opt) => {
              const active = trayColor.toLowerCase() === opt.hex.toLowerCase();
              return (
                <button
                  key={opt.hex}
                  type="button"
                  title={opt.label}
                  onClick={() => setTrayColor(opt.hex, { immediate: true })}
                  className={`flex h-8 w-8 items-center justify-center rounded-[2px] border-2 transition ${
                    active ? 'scale-105 border-ink ring-1 ring-ink/30' : 'border-black/15 hover:scale-105'
                  }`}
                  style={{ backgroundColor: opt.hex }}
                >
                  {active && (
                    <Check
                      className="h-4 w-4"
                      style={{ color: getContrastTextColor(opt.hex) }}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Mini Preview */}
        <div className="mt-4 flex flex-wrap items-center gap-4 border-t border-border-warm pt-4">
          <div className="flex items-center gap-2.5">
            <div
              className="flex h-12 w-10 items-center justify-center rounded-[2px] border-2 text-[9px] font-bold"
              style={{
                backgroundColor: trayColor,
                borderColor: getBorderShadeHex(trayColor),
                color: getContrastTextColor(trayColor),
              }}
            >
              Down
            </div>
            <span className="text-[11px] font-medium text-ink-muted">Your flipped card</span>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="flex items-end gap-1">
              {[true, true, true, false, true].map((up, i) => (
                <span
                  key={i}
                  className={`block h-6 w-3.5 rounded-[2px] border ${
                    up ? '' : 'border-border-warm bg-tabletop-deep opacity-30'
                  }`}
                  style={
                    up
                      ? {
                          backgroundColor: trayColor,
                          borderColor: getBorderShadeHex(trayColor),
                        }
                      : undefined
                  }
                />
              ))}
            </div>
            <span className="text-[11px] font-medium text-ink-muted">Opponent&apos;s view of your board</span>
          </div>
        </div>

        {/* Cards Per Row */}
        <div className="mt-4 border-t border-border-warm pt-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-ink">Cards Per Row</p>
              <p className="text-[11px] text-ink-muted">
                Automatically resizes every card on your game board to fit evenly in each row.
              </p>
            </div>
            <span className="font-mono text-xs font-bold text-ink-muted">
              {cardsPerRow === 'auto' ? 'Auto' : `${cardsPerRow} / row`}
            </span>
          </div>
          <div className="mt-2.5 grid grid-cols-4 gap-2 sm:grid-cols-8">
            {CARDS_PER_ROW_OPTIONS.map((opt) => {
              const active = cardsPerRow === opt;
              return (
                <button
                  key={String(opt)}
                  type="button"
                  onClick={() => setCardsPerRow(opt)}
                  className={`rounded-sm border-2 py-2 text-center font-mono text-xs font-bold transition ${
                    active
                      ? 'border-cobalt bg-cobalt-soft text-ink'
                      : 'border-border-warm bg-tabletop text-ink-muted hover:text-ink'
                  }`}
                >
                  {opt === 'auto' ? 'Auto' : opt}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Account Info */}
      <section className="rounded-3xl border-2 border-border-warm bg-card-paper p-6 shadow-[var(--shadow-card)]">
        <h2 className="text-sm font-bold uppercase tracking-wide text-ink-muted">Account</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div className="flex items-center gap-3 rounded-xl border border-border-warm bg-tabletop px-3.5 py-2.5">
            <Mail className="h-4 w-4 text-ink-muted" />
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-ink-muted">Email</p>
              <p className="truncate text-xs font-bold text-ink">{user?.email}</p>
            </div>
          </div>
          <div className="flex items-center gap-3 rounded-xl border border-border-warm bg-tabletop px-3.5 py-2.5">
            <Calendar className="h-4 w-4 text-ink-muted" />
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-ink-muted">Member Since</p>
              <p className="truncate text-xs font-bold text-ink">
                {profile?.created_at
                  ? new Date(profile.created_at).toLocaleDateString()
                  : 'Today'}
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
