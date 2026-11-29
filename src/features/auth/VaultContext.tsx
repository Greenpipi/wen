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
  decryptText,
  encryptText,
  ideasKey,
  projectKey,
  rewrapRecovery,
  rewrapWithPassphrase,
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
  setup: (passphrase: string) => Promise<string>;
  unlock: (passphrase: string) => Promise<void>;
  unlockRecovery: (code: string) => Promise<void>;
  lock: () => void;
  acknowledgeRecovery: () => void;
  changePassphrase: (currentPass: string, nextPass: string) => Promise<void>;
  regenerateRecovery: () => Promise<string>;
  readRecoveryCode: () => Promise<string | null>;
  getProjectKey: (projectId: string) => Promise<CryptoKey>;
  clearError: () => void;
}

const VaultContext = createContext<VaultContextValue | null>(null);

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
    // 滑动续期：只要还在用，就不需要重新输入口令
    localStorage.setItem(
      rememberKey(ownerId),
      JSON.stringify({ mk: data.mk, exp: Date.now() + REMEMBER_MS }),
    );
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

function recoveryStoreKey(ownerId: string): string {
  return `wen.recovery.${ownerId}`;
}

/** 把恢复码用主密钥加密后缓存到本机，方便下次解锁后再次查看；锁定后不可读 */
async function saveRecoveryLocal(ownerId: string, mk: Uint8Array, code: string): Promise<void> {
  try {
    const cipher = await encryptText(await ideasKey(mk), code, `vault:recovery:${ownerId}`);
    localStorage.setItem(recoveryStoreKey(ownerId), cipher);
  } catch {
    // 缓存失败不影响恢复码本身已生效
  }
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

  const persistKeyMaterial = useCallback(
    async (next: KeyMaterial) => {
      await saveKeyMaterial(next);
      if (session) await pushRemoteKeyMaterial(next);
      setKeyMaterial(next);
    },
    [session],
  );

  const setup = useCallback(
    async (passphrase: string) => {
      setError(null);
      const created = await createVault(passphrase, ownerId);
      await persistKeyMaterial(created.keyMaterial);
      await saveRecoveryLocal(ownerId, created.mk, created.recoveryCode);
      writeRemembered(ownerId, created.mk);
      setMk(created.mk);
      setRecoveryCode(created.recoveryCode);
      setStatus('unlocked');
      return created.recoveryCode;
    },
    [ownerId, persistKeyMaterial],
  );

  const unlock = useCallback(
    async (passphrase: string) => {
      if (!keyMaterial) return;
      setError(null);
      try {
        const nextMk = await unlockVault(keyMaterial, passphrase);
        writeRemembered(ownerId, nextMk);
        setMk(nextMk);
        setStatus('unlocked');
      } catch {
        setError('口令不正确，请重试');
      }
    },
    [keyMaterial, ownerId],
  );

  const unlockRecovery = useCallback(
    async (code: string) => {
      if (!keyMaterial) return;
      setError(null);
      try {
        const nextMk = await unlockWithRecovery(keyMaterial, code);
        writeRemembered(ownerId, nextMk);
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

  const changePassphrase = useCallback(
    async (currentPass: string, nextPass: string) => {
      if (!keyMaterial || !mk) throw new Error('保险库已锁定，请先解锁');
      let verified: Uint8Array;
      try {
        verified = await unlockVault(keyMaterial, currentPass);
      } catch {
        throw new Error('当前口令不正确');
      }
      if (b64encode(verified) !== b64encode(mk)) throw new Error('当前口令不正确');
      const next = await rewrapWithPassphrase(keyMaterial, mk, nextPass);
      await persistKeyMaterial(next);
      // 修改口令不改变主密钥，已记住的设备无需重新输入
      writeRemembered(ownerId, mk);
    },
    [keyMaterial, mk, persistKeyMaterial, ownerId],
  );

  const regenerateRecovery = useCallback(async () => {
    if (!keyMaterial || !mk) throw new Error('保险库已锁定，请先解锁');
    const { keyMaterial: next, recoveryCode: code } = await rewrapRecovery(keyMaterial, mk);
    await persistKeyMaterial(next);
    await saveRecoveryLocal(ownerId, mk, code);
    return code;
  }, [keyMaterial, mk, persistKeyMaterial, ownerId]);

  const readRecoveryCode = useCallback(async () => {
    if (!mk) return null;
    const raw = localStorage.getItem(recoveryStoreKey(ownerId));
    if (!raw) return null;
    try {
      const code = await decryptText(await ideasKey(mk), raw, `vault:recovery:${ownerId}`);
      return code || null;
    } catch {
      return null;
    }
  }, [mk, ownerId]);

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
      changePassphrase,
      regenerateRecovery,
      readRecoveryCode,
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
      changePassphrase,
      regenerateRecovery,
      readRecoveryCode,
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
