import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Gamepad2,
  Layers,
  Loader2,
  MessageCircle,
  Play,
  Search,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { getAvatarPublicUrl, useAuth } from '../contexts/AuthContext';
import {
  useRealtimeNotifications,
  type HydratedMatchInvite,
} from '../contexts/RealtimeNotificationsContext';
import { supabase } from '../lib/supabase';
import { normalizeUsername } from '../lib/validation';
import { VisibilityBadge } from './BoardsPage';

interface MiniProfile {
  id: string;
  username: string | null;
  display_name: string | null;
  avatar_path: string | null;
}

interface FriendshipItem {
  id: number;
  requester_id: string;
  addressee_id: string;
  status: string;
  created_at: string;
  other: MiniProfile;
  direction: 'incoming' | 'outgoing';
}

interface FriendBoard {
  id: number;
  title: string;
  visibility: string;
  card_count: number;
}

type FriendsTab = 'friends' | 'requests' | 'add';

export default function FriendsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const {
    friendshipsVersion,
    pendingInvites,
    declineInvite,
    refreshNotifications,
    openChatDrawer,
  } = useRealtimeNotifications();

  const [tab, setTab] = useState<FriendsTab>('friends');
  const [friendships, setFriendships] = useState<FriendshipItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | number | null>(null);

  // Username search
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<MiniProfile[]>([]);

  // Expanded friend shared boards
  const [expandedFriendId, setExpandedFriendId] = useState<string | null>(null);
  const [friendBoardsMap, setFriendBoardsMap] = useState<Record<string, FriendBoard[]>>({});
  const [loadingBoardsFor, setLoadingBoardsFor] = useState<string | null>(null);

  const loadFriendships = useCallback(async () => {
    if (!user) return;
    setError(null);

    const { data, error: fetchError } = await supabase
      .from('friendships')
      .select(
        `
        id,
        requester_id,
        addressee_id,
        status,
        created_at,
        requester:profiles!friendships_requester_id_fkey ( id, username, display_name, avatar_path ),
        addressee:profiles!friendships_addressee_id_fkey ( id, username, display_name, avatar_path )
      `
      )
      .order('updated_at', { ascending: false });

    if (fetchError) {
      setError(fetchError.message);
      setLoading(false);
      return;
    }

    const mapped: FriendshipItem[] = (data ?? [])
      .map((row) => {
        const isOutgoing = row.requester_id === user.id;
        const other = (isOutgoing ? row.addressee : row.requester) as MiniProfile | null;
        if (!other) return null;
        return {
          id: row.id,
          requester_id: row.requester_id,
          addressee_id: row.addressee_id,
          status: row.status,
          created_at: row.created_at,
          other,
          direction: isOutgoing ? ('outgoing' as const) : ('incoming' as const),
        };
      })
      .filter((item): item is FriendshipItem => item !== null);

    setFriendships(mapped);
    setLoading(false);
  }, [user]);

  useEffect(() => {
    void loadFriendships();
  }, [loadFriendships, friendshipsVersion]);

  useEffect(() => {
    if (!user) return;
    const clean = normalizeUsername(searchQuery);
    if (clean.length < 2) {
      setSearchResults([]);
      setSearching(false);
      return;
    }

    setSearching(true);
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const { data, error: searchErr } = await supabase
        .from('profiles')
        .select('id, username, display_name, avatar_path')
        .neq('id', user.id)
        .not('username', 'is', null)
        .ilike('username', `%${clean}%`)
        .order('username', { ascending: true })
        .limit(8);

      if (cancelled) return;
      if (!searchErr) {
        setSearchResults(data ?? []);
      }
      setSearching(false);
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery, user]);

  const relationshipByUserId = useMemo(() => {
    const map = new Map<string, FriendshipItem>();
    for (const f of friendships) map.set(f.other.id, f);
    return map;
  }, [friendships]);

  const acceptedFriends = useMemo(
    () => friendships.filter((f) => f.status === 'accepted'),
    [friendships]
  );
  const incomingRequests = useMemo(
    () => friendships.filter((f) => f.status === 'pending' && f.direction === 'incoming'),
    [friendships]
  );
  const outgoingRequests = useMemo(
    () => friendships.filter((f) => f.status === 'pending' && f.direction === 'outgoing'),
    [friendships]
  );

  const handleSendRequest = async (targetUserId: string) => {
    if (!user) return;
    setBusyId(targetUserId);
    setError(null);
    const { error: insertErr } = await supabase.from('friendships').insert({
      requester_id: user.id,
      addressee_id: targetUserId,
      status: 'pending',
    });

    if (insertErr) {
      setError(
        insertErr.code === '23505'
          ? 'A friend request already exists between you and this player.'
          : insertErr.message
      );
    } else {
      await loadFriendships();
    }
    setBusyId(null);
  };

  const handleAcceptRequest = async (friendshipId: number) => {
    setBusyId(friendshipId);
    setError(null);
    const { error: updateErr } = await supabase
      .from('friendships')
      .update({ status: 'accepted' })
      .eq('id', friendshipId);

    if (updateErr) {
      setError(updateErr.message);
    } else {
      await Promise.all([loadFriendships(), refreshNotifications()]);
    }
    setBusyId(null);
  };

  const handleRemoveFriendship = async (friendshipId: number, confirmMsg?: string) => {
    if (confirmMsg && !window.confirm(confirmMsg)) return;
    setBusyId(friendshipId);
    setError(null);
    const { error: deleteErr } = await supabase.from('friendships').delete().eq('id', friendshipId);

    if (deleteErr) {
      setError(deleteErr.message);
    } else {
      await Promise.all([loadFriendships(), refreshNotifications()]);
    }
    setBusyId(null);
  };

  const handleToggleFriendBoards = async (friendId: string) => {
    if (expandedFriendId === friendId) {
      setExpandedFriendId(null);
      return;
    }

    setExpandedFriendId(friendId);
    setLoadingBoardsFor(friendId);

    const { data, error: boardsErr } = await supabase
      .from('boards')
      .select('id, title, visibility, board_images ( image_id )')
      .eq('owner_id', friendId)
      .in('visibility', ['friends', 'public'])
      .order('updated_at', { ascending: false });

    if (!boardsErr && data) {
      const boards: FriendBoard[] = data.map((row) => ({
        id: row.id,
        title: row.title,
        visibility: row.visibility,
        card_count: ((row.board_images ?? []) as unknown[]).length,
      }));
      setFriendBoardsMap((prev) => ({ ...prev, [friendId]: boards }));
    }
    setLoadingBoardsFor(null);
  };

  const handleJoinInvite = async (invite: HydratedMatchInvite) => {
    setBusyId(`invite-${invite.id}`);
    setError(null);
    const { error: joinErr } = await supabase.rpc('join_match_by_code', {
      p_room_code: invite.room_code,
    });
    if (joinErr) {
      setError(joinErr.message);
      setBusyId(null);
      return;
    }
    await refreshNotifications();
    navigate(`/room/${invite.room_code}`);
  };

  const totalRequests = incomingRequests.length + outgoingRequests.length;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold text-ink">Friends</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Add friends by @username, browse their shared boards, and send live invites.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setTab('add')}
          className="wg-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold"
        >
          <UserPlus className="h-4 w-4" />
          Add Friend
        </button>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-coral/35 bg-coral-soft px-4 py-3 text-xs font-semibold text-coral-dark">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Pending Live Game Invites (only shown when active) */}
      {pendingInvites.length > 0 && (
        <section className="wg-surface border-coral/50 p-4 space-y-2.5">
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-coral">
            <Gamepad2 className="h-4 w-4" />
            Live Game Invites ({pendingInvites.length})
          </p>
          {pendingInvites.map((invite) => (
            <div
              key={invite.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-warm bg-tabletop p-3"
            >
              <div className="flex items-center gap-2.5">
                <PlayerAvatar
                  avatarPath={invite.inviter_avatar_path}
                  name={invite.inviter_display_name || invite.inviter_username || '?'}
                />
                <div>
                  <p className="text-sm font-bold text-ink">
                    {invite.inviter_display_name || `@${invite.inviter_username}`}
                  </p>
                  <p className="text-xs text-ink-muted">
                    Room <span className="font-mono font-bold text-ink">{invite.room_code}</span>
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={busyId === `invite-${invite.id}`}
                  onClick={() => void handleJoinInvite(invite)}
                  className="wg-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold disabled:opacity-50"
                >
                  {busyId === `invite-${invite.id}` && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Join
                </button>
                <button
                  type="button"
                  onClick={() => void declineInvite(invite.id)}
                  className="rounded-xl border border-border-warm bg-card-paper px-3 py-2 text-xs font-bold text-ink-muted hover:text-ink"
                >
                  Decline
                </button>
              </div>
            </div>
          ))}
        </section>
      )}

      {/* Clean 3-Tab Switcher */}
      <div className="wg-card grid grid-cols-3 gap-1.5 p-1.5">
        <TabPill
          active={tab === 'friends'}
          onClick={() => setTab('friends')}
          label={`Friends (${acceptedFriends.length})`}
        />
        <TabPill
          active={tab === 'requests'}
          onClick={() => setTab('requests')}
          label={`Requests (${totalRequests})`}
          badge={incomingRequests.length}
        />
        <TabPill active={tab === 'add'} onClick={() => setTab('add')} label="Add Friend" />
      </div>

      {/* TAB 1: ACCEPTED FRIENDS */}
      {tab === 'friends' && (
        <section key="tab-friends" className="wg-surface wg-turn-sweep p-5">
          {loading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="h-6 w-6 animate-spin text-coral" />
            </div>
          ) : acceptedFriends.length === 0 ? (
            <div className="py-10 text-center">
              <Users className="mx-auto h-10 w-10 text-ink-muted opacity-40" />
              <p className="mt-3 text-base font-bold text-ink">No friends yet</p>
              <p className="mt-1 text-xs text-ink-muted">
                Find friends by @username to share boards and invite them to matches.
              </p>
              <button
                type="button"
                onClick={() => setTab('add')}
                className="wg-btn-secondary mt-4 inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold"
              >
                <UserPlus className="h-4 w-4" />
                Find Friends
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {acceptedFriends.map((friend) => {
                const isExpanded = expandedFriendId === friend.other.id;
                const boards = friendBoardsMap[friend.other.id] ?? [];

                return (
                  <div
                    key={friend.id}
                    className="overflow-hidden rounded-2xl border border-border-warm bg-tabletop"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3 p-3.5">
                      <div className="flex items-center gap-3">
                        <PlayerAvatar
                          avatarPath={friend.other.avatar_path}
                          name={friend.other.display_name || friend.other.username || '?'}
                        />
                        <div>
                          <p className="text-sm font-bold text-ink">
                            {friend.other.display_name || `@${friend.other.username}`}
                          </p>
                          <p className="text-xs font-semibold text-ink-muted">
                            @{friend.other.username}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openChatDrawer(friend.other.id)}
                          className="inline-flex items-center gap-1 rounded-xl border border-border-warm bg-card-paper px-3 py-1.5 text-xs font-bold text-ink hover:bg-tabletop-deep"
                        >
                          <MessageCircle className="h-3.5 w-3.5 text-cobalt" />
                          Message
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleToggleFriendBoards(friend.other.id)}
                          className="inline-flex items-center gap-1 rounded-xl border border-border-warm bg-card-paper px-3 py-1.5 text-xs font-bold text-ink hover:bg-tabletop-deep"
                        >
                          <Layers className="h-3.5 w-3.5 text-cobalt" />
                          Boards
                          {isExpanded ? (
                            <ChevronUp className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" />
                          )}
                        </button>

                        <Link
                          to={`/play/new?invite=${friend.other.id}`}
                          className="wg-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold"
                        >
                          <Play className="h-3.5 w-3.5" />
                          Challenge
                        </Link>

                        <button
                          type="button"
                          disabled={busyId === friend.id}
                          onClick={() =>
                            void handleRemoveFriendship(
                              friend.id,
                              `Remove @${friend.other.username} from your friends?`
                            )
                          }
                          title="Remove friend"
                          className="rounded-xl border border-border-warm bg-card-paper p-1.5 text-ink-muted hover:border-coral hover:bg-coral-soft hover:text-coral disabled:opacity-50"
                        >
                          <UserMinus className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    <div className="wg-accordion" data-open={isExpanded ? 'true' : 'false'}>
                      <div>
                        <div className="border-t border-border-warm bg-card-paper px-4 py-3">
                          {loadingBoardsFor === friend.other.id ? (
                            <div className="flex items-center gap-2 py-2 text-xs text-ink-muted">
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              Loading shared boards...
                            </div>
                          ) : boards.length === 0 ? (
                            <p className="py-1 text-xs text-ink-muted">
                              No shared Friends or Public boards yet.
                            </p>
                          ) : (
                            <div className="grid gap-2 sm:grid-cols-2">
                              {boards.map((board) => (
                                <Link
                                  key={board.id}
                                  to={`/boards/${board.id}`}
                                  className="flex items-center justify-between gap-2 rounded-xl border border-border-warm bg-tabletop px-3 py-2 text-xs transition hover:border-cobalt"
                                >
                                  <div className="min-w-0">
                                    <p className="truncate font-bold text-ink">{board.title}</p>
                                    <p className="text-[11px] text-ink-muted">
                                      {board.card_count} {board.card_count === 1 ? 'card' : 'cards'}
                                    </p>
                                  </div>
                                  <VisibilityBadge visibility={board.visibility} />
                                </Link>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 2: INCOMING & SENT REQUESTS */}
      {tab === 'requests' && (
        <div key="tab-requests" className="wg-turn-sweep space-y-4">
          <section className="wg-surface p-5">
            <h2 className="text-sm font-bold uppercase tracking-wider text-ink-muted">
              Incoming ({incomingRequests.length})
            </h2>
            {incomingRequests.length === 0 ? (
              <p className="mt-3 text-xs text-ink-muted">No incoming friend requests.</p>
            ) : (
              <div className="mt-3 space-y-2.5">
                {incomingRequests.map((req) => (
                  <div
                    key={req.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-border-warm bg-tabletop p-3"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <PlayerAvatar
                        avatarPath={req.other.avatar_path}
                        name={req.other.display_name || req.other.username || '?'}
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-ink">
                          {req.other.display_name || `@${req.other.username}`}
                        </p>
                        <p className="truncate text-xs text-ink-muted">@{req.other.username}</p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busyId === req.id}
                        onClick={() => void handleAcceptRequest(req.id)}
                        className="inline-flex items-center gap-1 rounded-xl bg-sage px-3 py-1.5 text-xs font-bold text-white hover:opacity-90 disabled:opacity-50"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Accept
                      </button>
                      <button
                        type="button"
                        disabled={busyId === req.id}
                        onClick={() => void handleRemoveFriendship(req.id)}
                        title="Decline"
                        className="rounded-xl border border-border-warm bg-card-paper p-1.5 text-ink-muted hover:border-coral hover:text-coral"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="wg-surface p-5">
            <h2 className="text-sm font-bold uppercase tracking-wider text-ink-muted">
              Sent ({outgoingRequests.length})
            </h2>
            {outgoingRequests.length === 0 ? (
              <p className="mt-3 text-xs text-ink-muted">No outgoing friend requests.</p>
            ) : (
              <div className="mt-3 space-y-2.5">
                {outgoingRequests.map((req) => (
                  <div
                    key={req.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-border-warm bg-tabletop p-3"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <PlayerAvatar
                        avatarPath={req.other.avatar_path}
                        name={req.other.display_name || req.other.username || '?'}
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-ink">
                          {req.other.display_name || `@${req.other.username}`}
                        </p>
                        <p className="truncate text-xs text-ink-muted">@{req.other.username}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busyId === req.id}
                      onClick={() => void handleRemoveFriendship(req.id)}
                      className="rounded-xl border border-border-warm bg-card-paper px-3 py-1.5 text-xs font-bold text-ink-muted hover:border-coral hover:text-coral"
                    >
                      Cancel
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 3: ADD FRIEND BY @USERNAME */}
      {tab === 'add' && (
        <section key="tab-add" className="wg-surface wg-turn-sweep space-y-4 p-5">
          <div>
            <h2 className="text-base font-bold text-ink">Search by @username</h2>
            <p className="text-xs text-ink-muted">Type at least 2 characters to find players.</p>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
            <input
              type="text"
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="e.g. player_one"
              className="w-full rounded-xl border-2 border-border-warm bg-tabletop py-2.5 pl-10 pr-10 text-sm font-medium text-ink outline-none focus:border-cobalt focus:bg-card-paper"
            />
            {searching && (
              <Loader2 className="absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-ink-muted" />
            )}
          </div>

          {normalizeUsername(searchQuery).length >= 2 && !searching && (
            <div className="space-y-2">
              {searchResults.length === 0 ? (
                <p className="rounded-xl bg-tabletop px-4 py-3 text-xs font-medium text-ink-muted">
                  No players found matching &ldquo;@{normalizeUsername(searchQuery)}&rdquo;.
                </p>
              ) : (
                searchResults.map((person) => {
                  const rel = relationshipByUserId.get(person.id);
                  return (
                    <div
                      key={person.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-warm bg-tabletop px-3.5 py-3"
                    >
                      <div className="flex items-center gap-3">
                        <PlayerAvatar
                          avatarPath={person.avatar_path}
                          name={person.display_name || person.username || '?'}
                        />
                        <div>
                          <p className="text-sm font-bold text-ink">
                            {person.display_name || `@${person.username}`}
                          </p>
                          <p className="text-xs font-semibold text-ink-muted">@{person.username}</p>
                        </div>
                      </div>

                      {!rel ? (
                        <button
                          type="button"
                          disabled={busyId === person.id}
                          onClick={() => void handleSendRequest(person.id)}
                          className="wg-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold disabled:opacity-50"
                        >
                          {busyId === person.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <UserPlus className="h-3.5 w-3.5" />
                          )}
                          Add Friend
                        </button>
                      ) : rel.status === 'accepted' ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-sage-soft px-3 py-1 text-xs font-bold text-sage">
                          <UserCheck className="h-3.5 w-3.5" />
                          Friends
                        </span>
                      ) : rel.direction === 'outgoing' ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-tabletop-deep px-3 py-1 text-xs font-bold text-ink-muted">
                          <Clock className="h-3.5 w-3.5" />
                          Sent
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={busyId === rel.id}
                          onClick={() => void handleAcceptRequest(rel.id)}
                          className="inline-flex items-center gap-1 rounded-xl bg-sage px-3.5 py-2 text-xs font-bold text-white"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Accept
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function TabPill({
  active,
  onClick,
  label,
  badge = 0,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  badge?: number;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition sm:text-sm ${
        active ? 'bg-cobalt text-white shadow-xs' : 'text-ink-muted hover:bg-tabletop hover:text-ink'
      }`}
    >
      <span className="truncate">{label}</span>
      {badge > 0 && (
        <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-coral px-1 text-[10px] font-bold text-white">
          {badge}
        </span>
      )}
    </button>
  );
}

function PlayerAvatar({ avatarPath, name }: { avatarPath: string | null; name: string }) {
  const url = getAvatarPublicUrl(avatarPath);
  if (url) {
    return (
      <img
        src={url}
        alt={name}
        className="h-10 w-10 shrink-0 rounded-xl border border-border-warm object-cover"
      />
    );
  }
  return (
    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-cobalt-soft font-display text-sm font-bold text-cobalt-dark">
      {name.replace(/^@/, '')[0]?.toUpperCase() || '?'}
    </div>
  );
}
