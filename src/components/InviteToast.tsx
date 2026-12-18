import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Gamepad2, Loader2, X } from 'lucide-react';
import { getAvatarPublicUrl } from '../contexts/AuthContext';
import {
  useRealtimeNotifications,
  type HydratedMatchInvite,
} from '../contexts/RealtimeNotificationsContext';
import { useAnimatedPresence } from '../hooks/useAnimatedPresence';
import { supabase } from '../lib/supabase';

export default function InviteToast() {
  const {
    pendingInvites,
    dismissedInviteIds,
    declineInvite,
    dismissInviteToast,
    refreshNotifications,
  } = useRealtimeNotifications();
  const navigate = useNavigate();
  const [joiningId, setJoiningId] = useState<number | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);

  const visibleInvites = pendingInvites.filter((inv) => !dismissedInviteIds.includes(inv.id));
  const [cachedInvites, setCachedInvites] = useState<HydratedMatchInvite[]>([]);
  const { mounted, state } = useAnimatedPresence(visibleInvites.length > 0, 165);

  useEffect(() => {
    if (visibleInvites.length > 0) {
      setCachedInvites(visibleInvites.slice(0, 3));
    }
  }, [visibleInvites]);

  if (!mounted || cachedInvites.length === 0) return null;

  const handleJoin = async (invite: HydratedMatchInvite) => {
    setJoiningId(invite.id);
    setJoinError(null);
    try {
      const { error } = await supabase.rpc('join_match_by_code', {
        p_room_code: invite.room_code,
      });
      if (error) {
        setJoinError(error.message);
        return;
      }
      await refreshNotifications();
      navigate(`/room/${invite.room_code}`);
    } finally {
      setJoiningId(null);
    }
  };

  return (
    <div className="fixed bottom-20 right-4 z-50 flex w-full max-w-sm flex-col gap-3 px-4 sm:bottom-4 sm:px-0">
      {cachedInvites.map((invite) => {
        const avatarUrl = getAvatarPublicUrl(invite.inviter_avatar_path);
        const label =
          invite.inviter_display_name ||
          (invite.inviter_username ? `@${invite.inviter_username}` : 'A friend');

        return (
          <div
            key={invite.id}
            role="alert"
            data-state={state}
            className="wg-surface wg-toast border-coral p-4"
          >
            <div className="flex items-start gap-3">
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={label}
                  className="h-10 w-10 shrink-0 rounded-sm object-cover ring-1 ring-border-warm"
                />
              ) : (
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-sm bg-coral-soft text-coral">
                  <Gamepad2 className="h-5 w-5" />
                </div>
              )}

              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-coral">
                      Live Game Invite
                    </p>
                    <p className="truncate text-sm font-bold text-ink">
                      {label}{' '}
                      {invite.inviter_username && invite.inviter_display_name && (
                        <span className="font-medium text-ink-muted">
                          (@{invite.inviter_username})
                        </span>
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => dismissInviteToast(invite.id)}
                    title="Hide notification"
                    className="rounded-sm p-1 text-ink-muted hover:bg-tabletop hover:text-ink"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <p className="mt-1 text-xs text-ink-muted">
                  Room:{' '}
                  <span className="rounded-sm bg-tabletop-deep px-1.5 py-0.5 font-mono font-bold text-ink">
                    {invite.room_code}
                  </span>
                </p>

                {joinError && (
                  <p className="mt-1.5 text-[11px] font-semibold text-coral">{joinError}</p>
                )}

                <div className="mt-3 flex items-center gap-2">
                  <button
                    type="button"
                    disabled={joiningId === invite.id}
                    onClick={() => void handleJoin(invite)}
                    className="wg-btn-primary inline-flex flex-1 items-center justify-center gap-1.5 rounded-sm px-3 py-2 text-xs font-bold disabled:opacity-50"
                  >
                    {joiningId === invite.id && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    Join Room
                  </button>
                  <button
                    type="button"
                    disabled={joiningId === invite.id}
                    onClick={() => void declineInvite(invite.id)}
                    className="rounded-sm border border-border-warm bg-tabletop px-3 py-2 text-xs font-bold text-ink-muted transition hover:bg-tabletop-deep hover:text-ink"
                  >
                    Decline
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
