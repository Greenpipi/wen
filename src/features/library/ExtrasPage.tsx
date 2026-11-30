import { useEffect, useMemo, useState } from 'react';
import { BookOpen, Link2, Plus, Trash2 } from 'lucide-react';
import { useWorkspace } from '@/features/workspace/WorkspaceContext';
import { useVault } from '@/features/auth/VaultContext';
import { useAuth } from '@/features/auth/AuthContext';
import { createProject } from '@/lib/db/repo';
import {
  createProjectLink,
  deleteProjectLink,
  listProjectLinks,
  type DecryptedProjectLink,
} from '@/lib/db/extras';
import { EmptyState, EncryptedTag, ModuleBody, ModuleHeader } from '@/features/library/LibraryUI';
import { Select } from '@/components/ui/Select';

export function ExtrasPage() {
  const { project, projects, docs, key, switchProject, markSyncing } = useWorkspace();
  const { mk } = useVault();
  const { ownerId } = useAuth();
  const [title, setTitle] = useState('');
  const [links, setLinks] = useState<DecryptedProjectLink[]>([]);
  const [linkExtra, setLinkExtra] = useState('');
  const [linkType, setLinkType] = useState<'document' | 'story_time'>('document');
  const [linkDoc, setLinkDoc] = useState('');
  const [linkTime, setLinkTime] = useState('');

  const extras = useMemo(
    () => projects.filter((item) => item.kind === 'extra' && item.parentProjectId === project?.id),
    [projects, project],
  );

  useEffect(() => {
    let active = true;
    if (!key || !project) return;
    (async () => {
      const all: DecryptedProjectLink[] = [];
      for (const extra of extras) {
        all.push(...(await listProjectLinks(key, extra.id)));
      }
      if (active) setLinks(all);
    })();
    return () => {
      active = false;
    };
  }, [key, project, extras]);

  async function addExtra() {
    if (!mk || !project || !ownerId || !title.trim()) return;
    const created = await createProject(mk, ownerId, title.trim(), { kind: 'extra', parentProjectId: project.id });
    setTitle('');
    markSyncing();
    switchProject(created.id);
  }

  async function addLink() {
    if (!key || !project || !linkExtra) return;
    const created = await createProjectLink(key, {
      projectId: linkExtra,
      targetProjectId: project.id,
      ownerId,
      linkType,
      targetDocumentId: linkType === 'document' ? linkDoc || null : null,
      storyTime: linkType === 'story_time' ? linkTime : '',
    });
    setLinks((prev) => [...prev, created]);
    setLinkDoc('');
    setLinkTime('');
    markSyncing();
  }

  async function removeLink(id: string) {
    await deleteProjectLink(id);
    setLinks((prev) => prev.filter((row) => row.id !== id));
    markSyncing();
  }

  const docTitle = (id: string | null) => (id ? docs.find((doc) => doc.id === id)?.title ?? '未知章节' : '');

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-canvas">
      <ModuleHeader
        title="番外"
        subtitle={project ? `${project.title} · 挂在主文下的独立作品` : undefined}
        actions={<EncryptedTag />}
      />
      <ModuleBody>
        <section className="rounded-lg border border-line bg-white p-4">
          <h2 className="text-[13px] font-medium text-ink">新建番外</h2>
          <p className="mt-1 text-[11px] leading-5 text-faint">
            番外是独立作品，有自己的章节与字数，可挂到主文的章节或时间节点。
          </p>
          <div className="mt-3 flex gap-2">
            <input
              className="input h-8 min-w-[200px] flex-1 py-0 text-[12px]"
              placeholder="番外标题，例如：雪夜旧事"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
            <button className="btn h-8 px-3 text-[12px]" disabled={!title.trim()} onClick={() => void addExtra()}>
              <Plus size={13} /> 新建
            </button>
          </div>
        </section>

        {!extras.length ? (
          <EmptyState icon={<BookOpen size={20} />} title="还没有番外" hint="主文之外的平行世界、支线或背景故事，都可以作为独立番外创作。" />
        ) : (
          <div className="mt-4 space-y-2">
            {extras.map((extra) => {
              const extraLinks = links.filter((link) => link.projectId === extra.id);
              return (
                <div key={extra.id} className="rounded-lg border border-line bg-white p-4">
                  <div className="flex items-center gap-2">
                    <BookOpen size={14} className="text-[#8a8378]" />
                    <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-ink">{extra.title}</span>
                    <button className="text-[11px] text-brand" onClick={() => switchProject(extra.id)}>
                      打开
                    </button>
                  </div>
                  {extraLinks.length ? (
                    <div className="mt-2 space-y-1">
                      {extraLinks.map((link) => (
                        <div key={link.id} className="flex items-center gap-2 rounded-md border border-line bg-[#fbfaf8] px-2.5 py-1.5 text-[11px]">
                          <Link2 size={11} className="text-[#8a8378]" />
                          <span className="min-w-0 flex-1 truncate text-muted">
                            {link.linkType === 'document' ? `关联章节：${docTitle(link.targetDocumentId)}` : `时间节点：${link.storyTime || '未填写'}`}
                          </span>
                          <button type="button" className="text-faint hover:text-danger" onClick={() => void removeLink(link.id)}>
                            <Trash2 size={11} />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-1.5 text-[10px] text-faint">还没有关联锚点，可在下方为它挂一个章节或时间节点。</p>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {extras.length > 0 && (
          <section className="mt-4 rounded-lg border border-line bg-white p-4">
            <h2 className="text-[13px] font-medium text-ink">添加关联锚点</h2>
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <Select
                size="sm"
                className="min-w-[140px]"
                value={linkExtra}
                options={[
                  { value: '', label: '选择番外' },
                  ...extras.map((extra) => ({ value: extra.id, label: extra.title })),
                ]}
                onChange={(value) => setLinkExtra(value)}
              />
              <Select
                size="sm"
                className="min-w-[110px]"
                value={linkType}
                options={[
                  { value: 'document', label: '关联章节' },
                  { value: 'story_time', label: '时间节点' },
                ]}
                onChange={(value) => setLinkType(value as 'document' | 'story_time')}
              />
              {linkType === 'document' ? (
                <Select
                  size="sm"
                  className="min-w-[140px]"
                  value={linkDoc}
                  searchable
                  searchPlaceholder="搜索章节…"
                  options={[
                    { value: '', label: '选择主文章节' },
                    ...docs
                      .filter((doc) => doc.type !== 'part')
                      .map((doc) => ({ value: doc.id, label: doc.title })),
                  ]}
                  onChange={(value) => setLinkDoc(value)}
                />
              ) : (
                <input
                  className="input h-7 w-[140px] py-0 text-[11px]"
                  placeholder="如：主线第三年冬"
                  value={linkTime}
                  onChange={(event) => setLinkTime(event.target.value)}
                />
              )}
              <button className="btn h-7 px-2 text-[11px]" disabled={!linkExtra} onClick={() => void addLink()}>
                添加
              </button>
            </div>
          </section>
        )}
      </ModuleBody>
    </div>
  );
}
