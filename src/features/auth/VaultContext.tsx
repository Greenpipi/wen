import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  b64decode,
  b64encode,
  clearKeyCache,
  createVault,
  projectKey,
  unlockVault,
  unlockWithRecovery,
  type KeyMaterial,
} from '@/lib/crypto';
import { getKeyMaterial, saveKeyMaterial } from '@/lib/db';
import { getSupabase } from '@/lib/supabase/client';
import { useAuth } from '@/features/auth/AuthContext';

type VaultStatus = 'loading' | 'setup' | 'locked' | 'unlocked';

interface VaultContextValue {
  status: VaultStatus;
  keyMaterial: KeyMaterial | null;
  mk: Uint8Array | null;
  ownerId: string;
  recoveryCode: string | null;
  error: string | null;
  setup: (passphrase: string, remember?: boolean) => Promise<string>;
  unlock: (passphrase: string, remember?: boolean) => Promise<void>;
  unlockRecovery: (code: string, remember?: boolean) => Promise<void>;
  lock: () => void;
  acknowledgeRecovery: () => void;
  getProjectKey: (projectId: string) => Promise<CryptoKey>;
  clearError: () => void;
}

const VaultContext = createContext<VaultContextValue | null>(null);

const LOCK_MS = 15 * 60 * 1000;
const REMEMBER_MS = 30 * 24 * 60 * 60 * 1000;

function rememberKey(ownerId: string): string {
  return `wen.mk.${ownerId}`;
}

function readRemembered(ownerId: string): Uint8Array | null {
  try {
    const raw = localStorage.getItem(rememberKey(ownerId));
    if (!raw) return null;
    const data = JSON.parse(raw) as { mk: string; exp: number };
    if (!data.mk || Date.now() > data.exp) {
      localStorage.removeItem(rememberKey(ownerId));
      return null;
    }
    return b64decode(data.mk);
  } catch {
    return null;
  }
}

function writeRemembered(ownerId: string, mk: Uint8Array): void {
  localStorage.setItem(rememberKey(ownerId), JSON.stringify({ mk: b64encode(mk), exp: Date.now() + REMEMBER_MS }));
}

function clearRemembered(ownerId: string): void {
  localStorage.removeItem(rememberKey(ownerId));
}

async function fetchRemoteKeyMaterial(ownerId: string): Promise<KeyMaterial | null> {
  const supabase = getSupabase();
  if (!supabase) return null;
  const { data, error } = await supabase.from('key_material').select('*').eq('user_id', ownerId).maybeSingle();
  if (error || !data) return null;
  return {
    id: data.user_id,
    kdf: 'argon2id',
    kdf_salt: data.kdf_salt,
    kdf_params: data.kdf_params,
    wrapped_mk: data.wrapped_mk,
    recovery_wrapped_mk: data.recovery_wrapped_mk,
    created_at: data.created_at,
    updated_at: data.updated_at,
  };
}

async function pushRemoteKeyMaterial(material: KeyMaterial): Promise<void> {
  const supabase = getSupabase();
  if (!supabase) return;
  await supabase.from('key_material').upsert({
    user_id: material.id,
    kdf: material.kdf,
    kdf_salt: material.kdf_salt,
    kdf_params: material.kdf_params,
    wrapped_mk: material.wrapped_mk,
    recovery_wrapped_mk: material.recovery_wrapped_mk,
    created_at: material.created_at,
    updated_at: material.updated_at,
  });
}

