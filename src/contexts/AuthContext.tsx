import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import type { Tables } from '../types/database';

export type Profile = Tables<'profiles'>;

interface SignUpParams {
  email: string;
  password: string;
  username: string;
  displayName?: string;
}

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  signUpWithEmail: (params: SignUpParams) => Promise<{ needsEmailConfirm: boolean; error: string | null }>;
  signInWithPassword: (email: string, password: string) => Promise<{ error: string | null }>;
  signInWithGoogle: (nextPath?: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<Profile | null>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function getAvatarPublicUrl(avatarPath: string | null | undefined): string | null {
  if (!avatarPath) return null;
  const { data } = supabase.storage.from('avatars').getPublicUrl(avatarPath);
  return data.publicUrl;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchProfile = useCallback(async (userId: string): Promise<Profile | null> => {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (error) {
      console.error('Failed to load profile:', error.message);
      return null;
    }

    // Fallback: if profile row doesn't exist yet (e.g. race with trigger), create it
    if (!data) {
      const { data: inserted, error: insertError } = await supabase
        .from('profiles')
        .upsert({ id: userId }, { onConflict: 'id' })
        .select('*')
        .single();

      if (insertError) {
        if (insertError.code === '23503') {
          // Stale local session for a deleted auth user — sign out cleanly
          await supabase.auth.signOut();
          setSession(null);
          setUser(null);
          setProfile(null);
          return null;
        }
        console.error('Failed to initialize profile:', insertError.message);
        return null;
      }
      setProfile(inserted);
      return inserted;
    }

    setProfile(data);
    return data;
  }, []);

  const refreshProfile = useCallback(async (): Promise<Profile | null> => {
    if (!user) {
      setProfile(null);
      return null;
    }
    return fetchProfile(user.id);
  }, [user, fetchProfile]);

  useEffect(() => {
    let mounted = true;

    async function init() {
      const {
        data: { session: initialSession },
      } = await supabase.auth.getSession();

      if (!mounted) return;

      if (initialSession) {
        const {
          data: { user: verifiedUser },
          error,
        } = await supabase.auth.getUser();

        if (!mounted) return;

        if (error || !verifiedUser) {
          setSession(null);
          setUser(null);
          setProfile(null);
        } else {
          setSession(initialSession);
          setUser(verifiedUser);
          await fetchProfile(verifiedUser.id);
        }
      } else {
        setSession(null);
        setUser(null);
        setProfile(null);
      }

      if (mounted) {
        setLoading(false);
      }
    }

    void init();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      const nextUser = nextSession?.user ?? null;
      setUser(nextUser);

      if (nextUser) {
        void fetchProfile(nextUser.id).finally(() => {
          if (mounted) setLoading(false);
        });
      } else {
        setProfile(null);
        if (mounted) setLoading(false);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [fetchProfile]);

  const signUpWithEmail = useCallback(
    async ({ email, password, username, displayName }: SignUpParams) => {
      const normalizedUsername = username.trim().toLowerCase();
      const trimmedDisplay = displayName?.trim() || undefined;

      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            username: normalizedUsername,
            ...(trimmedDisplay ? { display_name: trimmedDisplay } : {}),
          },
          emailRedirectTo: `${window.location.origin}/auth/callback`,
        },
      });

      if (error) {
        return { needsEmailConfirm: false, error: error.message };
      }

      // If email confirmation is disabled, session is immediately active
      if (data.session && data.user) {
        await fetchProfile(data.user.id);
        return { needsEmailConfirm: false, error: null };
      }

      return { needsEmailConfirm: true, error: null };
    },
    [fetchProfile]
  );

  const signInWithPassword = useCallback(async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    return { error: error ? error.message : null };
  }, []);

  const signInWithGoogle = useCallback(async (nextPath?: string) => {
    if (nextPath && nextPath.startsWith('/')) {
      sessionStorage.setItem('guesswhat_post_auth_redirect', nextPath);
    }
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
      },
    });
    return { error: error ? error.message : null };
  }, []);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setSession(null);
    setUser(null);
    setProfile(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        profile,
        loading,
        signUpWithEmail,
        signInWithPassword,
        signInWithGoogle,
        signOut,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider');
  }
  return ctx;
}
