import { useState, type FormEvent } from 'react';
import { Check, Copy, KeyRound, Loader2, LockKeyhole, ShieldAlert } from 'lucide-react';
import { BrandMark } from '@/components/Brand';
import { useVault } from '@/features/auth/VaultContext';
import { useAuth } from '@/features/auth/AuthContext';

function VaultFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-full items-center justify-center bg-[#f7f6f3] px-6 py-12">
      <div className="w-full max-w-[400px]">
        <div className="mb-7 flex items-center gap-2.5">
          <BrandMark size={30} />
          <div>
            <div className="text-[15px] font-semibold leading-tight">闻</div>
            <div className="text-[11px] text-faint">端到端加密</div>
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}

export function VaultSetup() {
  const { setup } = useVault();
  const { localMode } = useAuth();
  const [passphrase, setPassphrase] = useState('');
  const [confirm, setConfirm] = useState('');
  const [ack, setAck] = useState(false);
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const secureContext = typeof crypto !== 'undefined' && Boolean(crypto.subtle);
  const valid = secureContext && passphrase.length >= 8 && passphrase === confirm && ack;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!valid) return;
    setBusy(true);
    setError(null);
    try {
      await setup(passphrase, remember);
    } catch (err) {
      setError(err instanceof Error ? err.message : '创建失败');
    } finally {
      setBusy(false);
    }
  }

  return (
    <VaultFrame>
      <h1 className="text-[21px] font-semibold">设置你的写作口令</h1>
      <p className="mt-1.5 text-[13px] leading-6 text-muted">
        口令只用于在本机派生密钥，永远不上传。每次打开或刷新页面都需要重新输入。
      </p>
      {localMode && (
        <div className="mt-4 rounded-md border border-line bg-white px-3 py-2 text-[12px] text-muted">
          当前为本地试用模式，密钥与稿件只保存在此浏览器。
        </div>
      )}

      {!secureContext && (
        <div className="mt-4 rounded-md bg-[#fbeeeb] px-3 py-2 text-[12px] leading-5 text-danger">
          当前页面不是安全上下文，浏览器已禁用 Web Crypto。请通过 HTTPS 或 localhost 访问后再创建保险库。
        </div>
      )}

      <form onSubmit={onSubmit} className="mt-6 space-y-4">
        <div>
          <label className="field-label" htmlFor="pass">
            写作口令
          </label>
          <input
            id="pass"
            type="password"
            className="input"
            minLength={8}
            autoFocus
            value={passphrase}
            onChange={(e) => setPassphrase(e.target.value)}
            placeholder="至少 8 位，建议混合中英文与数字"
          />
        </div>
        <div>
          <label className="field-label" htmlFor="pass2">
            再输入一次
          </label>
          <input
            id="pass2"
            type="password"
            className="input"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            placeholder="确认口令"
          />
          {confirm && confirm !== passphrase && (
            <p className="mt-1.5 text-[11px] text-danger">两次输入不一致</p>
          )}
        </div>

        <label className="flex cursor-pointer items-start gap-2.5 rounded-md border border-line bg-white px-3 py-2.5 text-[12px] leading-5 text-muted">
          <input
            type="checkbox"
            className="mt-0.5 accent-[#6c5ce7]"
            checked={ack}
            onChange={(e) => setAck(e.target.checked)}
          />
          <span>
            我明白：忘记口令且丢失恢复码后，稿件将永久无法解密，没有任何找回途径。
          </span>
        </label>

        <label className="flex cursor-pointer items-center gap-2.5 text-[12px] text-muted">
          <input
            type="checkbox"
            className="accent-[#6c5ce7]"
            checked={remember}
            onChange={(e) => setRemember(e.target.checked)}
          />
          在此设备记住 30 天，期间刷新无需再次输入
        </label>

        {error && <div className="rounded-md bg-[#fbeeeb] px-3 py-2 text-[12px] text-danger">{error}</div>}

        <button type="submit" disabled={!valid || busy} className="btn btn-primary w-full py-2.5 disabled:opacity-50">
          {busy ? <Loader2 size={15} className="animate-spin" /> : <LockKeyhole size={15} />}
          {busy ? '正在生成密钥…' : '创建保险库'}
        </button>
      </form>
    </VaultFrame>
  );
}

