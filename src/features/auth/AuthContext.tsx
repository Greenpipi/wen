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
  enterLocalMode: () => void;
  leaveLocalMode: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const LOCAL_FLAG = 'wen.local-trial';

export function AuthProvider({ children }: { children: ReactNode }) {
  const supabase = getSupabase();
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(Boolean(supabase));
  const [localMode, setLocalMode] = useState(() => !cloudEnabled || localStorage.getItem(LOCAL_FLAG) === '1');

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

  const enterLocalMode = useCallback(() => {
    localStorage.setItem(LOCAL_FLAG, '1');
    setLocalMode(true);
  }, []);

  const leaveLocalMode = useCallback(() => {
    localStorage.removeItem(LOCAL_FLAG);
    setLocalMode(!cloudEnabled ? true : false);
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
      enterLocalMode,
      leaveLocalMode,
    }),
    [loading, session, localMode, ownerId, signIn, signUp, signOut, enterLocalMode, leaveLocalMode],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth 必须在 AuthProvider 内使用');
  return ctx;
}
