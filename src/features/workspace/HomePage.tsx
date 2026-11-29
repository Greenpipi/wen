import { useEffect, useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { ArrowRight, BookOpen, Loader2, Plus } from 'lucide-react';
import { BrandMark, Splash } from '@/components/Brand';
import { useAuth } from '@/features/auth/AuthContext';
import { useVault } from '@/features/auth/VaultContext';
import { createProject, listProjects, type DecryptedProject } from '@/lib/db/repo';
import { schedulePush } from '@/lib/sync';

export function HomePage() {
  const { ownerId, session } = useAuth();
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
        const list = await listProjects(mk, ownerId);
        if (active) setProjects(list);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [mk, ownerId]);

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    if (!title.trim() || !mk) return;
    setBusy(true);
    try {
      const created = await createProject(mk, ownerId, title.trim());
      if (session) schedulePush(ownerId);
      navigate(`/p/${created.id}`, { replace: true });
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <Splash />;
  if (projects.length > 0) {
    // 回到上次打开的作品，避免每次都被带到最早创建的那个作品
    const last = localStorage.getItem('wen.last-project');
    const target = projects.find((item) => item.id === last) ?? projects[projects.length - 1];
    return <Navigate to={`/p/${target.id}`} replace />;
  }

  return (
    <div className="flex min-h-full flex-col bg-[#f7f6f3]">
      <header className="flex items-center justify-between px-6 py-5">
        <div className="flex items-center gap-2.5">
          <BrandMark size={28} />
          <span className="text-[14px] font-semibold">闻</span>
        </div>
        <button className="btn btn-ghost text-[12px] text-muted" onClick={lock}>
          锁定
        </button>
      </header>

      <main className="flex flex-1 items-center justify-center px-6 pb-16">
        <div className="w-full max-w-[440px] text-center">
          <div className="mx-auto mb-6 flex h-14 w-14 items-center justify-center rounded-2xl border border-line bg-white">
            <BookOpen size={24} strokeWidth={1.6} className="text-muted" />
          </div>
          <h1 className="font-serif text-[26px] text-ink">从第一部作品开始</h1>
          <p className="mx-auto mt-2 max-w-[320px] text-[13px] leading-6 text-muted">
            给作品起一个名字。章节、场景、人物与关系都会围绕它组织，稿件在本地加密后才会同步。
          </p>

          <form onSubmit={handleCreate} className="mt-7 flex items-center gap-2">
            <input
              className="input text-center"
              autoFocus
              placeholder="例如：长夜将尽"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            <button type="submit" disabled={busy || !title.trim()} className="btn btn-primary h-[38px] shrink-0 px-4 disabled:opacity-50">
              {busy ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />}
              创建
            </button>
          </form>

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
