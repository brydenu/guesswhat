import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { RealtimeChannel } from '@supabase/supabase-js';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  ChevronDown,
  Copy,
  Link2,
  Loader2,
  LogOut,
  Play,
  Send,
  SlidersHorizontal,
  Trash2,
  UserPlus,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import AppShell from '../components/AppShell';
import CardPhoto from '../components/CardPhoto';
import LiveMatchView from '../components/game/LiveMatchView';
import SessionScorePill, {
  computeSessionScore,
  type SessionScore,
} from '../components/game/SessionScorePill';
import { getAvatarPublicUrl, useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { useSignedImageUrls } from '../hooks/useSignedImageUrls';
import { getBorderShadeHex, isValidHexColor, resolveOpponentBoardColor } from '../lib/color';
import { supabase } from '../lib/supabase';
import type { Tables } from '../types/database';

type MatchRow = Tables<'matches'>;
type MatchCardRow = Tables<'match_cards'>;

interface SeatProfile {
  id: string;
  username: string | null;
  display_name: string | null;
  avatar_path: string | null;
  board_color: string | null;
}

export default function RoomPage() {
  const { code } = useParams<{ code: string }>();
  const roomCode = (code ?? '').trim().toUpperCase();
  const { user } = useAuth();
  const { trayColor } = useTheme();
  const navigate = useNavigate();

  const [match, setMatch] = useState<MatchRow | null>(null);
  const [cards, setCards] = useState<MatchCardRow[]>([]);
  const [hostProfile, setHostProfile] = useState<SeatProfile | null>(null);
  const [guestProfile, setGuestProfile] = useState<SeatProfile | null>(null);
  const [friends, setFriends] = useState<SeatProfile[]>([]);
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(new Set());
  const [liveBoardColors, setLiveBoardColors] = useState<Record<string, string>>({});
  const [seriesFinishedMatches, setSeriesFinishedMatches] = useState<
    Array<{ id: number; winner_id: string | null }>
  >([]);

  const roomChannelRef = useRef<RealtimeChannel | null>(null);
  const trayColorRef = useRef(trayColor);
  trayColorRef.current = trayColor;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);
  const [invitedIds, setInvitedIds] = useState<Set<string>>(new Set());
  const [invitingId, setInvitingId] = useState<string | null>(null);
  const [updatingRule, setUpdatingRule] = useState(false);
  const [twistsOpen, setTwistsOpen] = useState(false);
  const [starting, setStarting] = useState(false);

  const loadProfiles = useCallback(async (hostId: string, guestId: string | null) => {
    const ids = guestId ? [hostId, guestId] : [hostId];
    const { data } = await supabase
      .from('profiles')
      .select('id, username, display_name, avatar_path, board_color')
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
          requester:profiles!friendships_requester_id_fkey ( id, username, display_name, avatar_path, board_color ),
          addressee:profiles!friendships_addressee_id_fkey ( id, username, display_name, avatar_path, board_color )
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

  // Load Chess.com-style session / Best-of-N series scoreboard whenever series or status updates
  useEffect(() => {
    if (!match?.series_id) {
      setSeriesFinishedMatches([]);
      return;
    }
    let active = true;
    async function loadSeries() {
      const { data } = await supabase
        .from('matches')
        .select('id, winner_id')
        .eq('series_id', match!.series_id)
        .eq('status', 'finished');
      if (active && data) {
        setSeriesFinishedMatches(data);
      }
    }
    void loadSeries();
    return () => {
      active = false;
    };
  }, [match?.series_id, match?.status, match?.winner_id]);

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
        const state = channel.presenceState<{ user_id?: string; board_color?: string }>();
        setOnlineUserIds(new Set(Object.keys(state)));
        const nextColors: Record<string, string> = {};
        for (const [uid, metas] of Object.entries(state)) {
          const latest = metas[metas.length - 1];
          if (latest && isValidHexColor(latest.board_color)) {
            nextColors[uid] = latest.board_color.trim().toLowerCase();
          }
        }
        setLiveBoardColors(nextColors);
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          roomChannelRef.current = channel;
          await channel.track({
            user_id: user.id,
            board_color: trayColorRef.current,
            online_at: new Date().toISOString(),
          });
        }
      });

    return () => {
      if (roomChannelRef.current === channel) {
        roomChannelRef.current = null;
      }
      void supabase.removeChannel(channel);
    };
  }, [match?.id, user, loadProfiles]);

  // Live-sync personal color changes to opponent in the active room
  useEffect(() => {
    const channel = roomChannelRef.current;
    if (!channel || !user) return;
    const timer = window.setTimeout(() => {
      void channel.track({
        user_id: user.id,
        board_color: trayColor,
        online_at: new Date().toISOString(),
      });
    }, 120);
    return () => window.clearTimeout(timer);
  }, [trayColor, user]);

  const storagePaths = useMemo(() => cards.map((c) => c.storage_path_snapshot), [cards]);
  const { urls, failedPaths } = useSignedImageUrls(storagePaths);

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
    patch: Partial<
      Pick<
        MatchRow,
        | 'game_mode'
        | 'secret_selection'
        | 'wrong_guess_rule'
        | 'allow_free_text_answers'
        | 'series_best_of'
        | 'hide_card_names'
        | 'question_limit'
        | 'turn_timer_seconds'
        | 'turn_timer_action'
        | 'secret_count'
        | 'double_secret_guess_mode'
      >
    >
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

  const effectiveHostProfile = useMemo<SeatProfile | null>(() => {
    if (!hostProfile) return null;
    const liveColor =
      user?.id === hostProfile.id
        ? trayColor
        : liveBoardColors[hostProfile.id] ?? hostProfile.board_color;
    return { ...hostProfile, board_color: liveColor };
  }, [hostProfile, liveBoardColors, trayColor, user?.id]);

  const effectiveGuestProfile = useMemo<SeatProfile | null>(() => {
    if (!guestProfile) return null;
    const liveColor =
      user?.id === guestProfile.id
        ? trayColor
        : liveBoardColors[guestProfile.id] ?? guestProfile.board_color;
    return { ...guestProfile, board_color: liveColor };
  }, [guestProfile, liveBoardColors, trayColor, user?.id]);

  const sessionScore = useMemo<SessionScore>(() => {
    if (!user) {
      return computeSessionScore([], '', match?.series_best_of ?? null);
    }
    return computeSessionScore(seriesFinishedMatches, user.id, match?.series_best_of ?? null);
  }, [seriesFinishedMatches, user, match?.series_best_of]);

  if (loading) {
    return (
      <AppShell>
        <div className="flex items-center justify-center py-20">
          <Loader2 className="h-6 w-6 animate-spin text-coral" />
        </div>
      </AppShell>
    );
  }

  if (error || !match) {
    return (
      <AppShell>
        <div className="wg-surface mx-auto max-w-lg p-8 text-center">
          <AlertCircle className="mx-auto h-10 w-10 text-coral" />
          <h1 className="mt-3 text-xl font-bold text-ink">Couldn&apos;t open room</h1>
          <p className="mt-1 text-sm text-ink-muted">{error}</p>
          <Link
            to="/play"
            className="wg-btn-primary mt-5 inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Play
          </Link>
        </div>
      </AppShell>
    );
  }

  // Immersive full-screen gameplay (picking / playing / finished)
  if (match.status !== 'lobby' && user) {
    return (
      <AppShell immersive>
        <LiveMatchView
          key={match.id}
          match={match}
          cards={cards}
          urls={urls}
          failedPaths={failedPaths}
          currentUserId={user.id}
          hostProfile={effectiveHostProfile}
          guestProfile={effectiveGuestProfile}
          onlineUserIds={onlineUserIds}
          sessionScore={sessionScore}
          onMatchUpdated={(updated) => setMatch(updated)}
        />
      </AppShell>
    );
  }

  const hostOnline = onlineUserIds.has(match.host_id);
  const guestOnline = match.guest_id ? onlineUserIds.has(match.guest_id) : false;

  return (
    <AppShell>
    <div className="space-y-6">
      {/* Room Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border-2 border-border-warm bg-card-paper p-6 shadow-[var(--shadow-card)]">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-coral-soft px-2.5 py-0.5 text-[11px] font-bold uppercase text-coral-dark">
              Live Lobby
            </span>
            <span className="text-xs font-bold text-ink">
              {match.board_title_snapshot ?? 'Custom Mix'}
            </span>
            <span className="text-xs text-ink-muted">·</span>
            <span className="text-xs font-semibold text-ink-muted">{cards.length} cards</span>
            {(sessionScore.roundsCompleted > 0 || sessionScore.bestOf) && (
              <SessionScorePill
                score={sessionScore}
                myName="You"
                opponentName={
                  (isHost
                    ? effectiveGuestProfile?.display_name || effectiveGuestProfile?.username
                    : effectiveHostProfile?.display_name || effectiveHostProfile?.username) ||
                  'Opponent'
                }
                variant="compact"
              />
            )}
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
          boardColor={
            match.host_id === user?.id
              ? trayColor
              : resolveOpponentBoardColor(effectiveHostProfile?.board_color, trayColor, false)
          }
          profile={effectiveHostProfile}
          online={hostOnline}
          isYou={match.host_id === user?.id}
        />
        <SeatCard
          roleLabel="Player 2 · Challenger"
          accent="cobalt"
          boardColor={
            match.guest_id === user?.id
              ? trayColor
              : effectiveGuestProfile
                ? resolveOpponentBoardColor(effectiveGuestProfile.board_color, trayColor, true)
                : null
          }
          profile={effectiveGuestProfile}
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

          <div className="mt-3 grid gap-3 border-t border-border-warm pt-3 sm:grid-cols-2">
            {match.game_mode === 'structured' && (
              <LobbyRuleToggle
                label="Answer Format (also changeable mid-game)"
                value={match.allow_free_text_answers ? 'free_text' : 'yes_no'}
                disabled={!isHost || updatingRule}
                options={[
                  { value: 'yes_no', label: 'Yes / No Only' },
                  { value: 'free_text', label: 'Yes / No + Free Text' },
                ]}
                onChange={(value) =>
                  void handleUpdateRule({ allow_free_text_answers: value === 'free_text' })
                }
              />
            )}

            <LobbyRuleToggle
              label="Match Series"
              value={match.series_best_of ? String(match.series_best_of) : 'open'}
              disabled={!isHost || updatingRule || sessionScore.roundsCompleted > 0}
              options={[
                { value: 'open', label: 'Open Session (Rematch)' },
                { value: '3', label: 'Best of 3' },
                { value: '5', label: 'Best of 5' },
                { value: '7', label: 'Best of 7' },
              ]}
              onChange={(value) =>
                void handleUpdateRule({
                  series_best_of: value === 'open' ? null : Number(value),
                })
              }
            />
          </div>

          {/* Collapsible Lobby Twist Rules */}
          <div className="mt-3 overflow-hidden rounded-sm border border-border-warm bg-tabletop/50">
            <button
              type="button"
              onClick={() => setTwistsOpen((v) => !v)}
              aria-expanded={twistsOpen}
              className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left transition hover:bg-tabletop"
            >
              <div className="flex flex-wrap items-center gap-2">
                <SlidersHorizontal className="h-3.5 w-3.5 text-cobalt" />
                <span className="text-xs font-bold uppercase tracking-wider text-ink">
                  Twist Rules
                </span>
                {match.hide_card_names && (
                  <span className="rounded-sm bg-cobalt-soft px-1.5 py-0.5 text-[10px] font-bold text-cobalt-dark">
                    No-Names
                  </span>
                )}
                {match.secret_count === 2 && (
                  <span className="rounded-sm bg-cobalt-soft px-1.5 py-0.5 text-[10px] font-bold text-cobalt-dark">
                    Double Secret
                  </span>
                )}
                {match.game_mode === 'structured' && match.question_limit && (
                  <span className="rounded-sm bg-cobalt-soft px-1.5 py-0.5 font-mono text-[10px] font-bold text-cobalt-dark">
                    Max {match.question_limit} Qs
                  </span>
                )}
                {match.game_mode === 'structured' && match.turn_timer_seconds && (
                  <span className="rounded-sm bg-cobalt-soft px-1.5 py-0.5 font-mono text-[10px] font-bold text-cobalt-dark">
                    {match.turn_timer_seconds}s ({match.turn_timer_action})
                  </span>
                )}
              </div>
              <ChevronDown
                className={`h-4 w-4 text-ink-muted transition-transform duration-200 ${
                  twistsOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            <div className="wg-accordion" data-open={twistsOpen ? 'true' : 'false'}>
              <div>
                <div className="grid gap-3 border-t border-border-warm p-3.5 sm:grid-cols-2">
                  <LobbyRuleToggle
                    label="Card Names"
                    value={match.hide_card_names ? 'hidden' : 'shown'}
                    disabled={!isHost || updatingRule}
                    options={[
                      { value: 'shown', label: 'Show Names' },
                      { value: 'hidden', label: 'No-Names Mode' },
                    ]}
                    onChange={(value) =>
                      void handleUpdateRule({ hide_card_names: value === 'hidden' })
                    }
                  />

                  <LobbyRuleToggle
                    label="Secret Cards"
                    value={String(match.secret_count)}
                    disabled={!isHost || updatingRule}
                    options={[
                      { value: '1', label: 'Classic (1 Secret)' },
                      { value: '2', label: 'Double Secret (2)' },
                    ]}
                    onChange={(value) => void handleUpdateRule({ secret_count: Number(value) })}
                  />

                  {match.secret_count === 2 && (
                    <div className="sm:col-span-2">
                      <LobbyRuleToggle
                        label="Double Secret Guess Mode"
                        value={match.double_secret_guess_mode}
                        disabled={!isHost || updatingRule}
                        options={[
                          { value: 'one_by_one', label: 'One by One (pass turn after 1st)' },
                          { value: 'bonus_turn', label: 'Bonus Turn (go again after 1st)' },
                          { value: 'both_at_once', label: 'Both at Once (guess 2 together)' },
                        ]}
                        onChange={(value) =>
                          void handleUpdateRule({ double_secret_guess_mode: value })
                        }
                      />
                    </div>
                  )}

                  {match.game_mode === 'structured' && (
                    <>
                      <LobbyRuleToggle
                        label="Question Limit"
                        value={match.question_limit ? String(match.question_limit) : 'none'}
                        disabled={!isHost || updatingRule}
                        options={[
                          { value: 'none', label: 'Unlimited' },
                          { value: '3', label: '3 Questions' },
                          { value: '5', label: '5 Questions' },
                          { value: '7', label: '7 Questions' },
                          { value: '10', label: '10 Questions' },
                        ]}
                        onChange={(value) =>
                          void handleUpdateRule({
                            question_limit: value === 'none' ? null : Number(value),
                          })
                        }
                      />

                      <LobbyRuleToggle
                        label="Turn Timer"
                        value={match.turn_timer_seconds ? String(match.turn_timer_seconds) : 'off'}
                        disabled={!isHost || updatingRule}
                        options={[
                          { value: 'off', label: 'Off' },
                          { value: '30', label: '30 seconds' },
                          { value: '60', label: '60 seconds' },
                          { value: '90', label: '90 seconds' },
                        ]}
                        onChange={(value) =>
                          void handleUpdateRule({
                            turn_timer_seconds: value === 'off' ? null : Number(value),
                          })
                        }
                      />

                      {match.turn_timer_seconds !== null && (
                        <div className="sm:col-span-2">
                          <LobbyRuleToggle
                            label="On Turn Timer 0s"
                            value={match.turn_timer_action}
                            disabled={!isHost || updatingRule}
                            options={[
                              { value: 'soft', label: 'Soft Visual (warn only)' },
                              { value: 'auto_pass', label: 'Auto-Pass Turn' },
                              { value: 'forfeit', label: 'Forfeit Round' },
                            ]}
                            onChange={(value) =>
                              void handleUpdateRule({ turn_timer_action: value })
                            }
                          />
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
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
                  <CardPhoto
                    src={url}
                    alt={card.label_snapshot}
                    unavailable={failedPaths.has(card.storage_path_snapshot)}
                    loading="lazy"
                    iconSizeClass="h-4 w-4"
                    className="h-full w-full object-cover"
                  />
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
    </AppShell>
  );
}

function SeatCard({
  roleLabel,
  accent,
  boardColor,
  profile,
  online,
  isYou,
  emptyMessage,
}: {
  roleLabel: string;
  accent: 'coral' | 'cobalt';
  boardColor: string | null;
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
      className={`rounded-3xl border-2 ${boardColor ? '' : borderClass} bg-card-paper p-5 shadow-[var(--shadow-card)]`}
      style={boardColor ? { borderColor: boardColor } : undefined}
    >
      <div className="flex items-center justify-between gap-2">
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${badgeClass}`}>
          {boardColor && (
            <span
              className="h-2.5 w-2.5 rounded-[2px] border"
              style={{ backgroundColor: boardColor, borderColor: getBorderShadeHex(boardColor) }}
            />
          )}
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
