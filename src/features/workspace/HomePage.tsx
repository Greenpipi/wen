import { useEffect, useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { ArrowRight, BookOpen, Loader2, Plus } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { zhCN } from 'date-fns/locale';
import { BrandMark, Splash } from '@/components/Brand';
import { useAuth } from '@/features/auth/AuthContext';
import { useVault } from '@/features/auth/VaultContext';
import { createProject, listProjects, type DecryptedProject } from '@/lib/db/repo';
import { pullProjects, schedulePush } from '@/lib/sync';

export function HomePage() {
  const { ownerId, session, cloud, localMode, leaveLocalMode } = useAuth();
  const { mk, lock } = useVault();
  const navigate = useNavigate();
  const [projects, setProjects] = useState<DecryptedProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      if (!mk) return;
      try {
        // 先显示本地作品，再从云端补拉作品列表，避免换设备或清缓存后看不到已同步的作品
        const local = await listProjects(mk, ownerId);
        if (active) {
          setProjects(local);
          setLoading(false);
        }
        if (!session) return;
        await pullProjects(ownerId);
        const merged = await listProjects(mk, ownerId);
        if (active) setProjects(merged);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [mk, ownerId, session]);

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    if (!title.trim() || !mk) return;
    setBusy(true);
    try {
      const created = await createProject(mk, ownerId, title.trim());
      if (session) schedulePush(ownerId);
      localStorage.setItem('wen.last-project', created.id);
      navigate(`/p/${created.id}`, { replace: true });
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <Splash />;

  // 有记录的上次作品就直接回去；只有一部作品时也无需选择
  const lastId = localStorage.getItem('wen.last-project');
  const last = projects.find((item) => item.id === lastId);
  if (last) return <Navigate to={`/p/${last.id}`} replace />;
  if (projects.length === 1) return <Navigate to={`/p/${projects[0].id}`} replace />;

  const hasProjects = projects.length > 0;
  const ordered = [...projects].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  return (
    <div className="flex min-h-full flex-col bg-[#f7f6f3]">
      <header className="flex items-center justify-between px-6 py-5">
        <div className="flex items-center gap-2.5">
          <BrandMark size={28} />
          <span className="text-[14px] font-semibold">闻语</span>
        </div>
        <div className="flex min-w-0 items-center gap-2">
          {session && (
            <span className="max-w-[42vw] truncate text-[11px] text-faint">{session.user.email}</span>
          )}
          <button className="btn btn-ghost text-[12px] text-muted" onClick={lock}>
            锁定
          </button>
        </div>
      </header>

      <main className="flex flex-1 items-start justify-center px-6 pb-16 pt-6">
        <div className="w-full max-w-[460px]">
          <div className="mx-auto mb-6 flex h-14 w-14 items-center justify-center rounded-2xl border border-line bg-white">
            <BookOpen size={24} strokeWidth={1.6} className="text-muted" />
          </div>
          <h1 className="text-center font-serif text-[26px] text-ink">
            {hasProjects ? '选择要打开的作品' : '从第一部作品开始'}
          </h1>
          <p className="mx-auto mt-2 max-w-[340px] text-center text-[13px] leading-6 text-muted">
            {hasProjects
              ? '继续上次的作品，或者打开另一部。章节、场景、人物与关系都按作品分开存放。'
              : localMode
                ? '给作品起一个名字。当前是本地试用，稿件只加密保存在这台设备，登录后才会同步到云端。'
                : '给作品起一个名字。章节、场景、人物与关系都会围绕它组织，稿件在本地加密后才会同步。'}
          </p>

          {hasProjects && (
            <div className="mt-7 space-y-1.5">
              {ordered.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    localStorage.setItem('wen.last-project', item.id);
                    navigate(`/p/${item.id}`);
                  }}
                  className="flex w-full items-center gap-3 rounded-lg border border-line bg-white px-4 py-3 text-left transition-colors hover:border-line-strong"
                >
                  <BookOpen size={16} strokeWidth={1.6} className="shrink-0 text-muted" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] text-ink">{item.title}</span>
                    <span className="block text-[11px] text-faint">
                      编辑于 {formatDistanceToNow(new Date(item.updatedAt), { addSuffix: true, locale: zhCN })}
                    </span>
                  </span>
                  <ArrowRight size={14} className="shrink-0 text-faint" />
                </button>
              ))}
            </div>
          )}

          <form onSubmit={handleCreate} className="mt-7 flex items-center gap-2">
            <input
              className="input text-center"
              autoFocus={!hasProjects}
              placeholder="例如：长夜将尽"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            <button type="submit" disabled={busy || !title.trim()} className="btn btn-primary h-[38px] shrink-0 px-4 disabled:opacity-50">
              {busy ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />}
              新建作品
            </button>
          </form>

          {!session && localMode && (
            <p className="mt-4 text-center text-[11px] leading-5 text-faint">
              本地试用的作品只存在这台设备，不会上传云端。
              {cloud && (
                <button type="button" className="ml-1 font-medium text-brand" onClick={leaveLocalMode}>
                  登录并恢复云端作品
                </button>
              )}
            </p>
          )}

          <div className="mt-6 flex items-center justify-center gap-2 text-[11px] text-faint">
            <span className="h-px w-8 bg-line" />
            密钥已就绪，此设备可以离线写作
            <span className="h-px w-8 bg-line" />
          </div>
        </div>
      </main>

      <footer className="px-6 pb-6 text-center text-[11px] text-faint">
        <span className="inline-flex items-center gap-1">
          稿件不会以明文离开此设备
          <ArrowRight size={11} />
        </span>
      </footer>
    </div>
  );
}
