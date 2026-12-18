import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useAuth } from './AuthContext';
import { playTick } from '../lib/sound';
import { supabase } from '../lib/supabase';

export interface HydratedMatchInvite {
  id: number;
  match_id: number;
  inviter_id: string;
  invitee_id: string;
  room_code: string;
  status: string;
  created_at: string;
  inviter_username: string | null;
  inviter_display_name: string | null;
  inviter_avatar_path: string | null;
}

interface RealtimeNotificationsValue {
  pendingFriendRequestsCount: number;
  pendingInvites: HydratedMatchInvite[];
  dismissedInviteIds: number[];
  friendshipsVersion: number;
  unreadMessagesCount: number;
  messagesVersion: number;
  yourTurnCount: number;
  chatDrawerOpen: boolean;
  activeChatFriendId: string | null;
  openChatDrawer: (friendId?: string) => void;
  closeChatDrawer: () => void;
  setActiveChatFriendId: (friendId: string | null) => void;
  refreshNotifications: () => Promise<void>;
  refreshUnreadMessages: () => Promise<void>;
  declineInvite: (inviteId: number) => Promise<void>;
  dismissInviteToast: (inviteId: number) => void;
}

const RealtimeNotificationsContext = createContext<RealtimeNotificationsValue | undefined>(
  undefined
);

