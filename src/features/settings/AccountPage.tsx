import { useState, type FormEvent, type ReactNode } from 'react';
import { Check, Copy, KeyRound, Loader2, Lock, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/features/auth/AuthContext';
import { useVault } from '@/features/auth/VaultContext';
import { ModuleBody, ModuleHeader } from '@/features/library/LibraryUI';
import { useConfirm } from '@/components/ui/ConfirmProvider';

function Card({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="mb-5 rounded-xl border border-line bg-surface p-5">
      <h2 className="text-[14px] font-medium text-ink">{title}</h2>
      {hint && <p className="mt-1 text-[11px] leading-5 text-faint">{hint}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

export function AccountPage() {
  const confirm = useConfirm();
  const { ownerId, session, signOut, localMode, leaveLocalMode } = useAuth();
  const { status, changePassphrase, regenerateRecovery, readRecoveryCode, lock } = useVault();

  const [currentPass, setCurrentPass] = useState('');
  const [nextPass, setNextPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [passBusy, setPassBusy] = useState(false);
  const [passError, setPassError] = useState<string | null>(null);
  const [passMessage, setPassMessage] = useState<string | null>(null);

  const [recovery, setRecovery] = useState<string | null>(null);
  const [recoveryBusy, setRecoveryBusy] = useState(false);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function submitPassphrase(event: FormEvent) {
    event.preventDefault();
    setPassError(null);
    setPassMessage(null);
    if (nextPass.length < 8) {
      setPassError('新口令至少 8 位');
      return;
    }
    if (nextPass !== confirmPass) {
      setPassError('两次输入的新口令不一致');
      return;
    }
    setPassBusy(true);
    try {
      await changePassphrase(currentPass, nextPass);
      setCurrentPass('');
      setNextPass('');
      setConfirmPass('');
      setPassMessage('写作口令已更新，之后解锁请使用新口令。');
    } catch (error) {
      setPassError(error instanceof Error ? error.message : '修改失败，请重试');
    } finally {
      setPassBusy(false);
    }
  }

  async function viewRecovery() {
    setRecoveryError(null);
    setCopied(false);
    try {
      const code = await readRecoveryCode();
      if (!code) {
        setRecoveryError('这台设备没有缓存的恢复码。可以重新生成一个。');
        return;
      }
      setRecovery(code);
    } catch {
      setRecoveryError('无法读取恢复码');
    }
  }

  async function regenerate() {
    if (
      !(await confirm({
        title: '重新生成恢复码？',
        description: '旧恢复码会立即失效。确定继续？',
        confirmLabel: '重新生成',
      }))
    )
      return;
    setRecoveryError(null);
    setCopied(false);
    setRecoveryBusy(true);
    try {
      const code = await regenerateRecovery();
      setRecovery(code);
    } catch (error) {
      setRecoveryError(error instanceof Error ? error.message : '生成失败，请重试');
    } finally {
      setRecoveryBusy(false);
    }
  }

  async function copyRecovery() {
    if (!recovery) return;
    await navigator.clipboard.writeText(recovery);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  }

  const shortId = ownerId ? `${ownerId.slice(0, 6)}…${ownerId.slice(-4)}` : '—';

  return (
    <>
      <ModuleHeader title="账号与安全" subtitle="加密口令、恢复码与登录状态" />
      <ModuleBody>
        <Card title="当前账户" hint="账号只用于同步密文，无法读取你的稿件。">
          <div className="grid gap-3 text-[12px] sm:grid-cols-2">
            <div className="rounded-lg bg-canvas px-3 py-2.5">
              <div className="text-[10px] uppercase tracking-wider text-faint">账户</div>
              <div className="mt-0.5 font-mono text-[12px] text-ink">{session ? shortId : '本地试用模式'}</div>
            </div>
            <div className="rounded-lg bg-canvas px-3 py-2.5">
              <div className="text-[10px] uppercase tracking-wider text-faint">同步</div>
              <div className="mt-0.5 text-[12px] text-ink">{session ? '云端加密同步' : '仅保存在本机'}</div>
            </div>
            <div className="rounded-lg bg-canvas px-3 py-2.5 sm:col-span-2">
              <div className="text-[10px] uppercase tracking-wider text-faint">保险库</div>
              <div className="mt-0.5 flex items-center gap-2 text-[12px] text-ink">
                <span className="inline-flex items-center gap-1 text-ok">
                  <ShieldCheck size={13} /> {status === 'unlocked' ? '已解锁' : '已锁定'}
                </span>
                <button type="button" className="btn px-2 py-1 text-[11px]" onClick={lock}>
                  <Lock size={12} /> 立即锁定
                </button>
              </div>
            </div>
          </div>
          <div className="mt-3 flex justify-end">
            <button
              type="button"
              className="text-[11px] text-muted underline decoration-line underline-offset-4 hover:text-ink"
              onClick={async () => {
                if (localMode) {
                  leaveLocalMode();
                  return;
                }
                if (
                  await confirm({
                    title: '退出登录？',
                    description: '本机稿件仍保留，重新登录后可继续。',
                    confirmLabel: '退出',
                  })
                )
                  void signOut();
              }}
            >
              {localMode ? '退出本地试用' : '退出登录'}
            </button>
          </div>
        </Card>

        <Card title="修改写作口令" hint="口令只在本机参与密钥派生，不会上传。修改后主密钥不变，现有稿件无需重新加密。">
          <form onSubmit={submitPassphrase} className="max-w-sm space-y-3">
            <div>
              <label className="field-label" htmlFor="current-pass">
                当前口令
              </label>
              <input
                id="current-pass"
                type="password"
                className="input"
                autoComplete="current-password"
                value={currentPass}
                onChange={(e) => setCurrentPass(e.target.value)}
                placeholder="输入当前写作口令"
              />
            </div>
            <div>
              <label className="field-label" htmlFor="next-pass">
                新口令
              </label>
              <input
                id="next-pass"
                type="password"
                className="input"
                autoComplete="new-password"
                value={nextPass}
                onChange={(e) => setNextPass(e.target.value)}
                placeholder="至少 8 位"
              />
            </div>
            <div>
              <label className="field-label" htmlFor="confirm-pass">
                确认新口令
              </label>
              <input
                id="confirm-pass"
                type="password"
                className="input"
                autoComplete="new-password"
                value={confirmPass}
                onChange={(e) => setConfirmPass(e.target.value)}
                placeholder="再次输入新口令"
              />
            </div>
            {passError && <div className="rounded-md bg-[#fbeeeb] px-3 py-2 text-[12px] text-danger">{passError}</div>}
            {passMessage && <div className="rounded-md bg-[#eef6f1] px-3 py-2 text-[12px] text-ok">{passMessage}</div>}
            <button type="submit" disabled={passBusy || !currentPass || !nextPass} className="btn btn-primary disabled:opacity-50">
              {passBusy ? <Loader2 size={14} className="animate-spin" /> : <KeyRound size={14} />}
              更新口令
            </button>
          </form>
        </Card>

        <Card title="恢复码" hint="忘记口令时，恢复码是唯一的解锁方式。请抄写到离线位置，不要只留在本机。">
          {recovery ? (
            <div className="rounded-lg border border-line-strong bg-white p-4">
              <div className="break-all font-mono text-[16px] leading-8 tracking-[0.1em] text-ink">{recovery}</div>
              <button type="button" onClick={copyRecovery} className="btn mt-3 text-[12px]">
                {copied ? <Check size={14} /> : <Copy size={14} />}
                {copied ? '已复制' : '复制恢复码'}
              </button>
            </div>
          ) : (
            <p className="text-[12px] leading-6 text-muted">
              恢复码以加密形式缓存在本机，锁定后不可读取。早期的保险库可能没有缓存，可以重新生成一个。
            </p>
          )}
          {recoveryError && <div className="mt-3 rounded-md bg-[#fbf3e6] px-3 py-2 text-[12px] text-[#8a6420]">{recoveryError}</div>}
          <div className="mt-3 flex flex-wrap gap-2">
            {!recovery && (
              <button type="button" className="btn text-[12px]" onClick={viewRecovery}>
                查看恢复码
              </button>
            )}
            <button type="button" className="btn text-[12px]" onClick={regenerate} disabled={recoveryBusy}>
              {recoveryBusy ? <Loader2 size={13} className="animate-spin" /> : null}
              重新生成恢复码
            </button>
          </div>
        </Card>

        <p className="pb-2 text-[11px] leading-6 text-faint">
          开启“记住本机”后，30 天内打开无需再次输入口令；主动锁定或退出登录会立即清除记忆密钥。
        </p>
      </ModuleBody>
    </>
  );
}
