import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  Image,
  LayoutGrid,
  Layers,
  LogIn,
  LogOut,
  Play,
  User as UserIcon,
  Users,
} from 'lucide-react';
import { getAvatarPublicUrl, useAuth } from '../contexts/AuthContext';
import { useRealtimeNotifications } from '../contexts/RealtimeNotificationsContext';

export default function Navbar() {
  const { user, profile, signOut } = useAuth();
  const { pendingFriendRequestsCount, pendingInvites } = useRealtimeNotifications();
  const navigate = useNavigate();
  const avatarUrl = getAvatarPublicUrl(profile?.avatar_path);

  const navItems = [
    { to: '/play', label: 'Play', icon: Play, badge: pendingInvites.length },
    { to: '/boards', label: 'Boards', icon: Layers, badge: 0 },
    { to: '/library', label: 'Library', icon: Image, badge: 0 },
    { to: '/friends', label: 'Friends', icon: Users, badge: pendingFriendRequestsCount },
  ];

  const handleSignOut = async () => {
    await signOut();
    navigate('/');
  };

  return (
    <header className="sticky top-0 z-30 border-b-2 border-border-warm bg-card-paper/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        {/* Brand */}
        <Link to="/" className="flex shrink-0 items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-coral text-white shadow-[var(--shadow-button-coral)]">
            <LayoutGrid className="h-5 w-5" />
          </div>
          <div className="hidden sm:block">
            <span className="block font-display text-xl font-bold leading-none text-ink">
              GuessWhat
            </span>
            <span className="text-[11px] font-medium text-ink-muted">Live Tabletop</span>
          </div>
        </Link>

        {/* Center Nav (signed in) */}
        {user && profile?.username && (
          <nav className="flex items-center gap-1 overflow-x-auto">
            {navItems.map(({ to, label, icon: Icon, badge }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  `relative inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition sm:text-sm ${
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

        {/* Right Account Controls */}
        <div className="flex shrink-0 items-center gap-2">
          {user ? (
            <>
              <NavLink
                to="/profile"
                className={({ isActive }) =>
                  `inline-flex items-center gap-2 rounded-xl border-2 px-2.5 py-1.5 text-xs font-bold transition ${
                    isActive
                      ? 'border-cobalt bg-cobalt-soft text-cobalt-dark'
                      : 'border-border-warm bg-tabletop text-ink hover:bg-tabletop-deep'
                  }`
                }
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
                <span className="hidden max-w-[120px] truncate sm:inline">
                  {profile?.username ? `@${profile.username}` : 'Profile'}
                </span>
                <UserIcon className="h-3.5 w-3.5 sm:hidden" />
              </NavLink>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                title="Sign out"
                className="inline-flex items-center justify-center rounded-xl border-2 border-border-warm bg-card-paper p-2 text-ink-muted transition hover:border-coral/40 hover:bg-coral-soft hover:text-coral-dark"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </>
          ) : (
            <Link
              to="/auth"
              className="inline-flex items-center gap-1.5 rounded-xl bg-coral px-4 py-2 text-xs font-bold text-white shadow-[var(--shadow-button-coral)] transition hover:bg-coral-dark sm:text-sm"
            >
              <LogIn className="h-4 w-4" />
              Sign In
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