export function RealtimeNotificationsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [pendingFriendRequestsCount, setPendingFriendRequestsCount] = useState(0);
  const [pendingInvites, setPendingInvites] = useState<HydratedMatchInvite[]>([]);
  const [dismissedInviteIds, setDismissedInviteIds] = useState<number[]>([]);
  const [friendshipsVersion, setFriendshipsVersion] = useState(0);
  const [unreadMessagesCount, setUnreadMessagesCount] = useState(0);
  const [messagesVersion, setMessagesVersion] = useState(0);
  const [yourTurnCount, setYourTurnCount] = useState(0);

  const [chatDrawerOpen, setChatDrawerOpen] = useState(false);
  const [activeChatFriendId, setActiveChatFriendId] = useState<string | null>(null);

  const chatDrawerOpenRef = useRef(chatDrawerOpen);
  const activeChatFriendIdRef = useRef(activeChatFriendId);
  useEffect(() => {
    chatDrawerOpenRef.current = chatDrawerOpen;
    activeChatFriendIdRef.current = activeChatFriendId;
  }, [chatDrawerOpen, activeChatFriendId]);

  const loadFriendRequestCount = useCallback(async (userId: string) => {
    const { count, error } = await supabase
      .from('friendships')
      .select('id', { count: 'exact', head: true })
      .eq('addressee_id', userId)
      .eq('status', 'pending');

    if (!error && typeof count === 'number') {
      setPendingFriendRequestsCount(count);
    }
  }, []);

  const loadPendingInvites = useCallback(async (userId: string) => {
    const { data, error } = await supabase
      .from('match_invites')
      .select(
        `
        id,
        match_id,
        inviter_id,
        invitee_id,
        room_code,
        status,
        created_at,
        inviter:profiles!match_invites_inviter_id_fkey (
          username,
          display_name,
          avatar_path
        )
      `
      )
      .eq('invitee_id', userId)
      .eq('status', 'pending')
      .order('created_at', { ascending: false });

    if (error) return;

    const mapped: HydratedMatchInvite[] = (data ?? []).map((row) => {
      const inviter = row.inviter as {
        username: string | null;
        display_name: string | null;
        avatar_path: string | null;
      } | null;

      return {
        id: row.id,
        match_id: row.match_id,
        inviter_id: row.inviter_id,
        invitee_id: row.invitee_id,
        room_code: row.room_code,
        status: row.status,
        created_at: row.created_at,
        inviter_username: inviter?.username ?? null,
        inviter_display_name: inviter?.display_name ?? null,
        inviter_avatar_path: inviter?.avatar_path ?? null,
      };
    });

    setPendingInvites(mapped);
  }, []);

  const loadUnreadMessagesCount = useCallback(async (userId: string) => {
    const { count, error } = await supabase
      .from('direct_messages')
      .select('id', { count: 'exact', head: true })
      .eq('recipient_id', userId)
      .is('read_at', null);

    if (!error && typeof count === 'number') {
      setUnreadMessagesCount(count);
    }
  }, []);

  const loadYourTurnCount = useCallback(async (userId: string) => {
    const { data, error } = await supabase
      .from('matches')
      .select('id, status, game_mode, current_turn_user_id, turn_phase')
      .or(`host_id.eq.${userId},guest_id.eq.${userId}`)
      .eq('status', 'playing');

    if (error || !data) return;

    const count = data.filter((m) => {
      if (m.game_mode !== 'structured') return false;
      if (m.turn_phase === 'answer') {
        return m.current_turn_user_id !== null && m.current_turn_user_id !== userId;
      }
      return m.current_turn_user_id === userId;
    }).length;

    setYourTurnCount(count);
  }, []);

  const refreshUnreadMessages = useCallback(async () => {
    if (!user) {
      setUnreadMessagesCount(0);
      return;
    }
    await loadUnreadMessagesCount(user.id);
  }, [user, loadUnreadMessagesCount]);

  const refreshNotifications = useCallback(async () => {
    if (!user) {
      setPendingFriendRequestsCount(0);
      setPendingInvites([]);
      setUnreadMessagesCount(0);
      setYourTurnCount(0);
      return;
    }
    await Promise.all([
      loadFriendRequestCount(user.id),
      loadPendingInvites(user.id),
      loadUnreadMessagesCount(user.id),
      loadYourTurnCount(user.id),
    ]);
  }, [
    user,
    loadFriendRequestCount,
    loadPendingInvites,
    loadUnreadMessagesCount,
    loadYourTurnCount,
  ]);

  useEffect(() => {
    if (!user) {
      setPendingFriendRequestsCount(0);
      setPendingInvites([]);
      setDismissedInviteIds([]);
      setUnreadMessagesCount(0);
      setYourTurnCount(0);
      setChatDrawerOpen(false);
      setActiveChatFriendId(null);
      return;
    }

    const uid = user.id;
    void refreshNotifications();

    const channel = supabase
      .channel(`user-notifications-${uid}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'friendships',
          filter: `addressee_id=eq.${uid}`,
        },
        () => {
          setFriendshipsVersion((v) => v + 1);
          void loadFriendRequestCount(uid);
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'friendships',
          filter: `requester_id=eq.${uid}`,
        },
        () => {
          setFriendshipsVersion((v) => v + 1);
          void loadFriendRequestCount(uid);
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'match_invites',
          filter: `invitee_id=eq.${uid}`,
        },
        () => {
          void loadPendingInvites(uid);
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'direct_messages',
          filter: `recipient_id=eq.${uid}`,
        },
        (payload) => {
          setMessagesVersion((v) => v + 1);
          void loadUnreadMessagesCount(uid);
          if (payload.eventType === 'INSERT') {
            const senderId = (payload.new as { sender_id?: string } | null)?.sender_id;
            const viewingThread =
              chatDrawerOpenRef.current && activeChatFriendIdRef.current === senderId;
            if (!viewingThread) {
              playTick();
            }
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'direct_messages',
          filter: `sender_id=eq.${uid}`,
        },
        () => {
          setMessagesVersion((v) => v + 1);
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'matches',
          filter: `host_id=eq.${uid}`,
        },
        () => {
          void loadYourTurnCount(uid);
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'matches',
          filter: `guest_id=eq.${uid}`,
        },
        () => {
          void loadYourTurnCount(uid);
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [
    user,
    refreshNotifications,
    loadFriendRequestCount,
    loadPendingInvites,
    loadUnreadMessagesCount,
    loadYourTurnCount,
  ]);

  const openChatDrawer = useCallback((friendId?: string) => {
    if (friendId) {
      setActiveChatFriendId(friendId);
    }
    setChatDrawerOpen(true);
  }, []);

  const closeChatDrawer = useCallback(() => {
    setChatDrawerOpen(false);
  }, []);

  const declineInvite = useCallback(async (inviteId: number) => {
    await supabase.from('match_invites').update({ status: 'declined' }).eq('id', inviteId);
    setPendingInvites((prev) => prev.filter((inv) => inv.id !== inviteId));
  }, []);

  const dismissInviteToast = useCallback((inviteId: number) => {
    setDismissedInviteIds((prev) => (prev.includes(inviteId) ? prev : [...prev, inviteId]));
  }, []);

  return (
    <RealtimeNotificationsContext.Provider
      value={{
        pendingFriendRequestsCount,
        pendingInvites,
        dismissedInviteIds,
        friendshipsVersion,
        unreadMessagesCount,
        messagesVersion,
        yourTurnCount,
        chatDrawerOpen,
        activeChatFriendId,
        openChatDrawer,
        closeChatDrawer,
        setActiveChatFriendId,
        refreshNotifications,
        refreshUnreadMessages,
        declineInvite,
        dismissInviteToast,
      }}
    >
      {children}
    </RealtimeNotificationsContext.Provider>
  );
}

export function useRealtimeNotifications(): RealtimeNotificationsValue {
  const ctx = useContext(RealtimeNotificationsContext);
  if (!ctx) {
    throw new Error('useRealtimeNotifications must be used inside RealtimeNotificationsProvider');
  }
  return ctx;
}
