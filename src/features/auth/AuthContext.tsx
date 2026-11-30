import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { cloudEnabled } from '@/lib/config';
import { getSupabase } from '@/lib/supabase/client';

interface AuthContextValue {
  cloud: boolean;
  loading: boolean;
  session: Session | null;
  localMode: boolean;
  ownerId: string;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  leaveLocalMode: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const supabase = getSupabase();
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(Boolean(supabase));
  // 配置了云端就强制登录，不再提供本地试用；未配置云端的自部署仍可本地使用
  const [localMode, setLocalMode] = useState(!cloudEnabled);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session);
      setLoading(false);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, [supabase]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      if (!supabase) throw new Error('未配置 Supabase');
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw new Error(error.message);
    },
    [supabase],
  );

  const signUp = useCallback(
    async (email: string, password: string) => {
      if (!supabase) throw new Error('未配置 Supabase');
      const { error } = await supabase.auth.signUp({ email, password });
      if (error) throw new Error(error.message);
    },
    [supabase],
  );

  const signOut = useCallback(async () => {
    if (supabase) await supabase.auth.signOut();
    setSession(null);
  }, [supabase]);

  const leaveLocalMode = useCallback(() => {
    setLocalMode(!cloudEnabled);
  }, []);

  const ownerId = session?.user.id ?? 'local';

  const value = useMemo<AuthContextValue>(
    () => ({
      cloud: cloudEnabled,
      loading,
      session,
      localMode,
      ownerId,
      signIn,
      signUp,
      signOut,
      leaveLocalMode,
    }),
    [loading, session, localMode, ownerId, signIn, signUp, signOut, leaveLocalMode],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth 必须在 AuthProvider 内使用');
  return ctx;
}