export function VaultUnlock() {
  const { unlock, unlockRecovery, error, clearError } = useVault();
  const [passphrase, setPassphrase] = useState('');
  const [busy, setBusy] = useState(false);
  const [recovery, setRecovery] = useState(false);
  const [code, setCode] = useState('');
  const [remember, setRemember] = useState(true);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      if (recovery) {
        await unlockRecovery(code, remember);
      } else {
        await unlock(passphrase, remember);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <VaultFrame>
      <h1 className="text-[21px] font-semibold">{recovery ? '用恢复码解锁' : '输入写作口令'}</h1>
      <p className="mt-1.5 text-[13px] leading-6 text-muted">
        {recovery ? '恢复码只在创建保险库时显示一次。' : '密钥只存在内存中，刷新页面后需要重新解锁。'}
      </p>

      <form onSubmit={onSubmit} className="mt-6 space-y-4">
        {recovery ? (
          <div>
            <label className="field-label" htmlFor="recovery">
              恢复码
            </label>
            <input
              id="recovery"
              className="input font-mono tracking-wider"
              autoFocus
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
            />
          </div>
        ) : (
          <div>
            <label className="field-label" htmlFor="unlock">
              写作口令
            </label>
            <input
              id="unlock"
              type="password"
              className="input"
              autoFocus
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
              placeholder="请输入口令"
            />
          </div>
        )}

        <label className="flex cursor-pointer items-center gap-2.5 text-[12px] text-muted">
          <input
            type="checkbox"
            className="accent-[#6c5ce7]"
            checked={remember}
            onChange={(e) => setRemember(e.target.checked)}
          />
          在此设备记住 30 天
        </label>

        {error && <div className="rounded-md bg-[#fbeeeb] px-3 py-2 text-[12px] text-danger">{error}</div>}

        <button
          type="submit"
          disabled={busy || (recovery ? code.length < 8 : !passphrase)}
          className="btn btn-primary w-full py-2.5 disabled:opacity-50"
        >
          {busy ? <Loader2 size={15} className="animate-spin" /> : <KeyRound size={15} />}
          {busy ? '正在解锁…' : '解锁'}
        </button>
      </form>

      <button
        type="button"
        className="mt-4 text-[12px] text-muted underline decoration-line underline-offset-4 hover:text-ink"
        onClick={() => {
          setRecovery(!recovery);
          clearError();
        }}
      >
        {recovery ? '改用写作口令' : '忘记口令，使用恢复码'}
      </button>
    </VaultFrame>
  );
}

export function RecoveryCodeScreen() {
  const { recoveryCode, acknowledgeRecovery } = useVault();
  const [copied, setCopied] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  if (!recoveryCode) return null;

  async function copy() {
    await navigator.clipboard.writeText(recoveryCode ?? '');
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  }

  return (
    <VaultFrame>
      <div className="mb-4 inline-flex items-center gap-2 rounded-full bg-[#fbf3e6] px-3 py-1 text-[11px] text-[#8a6420]">
        <ShieldAlert size={13} />
        只显示这一次
      </div>
      <h1 className="text-[21px] font-semibold">保存你的恢复码</h1>
      <p className="mt-1.5 text-[13px] leading-6 text-muted">
        忘记口令时，这是唯一的解锁方式。请抄写到离线位置，不要只存在这台设备上。
      </p>

      <div className="mt-5 rounded-lg border border-line-strong bg-white p-4">
        <div className="break-all font-mono text-[17px] leading-8 tracking-[0.12em] text-ink">{recoveryCode}</div>
        <button type="button" onClick={copy} className="btn mt-3 w-full text-[12px]">
          {copied ? <Check size={14} /> : <Copy size={14} />}
          {copied ? '已复制' : '复制恢复码'}
        </button>
      </div>

      <label className="mt-5 flex cursor-pointer items-start gap-2.5 text-[12px] leading-5 text-muted">
        <input
          type="checkbox"
          className="mt-0.5 accent-[#6c5ce7]"
          checked={confirmed}
          onChange={(e) => setConfirmed(e.target.checked)}
        />
        我已妥善保存恢复码，明白丢失后无法恢复。
      </label>

      <button
        type="button"
        disabled={!confirmed}
        onClick={acknowledgeRecovery}
        className="btn btn-primary mt-4 w-full py-2.5 disabled:opacity-50"
      >
        进入写作
      </button>
    </VaultFrame>
  );
}
