import { useEffect, useState } from 'react';
import { format } from 'date-fns';
import { History, Lock, RotateCcw, Save, Trash2, Wrench, Anchor } from 'lucide-react';
import { useWorkspace } from '@/features/workspace/WorkspaceContext';
import {
  deleteVersion,
  getVersionContent,
  listAnnotationsForDocument,
  listForeshadows,
  listVersions,
  type DecryptedVersion,
} from '@/lib/db/library';
import type { DocMeta } from '@/lib/db/repo';
import { InspirationsPanel } from '@/features/workspace/InspirationsPanel';

const STATUS_OPTIONS: { value: string; label: string }[] = [
  { value: '', label: '未设置' },
  { value: 'idea', label: '构思中' },
  { value: 'draft', label: '写作中' },
  { value: 'revise', label: '修订中' },
  { value: 'done', label: '已完成' },
  { value: 'paused', label: '搁置' },
];

const STATUS_COLOR: Record<string, string> = {
  idea: '#8a8378',
  draft: '#5c7f9a',
  revise: '#a07a4a',
  done: '#5c9a78',
  paused: '#a8a29a',
};

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mb-3">
      <div className="field-label">{label}</div>
      {children}
    </div>
  );
}

export function PropertiesPanel() {
  const { current, updateDraft, key, project, snapshotCurrent, restoreContent } = useWorkspace();
  const [patchCount, setPatchCount] = useState(0);
  const [foreshadowCount, setForeshadowCount] = useState(0);
  const [versions, setVersions] = useState<DecryptedVersion[]>([]);

  useEffect(() => {
    let active = true;
    if (!key || !current) return;
    (async () => {
      const [annotations, foreshadows, versionList] = await Promise.all([
        listAnnotationsForDocument(key, current.id),
        project ? listForeshadows(key, project.id) : Promise.resolve([]),
        listVersions(key, current.id),
      ]);
      if (!active) return;
      setPatchCount(annotations.filter((row) => row.kind === 'patch' && row.status === 'open').length);
      setForeshadowCount(foreshadows.filter((row) => row.status === 'planted').length);
      setVersions(versionList);
    })();
    return () => {
      active = false;
    };
  }, [key, current, project]);

  async function reloadVersions() {
    if (!key || !current) return;
    setVersions(await listVersions(key, current.id));
  }

  async function saveVersion() {
    const created = await snapshotCurrent('手动快照');
    await reloadVersions();
    if (!created) window.alert('与上一版本相比没有变化，无需保存。');
  }

  async function restoreVersion(id: string) {
    if (!key) return;
    if (!window.confirm('用这个版本覆盖当前正文？当前内容会先被保存为一个新版本。')) return;
    await snapshotCurrent('恢复前');
    const restored = await getVersionContent(key, id);
    if (!restored) return;
    restoreContent(restored.content);
  }

  async function removeVersion(id: string) {
    await deleteVersion(id);
    await reloadVersions();
  }

  if (!current) {
    return (
      <aside className="hidden w-[280px] shrink-0 border-l border-line bg-[#fbfaf8] lg:block">
        <div className="px-4 py-4 text-[11px] text-faint">选中文档后显示属性</div>
      </aside>
    );
  }

  const meta = current.meta;
  function patch(next: Partial<DocMeta>) {
    updateDraft({ meta: { ...meta, ...next } });
  }

  const statusColor = STATUS_COLOR[meta.status ?? ''] ?? '#b3ada3';

  return (
    <aside className="hidden w-[288px] shrink-0 overflow-y-auto border-l border-line bg-[#fbfaf8] lg:block">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <span className="text-[12px] font-medium text-ink">属性</span>
        <span className="inline-flex items-center gap-1 text-[10px] text-faint">
          <Lock size={10} /> 已加密
        </span>
      </div>

      <div className="px-4 py-4">
        <Field label="状态">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: statusColor }} />
            <select
              className="input h-8 py-0 text-[12px]"
              value={meta.status ?? ''}
              onChange={(event) => patch({ status: event.target.value })}
            >
              {STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        </Field>

        <Field label="视角 POV">
          <input
            className="input h-8 py-0 text-[12px]"
            placeholder="例如：第三人称限知 · 林昭"
            value={meta.pov ?? ''}
            onChange={(event) => patch({ pov: event.target.value })}
          />
        </Field>

        <Field label="故事内时间">
          <input
            className="input h-8 py-0 text-[12px]"
            placeholder="例如：第三年冬"
            value={meta.storyTime ?? ''}
            onChange={(event) => patch({ storyTime: event.target.value })}
          />
        </Field>

        <Field label="地点">
          <input
            className="input h-8 py-0 text-[12px]"
            placeholder="场景发生在哪里"
            value={meta.location ?? ''}
            onChange={(event) => patch({ location: event.target.value })}
          />
        </Field>

        <Field label="出场人物">
          <input
            className="input h-8 py-0 text-[12px]"
            placeholder="用顿号分隔"
            value={meta.characters ?? ''}
            onChange={(event) => patch({ characters: event.target.value })}
          />
        </Field>

        <Field label="标签">
          <input
            className="input h-8 py-0 text-[12px]"
            placeholder="逗号分隔，如：转折, 雨夜"
            value={(meta.tags ?? []).join(', ')}
            onChange={(event) =>
              patch({
                tags: event.target.value
                  .split(/[,，]/)
                  .map((tag) => tag.trim())
                  .filter(Boolean),
              })
            }
          />
        </Field>

        <Field label="场景摘要">
          <textarea
            className="input min-h-[76px] resize-y py-2 text-[12px] leading-5"
            placeholder="一句话写清这一场要完成什么"
            value={meta.synopsis ?? ''}
            onChange={(event) => patch({ synopsis: event.target.value })}
          />
        </Field>

        <div className="mt-5 border-t border-line pt-4">
          <div className="field-label">注释层</div>
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 rounded-md border border-line bg-white px-2.5 py-2 text-[12px] text-muted">
              <Anchor size={13} className="text-[#8a8378]" />
              <span className="flex-1">伏笔</span>
              <span className="text-[11px] text-faint">{foreshadowCount}</span>
            </div>
            <div className="flex items-center gap-2 rounded-md border border-line bg-white px-2.5 py-2 text-[12px] text-muted">
              <Wrench size={13} className="text-[#8a8378]" />
              <span className="flex-1">补丁</span>
              <span className="text-[11px] text-faint">{patchCount}</span>
            </div>
          </div>
          <p className="mt-2 text-[10px] leading-4 text-faint">注释不进入正文与导出，只作为写作时的提醒。</p>
        </div>

        <div className="mt-5 border-t border-line pt-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-ink">
              <History size={12} className="text-[#8a8378]" /> 版本
            </span>
            <button
              type="button"
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-muted hover:bg-black/5"
              onClick={() => void saveVersion()}
            >
              <Save size={11} /> 保存版本
            </button>
          </div>
          {versions.length ? (
            <div className="space-y-1">
              {versions.slice(0, 8).map((item) => (
                <div key={item.id} className="group flex items-center gap-1.5 rounded-md border border-line bg-white px-2 py-1.5">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[11px] text-ink">{format(new Date(item.createdAt), 'MM-dd HH:mm')}</span>
                    <span className="text-[10px] text-faint">
                      {item.label} · {item.wordCount.toLocaleString('zh-CN')} 字
                    </span>
                  </span>
                  <button
                    type="button"
                    title="恢复此版本"
                    className="rounded p-1 text-[#8a8378] hover:bg-black/5"
                    onClick={() => void restoreVersion(item.id)}
                  >
                    <RotateCcw size={11} />
                  </button>
                  <button
                    type="button"
                    title="删除版本"
                    className="rounded p-1 text-[#9a9188] opacity-0 transition-opacity hover:bg-black/5 hover:text-danger group-hover:opacity-100"
                    onClick={() => void removeVersion(item.id)}
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[10px] leading-4 text-faint">还没有版本快照。每 10 分钟会自动保存一次，也可以点上方手动保存。</p>
          )}
        </div>

        <InspirationsPanel />

        <div className="mt-5 border-t border-line pt-4 text-[10px] leading-5 text-faint">
          <div className="flex justify-between">
            <span>字数</span>
            <span className="text-muted">{current.wordCount.toLocaleString('zh-CN')}</span>
          </div>
          <div className="flex justify-between">
            <span>更新时间</span>
            <span className="text-muted">{format(new Date(current.updatedAt), 'MM-dd HH:mm')}</span>
          </div>
          <div className="flex justify-between">
            <span>加密</span>
            <span className="text-muted">AES-GCM · 项目密钥</span>
          </div>
        </div>
      </div>
    </aside>
  );
}
