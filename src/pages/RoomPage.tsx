import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Copy,
  Link2,
  Loader2,
  LogOut,
  Play,
  Send,
  Trash2,
  UserPlus,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { getAvatarPublicUrl, useAuth } from '../contexts/AuthContext';
import LiveMatchView from '../components/game/LiveMatchView';
import { useSignedImageUrls } from '../hooks/useSignedImageUrls';
import { supabase } from '../lib/supabase';
import type { Tables } from '../types/database';

type MatchRow = Tables<'matches'>;
type MatchCardRow = Tables<'match_cards'>;

interface SeatProfile {
  id: string;
  username: string | null;
  display_name: string | null;
  avatar_path: string | null;
}

export default function RoomPage() {
  const { code } = useParams<{ code: string }>();
  const roomCode = (code ?? '').trim().toUpperCase();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [match, setMatch] = useState<MatchRow | null>(null);
  const [cards, setCards] = useState<MatchCardRow[]>([]);
  const [hostProfile, setHostProfile] = useState<SeatProfile | null>(null);
  const [guestProfile, setGuestProfile] = useState<SeatProfile | null>(null);
  const [friends, setFriends] = useState<SeatProfile[]>([]);
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(new Set());

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);
  const [invitedIds, setInvitedIds] = useState<Set<string>>(new Set());
  const [invitingId, setInvitingId] = useState<string | null>(null);
  const [updatingRule, setUpdatingRule] = useState(false);
  const [starting, setStarting] = useState(false);

  const loadProfiles = useCallback(async (hostId: string, guestId: string | null) => {
    const ids = guestId ? [hostId, guestId] : [hostId];
    const { data } = await supabase
      .from('profiles')
      .select('id, username, display_name, avatar_path')
      .in('id', ids);

    if (data) {
      setHostProfile(data.find((p) => p.id === hostId) ?? null);
      setGuestProfile(guestId ? data.find((p) => p.id === guestId) ?? null : null);
    }
  }, []);

  const loadRoom = useCallback(async () => {
    if (!user || !roomCode) return;
    setLoading(true);
    setError(null);

    // join_match_by_code safely returns the match if already a participant OR claims open guest seat
    const { data: joinedMatch, error: joinErr } = await supabase.rpc('join_match_by_code', {
      p_room_code: roomCode,
    });

    if (joinErr || !joinedMatch) {
      setError(joinErr?.message ?? 'Room not found.');
      setLoading(false);
      return;
    }

    setMatch(joinedMatch);

    const [cardsRes] = await Promise.all([
      supabase
        .from('match_cards')
        .select('*')
        .eq('match_id', joinedMatch.id)
        .order('position', { ascending: true }),
      loadProfiles(joinedMatch.host_id, joinedMatch.guest_id),
    ]);

    setCards(cardsRes.data ?? []);

    // Load host's accepted friends for quick invites
    if (joinedMatch.host_id === user.id) {
      const { data: friendships } = await supabase
        .from('friendships')
        .select(
          `
          requester_id,
          addressee_id,
          requester:profiles!friendships_requester_id_fkey ( id, username, display_name, avatar_path ),
          addressee:profiles!friendships_addressee_id_fkey ( id, username, display_name, avatar_path )
        `
        )
        .eq('status', 'accepted');

      const mapped = (friendships ?? [])
        .map((row) =>
          (row.requester_id === user.id ? row.addressee : row.requester) as SeatProfile | null
        )
        .filter((f): f is SeatProfile => Boolean(f));
      setFriends(mapped);
    }

    setLoading(false);
  }, [user, roomCode, loadProfiles]);

  useEffect(() => {
    void loadRoom();
  }, [loadRoom]);

  // Realtime subscription: Postgres Changes on this match + Presence
  useEffect(() => {
    if (!match?.id || !user) return;
    const matchId = match.id;

    const channel = supabase
      .channel(`room:${matchId}`, {
        config: { presence: { key: user.id } },
      })
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'matches',
          filter: `id=eq.${matchId}`,
        },
        (payload) => {
          const updated = payload.new as MatchRow;
          setMatch(updated);
          void loadProfiles(updated.host_id, updated.guest_id);
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'DELETE',
          schema: 'public',
          table: 'matches',
          filter: `id=eq.${matchId}`,
        },
        () => {
          setError('The host closed this lobby.');
          setMatch(null);
        }
      )
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState();
        setOnlineUserIds(new Set(Object.keys(state)));
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await channel.track({ user_id: user.id, online_at: new Date().toISOString() });
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [match?.id, user, loadProfiles]);

  const storagePaths = useMemo(() => cards.map((c) => c.storage_path_snapshot), [cards]);
  const { urls } = useSignedImageUrls(storagePaths);

  const isHost = Boolean(match && user && match.host_id === user.id);

  const handleCopy = async (type: 'code' | 'link') => {
    if (!match) return;
    const value =
      type === 'code'
        ? match.room_code
        : `${window.location.origin}/room/${match.room_code}`;
    await navigator.clipboard.writeText(value);
    setCopiedType(type);
    window.setTimeout(() => setCopiedType(null), 2000);
  };

  const handleUpdateRule = async (
    patch: Partial<Pick<MatchRow, 'game_mode' | 'secret_selection' | 'wrong_guess_rule'>>
  ) => {
    if (!match || !isHost || match.status !== 'lobby') return;
    setUpdatingRule(true);
    setActionError(null);
    const { data, error: updateErr } = await supabase
      .from('matches')
      .update(patch)
      .eq('id', match.id)
      .select('*')
      .single();

    if (updateErr) {
      setActionError(updateErr.message);
    } else if (data) {
      setMatch(data);
    }
    setUpdatingRule(false);
  };

  const handleInviteFriend = async (friendId: string) => {
    if (!match) return;
    setInvitingId(friendId);
    setActionError(null);
    const { error: inviteErr } = await supabase.rpc('invite_friend_to_match', {
      p_match_id: match.id,
      p_invitee_id: friendId,
    });
    if (inviteErr) {
      setActionError(inviteErr.message);
    } else {
      setInvitedIds((prev) => new Set(prev).add(friendId));
    }
    setInvitingId(null);
  };

  const handleStartMatch = async () => {
    if (!match || !isHost) return;
    setStarting(true);
    setActionError(null);
    const { data, error: startErr } = await supabase.rpc('start_match', {
      p_match_id: match.id,
    });
    if (startErr) {
      setActionError(startErr.message);
      setStarting(false);
      return;
    }
    if (data) {
      setMatch(data);
    }
    setStarting(false);
  };

  const handleLeaveLobby = async () => {
    if (!match) return;
    setActionError(null);
    if (isHost) {
      const confirmed = window.confirm('Close this lobby room?');
      if (!confirmed) return;
      await supabase.from('matches').delete().eq('id', match.id);
      navigate('/play');
    } else {
      await supabase.rpc('leave_match_lobby', { p_match_id: match.id });
      navigate('/play');
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-coral" />
      </div>
    );
  }

  if (error || !match) {
    return (
      <div className="mx-auto max-w-lg rounded-3xl border-2 border-border-warm bg-card-paper p-8 text-center shadow-[var(--shadow-card)]">
        <AlertCircle className="mx-auto h-10 w-10 text-coral" />
        <h1 className="mt-3 text-xl font-bold text-ink">Couldn&apos;t open room</h1>
        <p className="mt-1 text-sm text-ink-muted">{error}</p>
        <Link
          to="/play"
          className="mt-5 inline-flex items-center gap-2 rounded-xl bg-coral px-5 py-2.5 text-xs font-bold text-white shadow-[var(--shadow-button-coral)]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Play
        </Link>
      </div>
    );
  }

  // Live gameplay (picking / playing / finished)
  if (match.status !== 'lobby' && user) {
    return (
      <LiveMatchView
        key={match.id}
        match={match}
        cards={cards}
        urls={urls}
        currentUserId={user.id}
        hostProfile={hostProfile}
        guestProfile={guestProfile}
        onlineUserIds={onlineUserIds}
        onMatchUpdated={(updated) => setMatch(updated)}
      />
    );
  }

  const hostOnline = onlineUserIds.has(match.host_id);
  const guestOnline = match.guest_id ? onlineUserIds.has(match.guest_id) : false;

  return (
    <div className="space-y-6">
      {/* Room Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border-2 border-border-warm bg-card-paper p-6 shadow-[var(--shadow-card)]">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-coral-soft px-2.5 py-0.5 text-[11px] font-bold uppercase text-coral-dark">
              Live Lobby
            </span>
            <span className="text-xs font-semibold text-ink-muted">{cards.length} cards</span>
          </div>
          <div className="flex items-center gap-3">
            <h1 className="font-mono text-3xl font-bold tracking-widest text-ink">
              {match.room_code}
            </h1>
            <button
              type="button"
              onClick={() => void handleCopy('code')}
              className="inline-flex items-center gap-1 rounded-xl border border-border-warm bg-tabletop px-3 py-1.5 text-xs font-bold text-ink hover:bg-tabletop-deep"
            >
              {copiedType === 'code' ? (
                <>
                  <Check className="h-3.5 w-3.5 text-sage" />
                  Copied!
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Code
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => void handleCopy('link')}
              className="inline-flex items-center gap-1 rounded-xl border border-border-warm bg-tabletop px-3 py-1.5 text-xs font-bold text-ink hover:bg-tabletop-deep"
            >
              {copiedType === 'link' ? (
                <>
                  <Check className="h-3.5 w-3.5 text-sage" />
                  Link Copied!
                </>
              ) : (
                <>
                  <Link2 className="h-3.5 w-3.5" />
                  Share Link
                </>
              )}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleLeaveLobby()}
            className="inline-flex items-center gap-1.5 rounded-xl border-2 border-border-warm bg-tabletop px-3.5 py-2 text-xs font-bold text-ink-muted hover:border-coral hover:bg-coral-soft hover:text-coral-dark"
          >
            {isHost ? <Trash2 className="h-3.5 w-3.5" /> : <LogOut className="h-3.5 w-3.5" />}
            {isHost ? 'Close Room' : 'Leave Seat'}
          </button>

          {isHost && (
            <button
              type="button"
              disabled={starting || !match.guest_id || cards.length < 4}
              onClick={() => void handleStartMatch()}
              className="inline-flex items-center gap-2 rounded-xl bg-coral px-5 py-2.5 text-sm font-bold text-white shadow-[var(--shadow-button-coral)] transition hover:bg-coral-dark disabled:opacity-50"
            >
              {starting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Play className="h-4 w-4" />
              )}
              {match.guest_id ? 'Start Match' : 'Waiting for Player 2...'}
            </button>
          )}
        </div>
      </div>

      {actionError && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-coral/30 bg-coral-soft px-4 py-3 text-xs font-semibold text-coral-dark">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      {/* Player Seats */}
      <div className="grid gap-4 md:grid-cols-2">
        <SeatCard
          roleLabel="Player 1 · Host"
          accent="coral"
          profile={hostProfile}
          online={hostOnline}
          isYou={match.host_id === user?.id}
        />
        <SeatCard
          roleLabel="Player 2 · Challenger"
          accent="cobalt"
          profile={guestProfile}
          online={guestOnline}
          isYou={match.guest_id === user?.id}
          emptyMessage="Share the room code, link, or invite a friend below."
        />
      </div>

      {/* Live Match Rules + Invite Friends */}
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="rounded-3xl border-2 border-border-warm bg-card-paper p-5 shadow-[var(--shadow-card)] lg:col-span-2">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-ink">Match Rules</h2>
            <span className="text-[11px] font-semibold text-ink-muted">
              {isHost ? 'Host controls · syncs live' : 'Configured by host'}
            </span>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <LobbyRuleToggle
              label="Game Mode"
              value={match.game_mode}
              disabled={!isHost || updatingRule}
              options={[
                { value: 'structured', label: 'Structured Q&A' },
                { value: 'freeplay', label: 'Free Play / Voice' },
              ]}
              onChange={(value) => void handleUpdateRule({ game_mode: value })}
            />
            <LobbyRuleToggle
              label="Secret Card"
              value={match.secret_selection}
              disabled={!isHost || updatingRule}
              options={[
                { value: 'random', label: 'Random' },
                { value: 'pick', label: 'Pick Your Own' },
              ]}
              onChange={(value) => void handleUpdateRule({ secret_selection: value })}
            />
            <LobbyRuleToggle
              label="Wrong Final Guess"
              value={match.wrong_guess_rule}
              disabled={!isHost || updatingRule}
              options={[
                { value: 'sudden_death', label: 'Sudden Death' },
                { value: 'forgiving', label: 'Forgiving' },
              ]}
              onChange={(value) => void handleUpdateRule({ wrong_guess_rule: value })}
            />
          </div>
        </section>

        {/* Invite Friends (Host) */}
        <section className="rounded-3xl border-2 border-border-warm bg-card-paper p-5 shadow-[var(--shadow-card)]">
          <h2 className="flex items-center gap-2 text-base font-bold text-ink">
            <UserPlus className="h-4 w-4 text-cobalt" />
            Invite Friends
          </h2>

          {!isHost ? (
            <p className="mt-3 text-xs text-ink-muted">
              You&apos;re seated as Player 2! Waiting for the host to start the match.
            </p>
          ) : friends.length === 0 ? (
            <p className="mt-3 text-xs text-ink-muted">
              No friends added yet. Share the room code above or{' '}
              <Link to="/friends" className="font-bold text-cobalt underline">
                add friends
              </Link>
              .
            </p>
          ) : (
            <div className="mt-3 max-h-44 space-y-2 overflow-y-auto">
              {friends.map((f) => {
                const alreadySeated = match.guest_id === f.id;
                const sent = invitedIds.has(f.id);
                return (
                  <div
                    key={f.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-border-warm bg-tabletop px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-ink">
                        {f.display_name || `@${f.username}`}
                      </p>
                      <p className="truncate text-[11px] text-ink-muted">@{f.username}</p>
                    </div>
                    {alreadySeated ? (
                      <span className="rounded-full bg-sage-soft px-2.5 py-0.5 text-[11px] font-bold text-sage">
                        Joined
                      </span>
                    ) : sent ? (
                      <span className="rounded-full bg-cobalt-soft px-2.5 py-0.5 text-[11px] font-bold text-cobalt-dark">
                        Invited!
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={invitingId === f.id || Boolean(match.guest_id)}
                        onClick={() => void handleInviteFriend(f.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-cobalt px-2.5 py-1 text-[11px] font-bold text-white hover:bg-cobalt-dark disabled:opacity-40"
                      >
                        {invitingId === f.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Send className="h-3 w-3" />
                        )}
                        Invite
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Match Deck Preview */}
      <section className="rounded-3xl border-2 border-border-warm bg-card-paper p-6 shadow-[var(--shadow-card)]">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-ink">Match Deck Preview ({cards.length} cards)</h2>
          <span className="text-xs text-ink-muted">Visible to both players</span>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
          {cards.map((card) => {
            const url = urls[card.storage_path_snapshot];
            return (
              <div
                key={card.id}
                className="overflow-hidden rounded-xl border border-border-warm bg-tabletop"
              >
                <div className="aspect-square bg-tabletop-deep">
                  {url ? (
                    <img
                      src={url}
                      alt={card.label_snapshot}
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-ink-muted">
                      <Loader2 className="h-4 w-4 animate-spin" />
                    </div>
                  )}
                </div>
                <p className="truncate px-2 py-1.5 text-center text-[11px] font-bold text-ink">
                  {card.label_snapshot}
                </p>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

function SeatCard({
  roleLabel,
  accent,
  profile,
  online,
  isYou,
  emptyMessage,
}: {
  roleLabel: string;
  accent: 'coral' | 'cobalt';
  profile: SeatProfile | null;
  online: boolean;
  isYou: boolean;
  emptyMessage?: string;
}) {
  const avatarUrl = getAvatarPublicUrl(profile?.avatar_path);
  const borderClass = accent === 'coral' ? 'border-coral/40' : 'border-cobalt/40';
  const badgeClass =
    accent === 'coral' ? 'bg-coral-soft text-coral-dark' : 'bg-cobalt-soft text-cobalt-dark';

  return (
    <div
      className={`rounded-3xl border-2 ${borderClass} bg-card-paper p-5 shadow-[var(--shadow-card)]`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${badgeClass}`}>
          {roleLabel} {isYou ? '(You)' : ''}
        </span>
        {profile && (
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
              online ? 'bg-sage-soft text-sage' : 'bg-tabletop-deep text-ink-muted'
            }`}
          >
            {online ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
            {online ? 'Online' : 'Offline'}
          </span>
        )}
      </div>

      {profile ? (
        <div className="mt-4 flex items-center gap-3">
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt={profile.username ?? 'Player'}
              className="h-12 w-12 rounded-2xl border border-border-warm object-cover"
            />
          ) : (
            <div
              className={`flex h-12 w-12 items-center justify-center rounded-2xl font-display text-lg font-bold ${badgeClass}`}
            >
              {(profile.display_name || profile.username || '?')[0].toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <p className="truncate text-base font-bold text-ink">
              {profile.display_name || `@${profile.username}`}
            </p>
            <p className="truncate text-xs font-semibold text-ink-muted">@{profile.username}</p>
          </div>
        </div>
      ) : (
        <div className="mt-4 flex items-center gap-3 text-ink-muted">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border-2 border-dashed border-border-warm bg-tabletop">
            <Users className="h-5 w-5 opacity-50" />
          </div>
          <p className="text-xs font-medium">{emptyMessage}</p>
        </div>
      )}
    </div>
  );
}

function LobbyRuleToggle({
  label,
  value,
  disabled,
  options,
  onChange,
}: {
  label: string;
  value: string;
  disabled: boolean;
  options: Array<{ value: string; label: string }>;
  onChange: (value: string) => void;
}) {
  return (
    <div className="space-y-1.5">
      <p className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">{label}</p>
      <div className="flex flex-col gap-1.5">
        {options.map((opt) => {
          const active = value === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              disabled={disabled}
              onClick={() => onChange(opt.value)}
              className={`rounded-xl border-2 px-3 py-2 text-left text-xs font-bold transition ${
                active
                  ? 'border-cobalt bg-cobalt-soft text-cobalt-dark'
                  : 'border-border-warm bg-tabletop text-ink-muted'
              } ${disabled ? 'cursor-default' : 'hover:border-cobalt/60'}`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
