import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Loader2,
  MessageCircle,
  Play,
  Search,
  Send,
  Users,
  X,
} from 'lucide-react';
import { getAvatarPublicUrl, useAuth } from '../contexts/AuthContext';
import { useRealtimeNotifications } from '../contexts/RealtimeNotificationsContext';
import { useAnimatedPresence } from '../hooks/useAnimatedPresence';
import { supabase } from '../lib/supabase';
import type { Database } from '../types/database';

type DirectMessageRow = Database['public']['Tables']['direct_messages']['Row'];

interface FriendProfile {
  id: string;
  username: string | null;
  display_name: string | null;
  avatar_path: string | null;
}

interface ThreadSummary {
  lastMessage: DirectMessageRow | null;
  unreadCount: number;
}

function formatMessageTime(iso: string): string {
  const date = new Date(iso);
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  if (sameDay) {
    return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export default function DirectMessagesDrawer() {
  const { user, profile } = useAuth();
  const navigate = useNavigate();
  const {
    chatDrawerOpen,
    activeChatFriendId,
    closeChatDrawer,
    setActiveChatFriendId,
    friendshipsVersion,
    messagesVersion,
    refreshUnreadMessages,
  } = useRealtimeNotifications();

  const presence = useAnimatedPresence(chatDrawerOpen, 180);

  const [friends, setFriends] = useState<FriendProfile[]>([]);
  const [loadingFriends, setLoadingFriends] = useState(false);
  const [summaries, setSummaries] = useState<Record<string, ThreadSummary>>({});
  const [friendFilter, setFriendFilter] = useState('');

  const [messages, setMessages] = useState<DirectMessageRow[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  const threadEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const isSignedIn = Boolean(user && profile?.username);

  // Close on Escape
  useEffect(() => {
    if (!chatDrawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeChatDrawer();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [chatDrawerOpen, closeChatDrawer]);

  const loadFriendsAndSummaries = useCallback(async () => {
    if (!user) return;
    setLoadingFriends(true);

    const [friendRes, recentMsgRes] = await Promise.all([
      supabase
        .from('friendships')
        .select(
          `
          requester_id,
          addressee_id,
          requester:profiles!friendships_requester_id_fkey ( id, username, display_name, avatar_path ),
          addressee:profiles!friendships_addressee_id_fkey ( id, username, display_name, avatar_path )
        `
        )
        .eq('status', 'accepted'),
      supabase
        .from('direct_messages')
        .select('id, sender_id, recipient_id, body, read_at, created_at')
        .or(`sender_id.eq.${user.id},recipient_id.eq.${user.id}`)
        .order('created_at', { ascending: false })
        .limit(400),
    ]);

    if (!friendRes.error && friendRes.data) {
      const list: FriendProfile[] = [];
      for (const row of friendRes.data) {
        const other = (
          row.requester_id === user.id ? row.addressee : row.requester
        ) as FriendProfile | null;
        if (other) list.push(other);
      }
      setFriends(list);
    }

    if (!recentMsgRes.error && recentMsgRes.data) {
      const nextSummaries: Record<string, ThreadSummary> = {};
      for (const msg of recentMsgRes.data) {
        const peerId = msg.sender_id === user.id ? msg.recipient_id : msg.sender_id;
        if (!nextSummaries[peerId]) {
          nextSummaries[peerId] = { lastMessage: msg, unreadCount: 0 };
        }
        if (msg.recipient_id === user.id && !msg.read_at) {
          nextSummaries[peerId].unreadCount += 1;
        }
      }
      setSummaries(nextSummaries);
    }

    setLoadingFriends(false);
  }, [user]);

  useEffect(() => {
    if (!chatDrawerOpen || !isSignedIn) return;
    void loadFriendsAndSummaries();
  }, [chatDrawerOpen, isSignedIn, friendshipsVersion, messagesVersion, loadFriendsAndSummaries]);

  const markThreadAsRead = useCallback(
    async (friendId: string) => {
      if (!user) return;
      const nowIso = new Date().toISOString();
      const { error } = await supabase
        .from('direct_messages')
        .update({ read_at: nowIso })
        .eq('sender_id', friendId)
        .eq('recipient_id', user.id)
        .is('read_at', null);

      if (!error) {
        setSummaries((prev) => {
          const existing = prev[friendId];
          if (!existing || existing.unreadCount === 0) return prev;
          return {
            ...prev,
            [friendId]: { ...existing, unreadCount: 0 },
          };
        });
        void refreshUnreadMessages();
      }
    },
    [user, refreshUnreadMessages]
  );

  const loadThreadMessages = useCallback(
    async (friendId: string, showSpinner = false) => {
      if (!user) return;
      if (showSpinner) setLoadingMessages(true);
      setSendError(null);

      const { data, error } = await supabase
        .from('direct_messages')
        .select('id, sender_id, recipient_id, body, read_at, created_at')
        .or(
          `and(sender_id.eq.${user.id},recipient_id.eq.${friendId}),and(sender_id.eq.${friendId},recipient_id.eq.${user.id})`
        )
        .order('created_at', { ascending: true })
        .limit(150);

      if (!error && data) {
        setMessages(data);
        const hasUnread = data.some((m) => m.recipient_id === user.id && !m.read_at);
        if (hasUnread) {
          void markThreadAsRead(friendId);
        }
      }
      if (showSpinner) setLoadingMessages(false);
    },
    [user, markThreadAsRead]
  );

  useEffect(() => {
    if (!chatDrawerOpen || !activeChatFriendId || !isSignedIn) return;
    void loadThreadMessages(activeChatFriendId, true);
  }, [chatDrawerOpen, activeChatFriendId, isSignedIn, loadThreadMessages]);

  // Keep active thread fresh on realtime DM changes
  useEffect(() => {
    if (!chatDrawerOpen || !activeChatFriendId || !isSignedIn || messagesVersion === 0) return;
    void loadThreadMessages(activeChatFriendId, false);
  }, [messagesVersion, chatDrawerOpen, activeChatFriendId, isSignedIn, loadThreadMessages]);

  useEffect(() => {
    if (!chatDrawerOpen || !activeChatFriendId) return;
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, chatDrawerOpen, activeChatFriendId]);

  useEffect(() => {
    if (chatDrawerOpen && activeChatFriendId) {
      window.setTimeout(() => inputRef.current?.focus(), 140);
    }
  }, [chatDrawerOpen, activeChatFriendId]);

  const sortedFriends = useMemo(() => {
    const q = friendFilter.trim().toLowerCase();
    return [...friends]
      .filter((f) => {
        if (!q) return true;
        const dn = (f.display_name || '').toLowerCase();
        const un = (f.username || '').toLowerCase();
        return dn.includes(q) || un.includes(q);
      })
      .sort((a, b) => {
        const aTime = summaries[a.id]?.lastMessage?.created_at ?? '';
        const bTime = summaries[b.id]?.lastMessage?.created_at ?? '';
        if (aTime !== bTime) return bTime.localeCompare(aTime);
        const aName = (a.display_name || a.username || '').toLowerCase();
        const bName = (b.display_name || b.username || '').toLowerCase();
        return aName.localeCompare(bName);
      });
  }, [friends, friendFilter, summaries]);

  const activeFriend = useMemo(
    () => friends.find((f) => f.id === activeChatFriendId) ?? null,
    [friends, activeChatFriendId]
  );

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !activeChatFriendId) return;
    const clean = draft.trim();
    if (!clean || sending) return;

    const body = clean.slice(0, 500);
    setDraft('');
    setSending(true);
    setSendError(null);

    const optimisticId = -Date.now();
    const optimisticRow: DirectMessageRow = {
      id: optimisticId,
      sender_id: user.id,
      recipient_id: activeChatFriendId,
      body,
      read_at: null,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticRow]);

    const { data, error } = await supabase
      .from('direct_messages')
      .insert({
        sender_id: user.id,
        recipient_id: activeChatFriendId,
        body,
      })
      .select('id, sender_id, recipient_id, body, read_at, created_at')
      .single();

    if (error) {
      setMessages((prev) => prev.filter((m) => m.id !== optimisticId));
      setDraft(body);
      setSendError(
        error.code === '42501'
          ? 'You can only send direct messages to accepted friends.'
          : error.message
      );
    } else if (data) {
      setMessages((prev) => {
        const withoutOpt = prev.filter((m) => m.id !== optimisticId && m.id !== data.id);
        return [...withoutOpt, data];
      });
      setSummaries((prev) => ({
        ...prev,
        [activeChatFriendId]: {
          lastMessage: data,
          unreadCount: prev[activeChatFriendId]?.unreadCount ?? 0,
        },
      }));
    }

    setSending(false);
  };

  if (!presence.mounted || !isSignedIn) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      {/* Backdrop */}
      <div
        data-state={presence.state}
        onClick={closeChatDrawer}
        className="wg-backdrop fixed inset-0 bg-black/60 backdrop-blur-[2px]"
      />

      {/* Slide-Over Panel */}
      <aside
        role="dialog"
        aria-label="Direct Messages"
        data-state={presence.state}
        className="wg-drawer relative z-10 flex h-full w-full max-w-2xl flex-col border-l border-border-warm bg-card-paper shadow-2xl"
      >
        {/* Drawer Header */}
        <div className="flex items-center justify-between gap-3 border-b border-border-warm bg-tabletop px-4 py-3">
          <div className="flex items-center gap-2">
            {activeFriend && (
              <button
                type="button"
                onClick={() => setActiveChatFriendId(null)}
                className="rounded-lg border border-border-warm bg-card-paper p-1.5 text-ink-muted hover:text-ink sm:hidden"
                aria-label="Back to friends"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}
            <MessageCircle className="h-4 w-4 text-cobalt" />
            <h2 className="font-display text-sm font-bold uppercase tracking-wider text-ink">
              Messages
            </h2>
          </div>

          <button
            type="button"
            onClick={closeChatDrawer}
            className="rounded-lg border border-border-warm bg-card-paper p-1.5 text-ink-muted transition hover:text-ink"
            aria-label="Close messages"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Two-Pane Body */}
        <div className="flex min-h-0 flex-1 overflow-hidden">
          {/* Left Pane: Friends List */}
          <div
            className={`flex w-full shrink-0 flex-col border-r border-border-warm bg-tabletop/40 sm:w-60 ${
              activeFriend ? 'hidden sm:flex' : 'flex'
            }`}
          >
            {friends.length > 4 && (
              <div className="border-b border-border-warm p-2.5">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
                  <input
                    type="text"
                    value={friendFilter}
                    onChange={(e) => setFriendFilter(e.target.value)}
                    placeholder="Filter friends..."
                    className="w-full rounded-lg border border-border-warm bg-card-paper py-1.5 pl-8 pr-2.5 text-xs text-ink outline-none focus:border-cobalt"
                  />
                </div>
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-2">
              {loadingFriends && friends.length === 0 ? (
                <div className="flex justify-center py-8">
                  <Loader2 className="h-5 w-5 animate-spin text-cobalt" />
                </div>
              ) : friends.length === 0 ? (
                <div className="px-3 py-8 text-center">
                  <Users className="mx-auto h-7 w-7 text-ink-muted opacity-40" />
                  <p className="mt-2 text-xs font-bold text-ink">No friends yet</p>
                  <p className="mt-1 text-[11px] text-ink-muted">
                    Add friends on the Friends page to message them anytime.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      closeChatDrawer();
                      navigate('/friends');
                    }}
                    className="wg-btn-secondary mt-3 rounded-lg px-3 py-1.5 text-xs font-bold"
                  >
                    Go to Friends
                  </button>
                </div>
              ) : sortedFriends.length === 0 ? (
                <p className="px-3 py-4 text-center text-xs text-ink-muted">No matches.</p>
              ) : (
                <div className="space-y-1">
                  {sortedFriends.map((friend) => {
                    const summary = summaries[friend.id];
                    const isActive = activeChatFriendId === friend.id;
                    const displayName = friend.display_name || `@${friend.username}`;
                    const avatarUrl = getAvatarPublicUrl(friend.avatar_path);

                    return (
                      <button
                        key={friend.id}
                        type="button"
                        onClick={() => setActiveChatFriendId(friend.id)}
                        className={`flex w-full items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left transition ${
                          isActive
                            ? 'border-cobalt bg-cobalt-soft/80 text-ink'
                            : 'border-transparent hover:border-border-warm hover:bg-card-paper'
                        }`}
                      >
                        {avatarUrl ? (
                          <img
                            src={avatarUrl}
                            alt={displayName}
                            className="h-8 w-8 shrink-0 rounded-lg border border-border-warm object-cover"
                          />
                        ) : (
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-cobalt text-xs font-bold text-white">
                            {displayName.replace(/^@/, '')[0]?.toUpperCase() || '?'}
                          </span>
                        )}

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1">
                            <p className="truncate text-xs font-bold text-ink">{displayName}</p>
                            {summary && summary.unreadCount > 0 && (
                              <span className="inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-coral px-1 text-[10px] font-bold text-white">
                                {summary.unreadCount}
                              </span>
                            )}
                          </div>
                          <p className="truncate text-[11px] text-ink-muted">
                            {summary?.lastMessage
                              ? `${summary.lastMessage.sender_id === user?.id ? 'You: ' : ''}${summary.lastMessage.body}`
                              : `@${friend.username}`}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right Pane: Active 1-on-1 Thread */}
          <div
            className={`flex min-w-0 flex-1 flex-col bg-card-paper ${
              activeFriend ? 'flex' : 'hidden sm:flex'
            }`}
          >
            {activeFriend ? (
              <>
                {/* Thread Header */}
                <div className="flex items-center justify-between gap-2 border-b border-border-warm px-4 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-ink">
                      {activeFriend.display_name || `@${activeFriend.username}`}
                    </p>
                    {activeFriend.username && (
                      <p className="truncate text-[11px] text-ink-muted">
                        @{activeFriend.username}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      closeChatDrawer();
                      navigate(`/play/new?invite=${activeFriend.id}`);
                    }}
                    className="wg-btn-primary inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-bold"
                  >
                    <Play className="h-3 w-3" />
                    Challenge
                  </button>
                </div>

                {/* Messages List */}
                <div className="flex-1 space-y-2 overflow-y-auto px-4 py-3">
                  {loadingMessages ? (
                    <div className="flex justify-center py-10">
                      <Loader2 className="h-5 w-5 animate-spin text-cobalt" />
                    </div>
                  ) : messages.length === 0 ? (
                    <div className="py-12 text-center">
                      <p className="text-xs font-bold text-ink">Start a conversation</p>
                      <p className="mt-1 text-[11px] text-ink-muted">
                        Say hi or coordinate your next custom deck match.
                      </p>
                    </div>
                  ) : (
                    messages.map((msg) => {
                      const isMine = msg.sender_id === user?.id;
                      return (
                        <div
                          key={msg.id}
                          className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                        >
                          <div
                            className={`max-w-[82%] rounded-lg border px-3 py-2 text-xs leading-relaxed break-words ${
                              isMine
                                ? 'border-cobalt bg-cobalt text-white'
                                : 'border-border-warm bg-tabletop text-ink'
                            }`}
                          >
                            {msg.body}
                          </div>
                          <span className="mt-0.5 px-1 text-[10px] text-ink-muted">
                            {formatMessageTime(msg.created_at)}
                          </span>
                        </div>
                      );
                    })
                  )}
                  <div ref={threadEndRef} />
                </div>

                {/* Error Strip */}
                {sendError && (
                  <div className="border-t border-coral/30 bg-coral-soft px-3 py-1.5 text-[11px] font-semibold text-coral-dark">
                    {sendError}
                  </div>
                )}

                {/* Message Composer */}
                <form
                  onSubmit={(e) => void handleSend(e)}
                  className="flex items-center gap-2 border-t border-border-warm bg-tabletop p-3"
                >
                  <input
                    ref={inputRef}
                    type="text"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    maxLength={500}
                    placeholder={`Message ${activeFriend.display_name || `@${activeFriend.username}`}...`}
                    className="min-w-0 flex-1 rounded-lg border border-border-warm bg-card-paper px-3 py-2 text-xs text-ink outline-none focus:border-cobalt"
                  />
                  <button
                    type="submit"
                    disabled={!draft.trim() || sending}
                    className="wg-btn-secondary inline-flex shrink-0 items-center gap-1 rounded-lg px-3 py-2 text-xs font-bold disabled:opacity-45"
                  >
                    <Send className="h-3.5 w-3.5" />
                    Send
                  </button>
                </form>
              </>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
                <MessageCircle className="h-8 w-8 text-ink-muted opacity-35" />
                <p className="mt-2 text-sm font-bold text-ink">Select a friend</p>
                <p className="mt-1 max-w-xs text-xs text-ink-muted">
                  Pick any friend on the left to chat directly or send them a match challenge.
                </p>
              </div>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
