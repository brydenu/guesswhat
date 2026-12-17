import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { useAuth } from './AuthContext';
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
  refreshNotifications: () => Promise<void>;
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

  const refreshNotifications = useCallback(async () => {
    if (!user) {
      setPendingFriendRequestsCount(0);
      setPendingInvites([]);
      return;
    }
    await Promise.all([loadFriendRequestCount(user.id), loadPendingInvites(user.id)]);
  }, [user, loadFriendRequestCount, loadPendingInvites]);

  useEffect(() => {
    if (!user) {
      setPendingFriendRequestsCount(0);
      setPendingInvites([]);
      setDismissedInviteIds([]);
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
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [user, refreshNotifications, loadFriendRequestCount, loadPendingInvites]);

  const declineInvite = useCallback(
    async (inviteId: number) => {
      await supabase.from('match_invites').update({ status: 'declined' }).eq('id', inviteId);
      setPendingInvites((prev) => prev.filter((inv) => inv.id !== inviteId));
    },
    []
  );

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
        refreshNotifications,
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
