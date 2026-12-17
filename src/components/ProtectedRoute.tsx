import { Navigate, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { useAuth } from '../contexts/AuthContext';

interface ProtectedRouteProps {
  children: ReactNode;
  allowWithoutUsername?: boolean;
}

export default function ProtectedRoute({
  children,
  allowWithoutUsername = false,
}: ProtectedRouteProps) {
  const { user, profile, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="flex items-center gap-3 rounded-2xl border-2 border-border-warm bg-card-paper px-6 py-4 shadow-[var(--shadow-card)]">
          <Loader2 className="h-5 w-5 animate-spin text-coral" />
          <span className="text-sm font-semibold text-ink">Loading your tabletop...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    const redirectTarget = `${location.pathname}${location.search}`;
    return <Navigate to="/auth" state={{ from: redirectTarget }} replace />;
  }

  if (!allowWithoutUsername && !profile?.username) {
    const redirectTarget = `${location.pathname}${location.search}`;
    return <Navigate to="/onboarding" state={{ from: redirectTarget }} replace />;
  }

  return <>{children}</>;
}
