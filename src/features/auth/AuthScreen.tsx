import { useState, type FormEvent } from 'react';
import { ArrowRight, CloudOff, Loader2, ShieldCheck } from 'lucide-react';
import { BrandMark } from '@/components/Brand';
import { useAuth } from '@/features/auth/AuthContext';

type Mode = 'signin' | 'signup';

export function AuthScreen() {
  const { signIn, signUp, enterLocalMode } = useAuth();
  const [mode, setMode] = useState<Mode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      if (mode === 'signin') {
        await signIn(email, password);
      } else {
        await signUp(email, password);
        setMessage('注册成功。若启用了邮箱确认，请先查收邮件，再回来登录。');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-full flex-col lg:flex-row">
      <aside className="relative hidden flex-1 flex-col justify-between overflow-hidden bg-[#f2f0ec] p-12 lg:flex">
        <div className="flex items-center gap-2.5">
          <BrandMark />
          <span className="text-[15px] font-semibold tracking-wide">闻</span>
          <span className="text-[12px] text-faint">私有写作工作台</span>
        </div>
        <div className="max-w-md">
          <h1 className="font-serif text-[32px] leading-snug text-ink">
            写作是一个人的房间，
            <br />
            锁只该握在自己手里。
          </h1>
          <p className="mt-5 text-[13px] leading-7 text-muted">
            稿件在浏览器内加密后再上传。Supabase 只能看到密文与必要的结构字段，无法读取任何一个字。
          </p>
          <div className="mt-8 flex flex-wrap gap-2">
            <span className="chip">
              <ShieldCheck size={12} /> Argon2id
            </span>
            <span className="chip">
              <ShieldCheck size={12} /> AES-GCM
            </span>
            <span className="chip">
              <CloudOff size={12} /> 本地优先
            </span>
          </div>
        </div>
        <p className="text-[11px] text-faint">口令不会离开这台设备。忘记口令只能靠恢复码。</p>
        <div
          className="pointer-events-none absolute -right-20 top-1/3 h-72 w-72 rounded-full opacity-50"
          style={{ background: 'radial-gradient(circle, #e3dff8 0%, transparent 70%)' }}
        />
      </aside>

      <main className="flex flex-1 items-center justify-center px-6 py-14">
        <div className="w-full max-w-[360px]">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <BrandMark size={30} />
            <div>
              <div className="text-[15px] font-semibold">闻</div>
              <div className="text-[11px] text-faint">私有写作工作台</div>
            </div>
          </div>

          <h2 className="text-[20px] font-semibold">{mode === 'signin' ? '登录账户' : '创建账户'}</h2>
          <p className="mt-1.5 text-[13px] text-muted">
            {mode === 'signin' ? '登录后在本机输入口令解锁稿件。' : '账号只用于同步密文，不参与加密。'}
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="field-label" htmlFor="email">
                邮箱
              </label>
              <input
                id="email"
                type="email"
                required
                autoComplete="email"
                className="input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
              />
            </div>
            <div>
              <label className="field-label" htmlFor="password">
                账户密码
              </label>
              <input
                id="password"
                type="password"
                required
                minLength={6}
                autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                className="input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="至少 6 位"
              />
            </div>

            {error && <div className="rounded-md bg-[#fbeeeb] px-3 py-2 text-[12px] text-danger">{error}</div>}
            {message && <div className="rounded-md bg-[#eef6f1] px-3 py-2 text-[12px] text-ok">{message}</div>}

            <button type="submit" disabled={busy} className="btn btn-primary w-full py-2.5 disabled:opacity-60">
              {busy ? <Loader2 size={15} className="animate-spin" /> : null}
              {mode === 'signin' ? '登录' : '注册'}
              {!busy && <ArrowRight size={15} />}
            </button>
          </form>

          <div className="mt-4 text-center text-[12px] text-muted">
            {mode === 'signin' ? '还没有账户？' : '已有账户？'}
            <button
              type="button"
              className="ml-1 font-medium text-brand"
              onClick={() => {
                setMode(mode === 'signin' ? 'signup' : 'signin');
                setError(null);
                setMessage(null);
              }}
            >
              {mode === 'signin' ? '创建一个' : '去登录'}
            </button>
          </div>

          <div className="my-7 flex items-center gap-3 text-[11px] text-faint">
            <span className="h-px flex-1 bg-line" />
            或
            <span className="h-px flex-1 bg-line" />
          </div>

          <button type="button" onClick={enterLocalMode} className="btn w-full py-2.5">
            <CloudOff size={15} />
            先在本机试用（不同步）
          </button>
          <p className="mt-2.5 text-center text-[11px] leading-5 text-faint">
            本地试用仍会加密，数据只存在此浏览器。之后可从侧栏菜单登录并同步。
          </p>
        </div>
      </main>
    </div>
  );
}