export function VaultProvider({ children }: { children: ReactNode }) {
  const { ownerId, session } = useAuth();
  const [status, setStatus] = useState<VaultStatus>('loading');
  const [keyMaterial, setKeyMaterial] = useState<KeyMaterial | null>(null);
  const [mk, setMk] = useState<Uint8Array | null>(null);
  const [recoveryCode, setRecoveryCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const lockTimer = useRef<number | null>(null);
  const prevOwner = useRef(ownerId);

  // 切换账号或退出登录时，清除上一个账号在本机的记忆密钥
  useEffect(() => {
    if (prevOwner.current !== ownerId) {
      clearRemembered(prevOwner.current);
      prevOwner.current = ownerId;
    }
  }, [ownerId]);

  useEffect(() => {
    let active = true;
    setStatus('loading');
    setMk(null);
    setRecoveryCode(null);
    (async () => {
      let local = await getKeyMaterial(ownerId);
      if (!local && session) {
        const remote = await fetchRemoteKeyMaterial(ownerId);
        if (remote) {
          await saveKeyMaterial(remote);
          local = remote;
        }
      }
      if (!active) return;
      setKeyMaterial(local ?? null);
      if (!local) {
        clearRemembered(ownerId);
        setStatus('setup');
        return;
      }
      const remembered = readRemembered(ownerId);
      if (remembered) {
        setMk(remembered);
        setStatus('unlocked');
        return;
      }
      setStatus('locked');
    })();
    return () => {
      active = false;
    };
  }, [ownerId, session]);

  const resetLockTimer = useCallback(() => {
    if (lockTimer.current) window.clearTimeout(lockTimer.current);
    lockTimer.current = window.setTimeout(() => {
      clearKeyCache();
      setMk(null);
      setStatus('locked');
    }, LOCK_MS);
  }, []);

  useEffect(() => {
    if (status !== 'unlocked') return;
    // 已记住设备时不做无操作自动锁定；主动锁定仍会清除本机密钥
    if (readRemembered(ownerId)) return;
    resetLockTimer();
    const onActivity = () => resetLockTimer();
    window.addEventListener('pointerdown', onActivity);
    window.addEventListener('keydown', onActivity);
    return () => {
      window.removeEventListener('pointerdown', onActivity);
      window.removeEventListener('keydown', onActivity);
      if (lockTimer.current) window.clearTimeout(lockTimer.current);
    };
  }, [status, ownerId, resetLockTimer]);

  const setup = useCallback(
    async (passphrase: string, remember = true) => {
      setError(null);
      const created = await createVault(passphrase, ownerId);
      await saveKeyMaterial(created.keyMaterial);
      if (session) await pushRemoteKeyMaterial(created.keyMaterial);
      if (remember) writeRemembered(ownerId, created.mk);
      setKeyMaterial(created.keyMaterial);
      setMk(created.mk);
      setRecoveryCode(created.recoveryCode);
      setStatus('unlocked');
      return created.recoveryCode;
    },
    [ownerId, session],
  );

  const unlock = useCallback(
    async (passphrase: string, remember = true) => {
      if (!keyMaterial) return;
      setError(null);
      try {
        const nextMk = await unlockVault(keyMaterial, passphrase);
        if (remember) writeRemembered(ownerId, nextMk);
        else clearRemembered(ownerId);
        setMk(nextMk);
        setStatus('unlocked');
      } catch {
        setError('口令不正确，请重试');
      }
    },
    [keyMaterial, ownerId],
  );

  const unlockRecovery = useCallback(
    async (code: string, remember = true) => {
      if (!keyMaterial) return;
      setError(null);
      try {
        const nextMk = await unlockWithRecovery(keyMaterial, code);
        if (remember) writeRemembered(ownerId, nextMk);
        else clearRemembered(ownerId);
        setMk(nextMk);
        setStatus('unlocked');
      } catch {
        setError('恢复码无效');
      }
    },
    [keyMaterial, ownerId],
  );

  const lock = useCallback(() => {
    clearKeyCache();
    clearRemembered(ownerId);
    setMk(null);
    setStatus(keyMaterial ? 'locked' : 'setup');
  }, [keyMaterial, ownerId]);

  const acknowledgeRecovery = useCallback(() => setRecoveryCode(null), []);
  const clearError = useCallback(() => setError(null), []);

  const getProjectKey = useCallback(
    async (projectId: string) => {
      if (!mk) throw new Error('保险库已锁定');
      return projectKey(mk, projectId);
    },
    [mk],
  );

  const value = useMemo<VaultContextValue>(
    () => ({
      status,
      keyMaterial,
      mk,
      ownerId,
      recoveryCode,
      error,
      setup,
      unlock,
      unlockRecovery,
      lock,
      acknowledgeRecovery,
      getProjectKey,
      clearError,
    }),
    [
      status,
      keyMaterial,
      mk,
      ownerId,
      recoveryCode,
      error,
      setup,
      unlock,
      unlockRecovery,
      lock,
      acknowledgeRecovery,
      getProjectKey,
      clearError,
    ],
  );

  return <VaultContext.Provider value={value}>{children}</VaultContext.Provider>;
}

export function useVault(): VaultContextValue {
  const ctx = useContext(VaultContext);
  if (!ctx) throw new Error('useVault 必须在 VaultProvider 内使用');
  return ctx;
}
