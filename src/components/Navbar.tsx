import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  ChevronDown,
  Image,
  Layers,
  LogIn,
  LogOut,
  MessageCircle,
  Play,
  User as UserIcon,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { getAvatarPublicUrl, useAuth } from '../contexts/AuthContext';
import { useRealtimeNotifications } from '../contexts/RealtimeNotificationsContext';
import { useTheme } from '../contexts/ThemeContext';
import { useAnimatedPresence } from '../hooks/useAnimatedPresence';
import CustomizePopover from './CustomizePopover';

export default function Navbar() {
  const { user, profile, signOut } = useAuth();
  const {
    pendingFriendRequestsCount,
    pendingInvites,
    unreadMessagesCount,
    yourTurnCount,
    openChatDrawer,
  } = useRealtimeNotifications();
  const { soundEnabled, toggleSound } = useTheme();
  const navigate = useNavigate();

  const [accountOpen, setAccountOpen] = useState(false);
  const accountPresence = useAnimatedPresence(accountOpen, 150);
  const accountRef = useRef<HTMLDivElement>(null);

  const avatarUrl = getAvatarPublicUrl(profile?.avatar_path);
  const isSignedIn = Boolean(user && profile?.username);

  useEffect(() => {
    if (!accountOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (accountRef.current && !accountRef.current.contains(e.target as Node)) {
        setAccountOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [accountOpen]);

  const playAlertCount = pendingInvites.length + yourTurnCount;

  const navItems = [
    {
      to: '/play',
      label: 'Play',
      icon: Play,
      badge: playAlertCount,
      badgeTitle:
        playAlertCount > 0
          ? [
              yourTurnCount > 0 ? `${yourTurnCount} waiting on your turn` : '',
              pendingInvites.length > 0 ? `${pendingInvites.length} pending invite(s)` : '',
            ]
              .filter(Boolean)
              .join(' · ')
          : undefined,
    },
    { to: '/boards', label: 'Boards', icon: Layers, badge: 0, badgeTitle: undefined },
    { to: '/library', label: 'Library', icon: Image, badge: 0, badgeTitle: undefined },
    {
      to: '/friends',
      label: 'Friends',
      icon: Users,
      badge: pendingFriendRequestsCount,
      badgeTitle: undefined,
    },
    { to: '/stats', label: 'Stats', icon: BarChart3, badge: 0, badgeTitle: undefined },
  ];

  const handleSignOut = async () => {
    setAccountOpen(false);
    await signOut();
    navigate('/');
  };

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-border-warm bg-card-paper/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
          {/* Brand */}
          <Link to="/" className="flex shrink-0 items-center gap-2.5">
            <div className="grid h-8 w-8 grid-cols-2 overflow-hidden rounded-sm border border-border-warm">
              <span className="bg-cobalt" />
              <span className="bg-coral" />
            </div>
            <span className="font-display text-lg font-bold uppercase tracking-tight text-ink">
              <span className="text-cobalt">Who</span>
              <span className="text-coral">Guesser</span>
            </span>
          </Link>

          {/* Desktop Center Navigation */}
          {isSignedIn && (
            <nav className="hidden items-center gap-1 md:flex">
              {navItems.map(({ to, label, icon: Icon, badge, badgeTitle }) => (
                <NavLink
                  key={to}
                  to={to}
                  title={badgeTitle}
                  className={({ isActive }) =>
                    `relative inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-bold transition ${
                      isActive
                        ? 'bg-coral-soft text-coral-dark'
                        : 'text-ink-muted hover:bg-tabletop hover:text-ink'
                    }`
                  }
                >
                  <Icon className="h-4 w-4" />
                  <span>{label}</span>
                  {badge > 0 && (
                    <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-coral px-1 text-[10px] font-bold text-white">
                      {badge}
                    </span>
                  )}
                </NavLink>
              ))}
            </nav>
          )}

          {/* Right Controls */}
          <div className="flex shrink-0 items-center gap-2">
            {isSignedIn && (
              <button
                type="button"
                onClick={() => openChatDrawer()}
                title={
                  unreadMessagesCount > 0
                    ? `Messages (${unreadMessagesCount} unread)`
                    : 'Direct Messages'
                }
                aria-label="Direct Messages"
                className="relative rounded-xl border border-border-warm bg-tabletop p-2 text-ink-muted transition hover:bg-tabletop-deep hover:text-ink"
              >
                <MessageCircle className="h-4 w-4" />
                {unreadMessagesCount > 0 && (
                  <span className="absolute -right-1.5 -top-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-coral px-1 text-[9px] font-bold text-white">
                    {unreadMessagesCount > 99 ? '99+' : unreadMessagesCount}
                  </span>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={toggleSound}
              title={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
              className="rounded-xl border border-border-warm bg-tabletop p-2 text-ink-muted transition hover:bg-tabletop-deep hover:text-ink"
            >
              {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>

            <CustomizePopover />

            {user ? (
              <div ref={accountRef} className="relative">
                <button
                  type="button"
                  onClick={() => setAccountOpen((v) => !v)}
                  className="inline-flex items-center gap-2 rounded-xl border border-border-warm bg-tabletop px-2.5 py-1.5 text-xs font-bold text-ink transition hover:bg-tabletop-deep"
                >
                  {avatarUrl ? (
                    <img
                      src={avatarUrl}
                      alt={profile?.username ?? 'Avatar'}
                      className="h-6 w-6 rounded-full object-cover ring-1 ring-border-warm"
                    />
                  ) : (
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-cobalt text-[11px] font-bold text-white">
                      {(profile?.display_name || profile?.username || user.email || '?')[0].toUpperCase()}
                    </span>
                  )}
                  <span className="hidden max-w-[110px] truncate sm:inline">
                    {profile?.username ? `@${profile.username}` : 'Account'}
                  </span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 text-ink-muted transition-transform duration-150 ${
                      accountOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {accountPresence.mounted && (
                  <div
                    data-state={accountPresence.state}
                    className="wg-card wg-popover absolute right-0 top-11 z-50 w-48 p-1.5"
                  >
                    <Link
                      to="/stats"
                      onClick={() => setAccountOpen(false)}
                      className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-bold text-ink transition hover:bg-tabletop"
                    >
                      <BarChart3 className="h-4 w-4 text-ink-muted" />
                      Stats &amp; History
                    </Link>
                    <Link
                      to="/profile"
                      onClick={() => setAccountOpen(false)}
                      className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-bold text-ink transition hover:bg-tabletop"
                    >
                      <UserIcon className="h-4 w-4 text-ink-muted" />
                      Profile Settings
                    </Link>
                    <button
                      type="button"
                      onClick={() => void handleSignOut()}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-bold text-coral transition hover:bg-coral-soft"
                    >
                      <LogOut className="h-4 w-4" />
                      Sign Out
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <Link
                to="/auth"
                className="wg-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold sm:text-sm"
              >
                <LogIn className="h-4 w-4" />
                Sign In
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Clean Mobile Bottom Tab Bar */}
      {isSignedIn && (
        <nav
          aria-label="Mobile Navigation"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-border-warm bg-card-paper/95 px-2 py-1.5 backdrop-blur-md md:hidden"
        >
          <div className="mx-auto grid max-w-md grid-cols-5 gap-1">
            {navItems.map(({ to, label, icon: Icon, badge }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  `relative flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[11px] font-bold transition ${
                    isActive ? 'bg-coral-soft text-coral-dark' : 'text-ink-muted'
                  }`
                }
              >
                <div className="relative">
                  <Icon className="h-5 w-5" />
                  {badge > 0 && (
                    <span className="absolute -right-2 -top-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-coral px-1 text-[9px] font-bold text-white">
                      {badge}
                    </span>
                  )}
                </div>
                <span>{label}</span>
              </NavLink>
            ))}
          </div>
        </nav>
      )}
    </>
  );
}
