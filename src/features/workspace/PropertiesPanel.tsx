import { useEffect, useMemo, useState } from 'react';
import { format } from 'date-fns';
import { Lock, Wrench, Anchor, X, Settings2 } from 'lucide-react';
import { useWorkspace } from '@/features/workspace/WorkspaceContext';
import { useAuth } from '@/features/auth/AuthContext';
import { Select } from '@/components/ui/Select';
import { Tooltip } from '@/components/ui/Tooltip';
import { useConfirm } from '@/components/ui/ConfirmProvider';
import { listAnnotationsForDocument, listCharacters, listForeshadows, listLocations, type DecryptedCharacter, type DecryptedLocation } from '@/lib/db/library';
import type { DocMeta } from '@/lib/db/repo';
import { createDocument, loadDocument } from '@/lib/db/repo';
import { InspirationsPanel } from '@/features/workspace/InspirationsPanel';
import { MetadataSettingsDialog } from '@/features/workspace/MetadataSettingsDialog';
import type { CustomFieldDef, MetadataOption } from '@/lib/db/metadata';

function optionColor(options: MetadataOption[], value: string | undefined, fallback: string): string {
  return options.find((option) => option.value === value)?.color ?? fallback;
}

function optionLabel(options: MetadataOption[], value: string | undefined, fallback: string): string {
  if (!value) return fallback;
  return options.find((option) => option.value === value)?.label ?? value;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mb-3">
      <div className="field-label">{label}</div>
      {children}
    </div>
  );
}

export function PropertiesPanel({
  mobileOpen = false,
  onClose,
}: {
  mobileOpen?: boolean;
  onClose?: () => void;
}) {
  const { current, updateDraft, key, project, docs, selectDoc, reloadDocs, markSyncing, metadataConfig } = useWorkspace();
  const { ownerId } = useAuth();
  const confirm = useConfirm();
  const [metaSettingsOpen, setMetaSettingsOpen] = useState(false);
  const [patchCount, setPatchCount] = useState(0);
  const [foreshadowCount, setForeshadowCount] = useState(0);
  const [characters, setCharacters] = useState<DecryptedCharacter[]>([]);
  const [locations, setLocations] = useState<DecryptedLocation[]>([]);
  const [backlinks, setBacklinks] = useState<{ id: string; title: string; excerpt: string }[]>([]);
  const [backlinksLoading, setBacklinksLoading] = useState(false);

  useEffect(() => {
    let active = true;
    if (!key || !current) return;
    (async () => {
      const [annotations, foreshadows, chars, locs] = await Promise.all([
        listAnnotationsForDocument(key, current.id),
        project ? listForeshadows(key, project.id) : Promise.resolve([]),
        project ? listCharacters(key, project.id) : Promise.resolve([]),
        project ? listLocations(key, project.id) : Promise.resolve([]),
      ]);
      if (!active) return;
      setPatchCount(annotations.filter((row) => row.kind === 'patch' && row.status === 'open').length);
      setForeshadowCount(foreshadows.filter((row) => row.status === 'planted').length);
      setCharacters(chars);
      setLocations(locs);
    })();
    return () => {
      active = false;
    };
  }, [key, current, project]);

  useEffect(() => {
    let active = true;
    if (!key || !current) return;
    setBacklinksLoading(true);
    (async () => {
      const needle = `[[${current.title.trim()}]]`;
      const found: { id: string; title: string; excerpt: string }[] = [];
      for (const doc of docs) {
        if (doc.id === current.id) continue;
        const loaded = await loadDocument(key, doc.id);
        const text = (loaded?.content ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        const index = text.indexOf(needle);
        if (index >= 0) {
          const excerpt = text.slice(Math.max(0, index - 24), index + needle.length + 24);
          found.push({ id: doc.id, title: loaded?.title || doc.title, excerpt: `…${excerpt}…` });
        }
      }
      if (!active) return;
      setBacklinks(found);
      setBacklinksLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [key, current?.id, current?.title, docs]);

  // 当前文档的出链：正文里出现的 [[标题]]
  const outgoing = useMemo(() => {
    const text = (current?.content ?? '').replace(/<[^>]+>/g, ' ');
    const titles = new Set<string>();
    for (const match of text.matchAll(/\[\[([^\]\n]+)\]\]/g)) {
      const title = match[1].trim();
      if (title) titles.add(title);
    }
    return [...titles].map((title) => ({
      title,
      doc: docs.find((doc) => doc.title.trim() === title) ?? null,
    }));
  }, [current?.content, docs]);

  async function createLinkedPage(title: string) {
    if (!key || !project) return;
    const existing = docs.find((doc) => doc.title.trim() === title);
    if (existing) {
      selectDoc(existing.id);
      return;
    }
    if (
      !(await confirm({
        title: `新建场景「${title}」？`,
        description: '还没有这个页面，将新建一个同名场景，并把链接接上。',
        confirmLabel: '新建',
      }))
    )
      return;
    const siblings = docs.filter((doc) => doc.parentId === null);
    const sortOrder = siblings.length ? Math.max(...siblings.map((doc) => doc.sortOrder)) + 1 : 0;
    await createDocument(key, {
      projectId: project.id,
      ownerId,
      parentId: null,
      type: 'scene',
      title,
      sortOrder,
    });
    await reloadDocs();
    markSyncing();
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

  function patchCustom(key: string, value: string | number | boolean) {
    patch({ custom: { ...(meta.custom ?? {}), [key]: value } });
  }

  const statusColor = optionColor(metadataConfig.statuses, meta.status, '#b3ada3');
  const labelColor = optionColor(metadataConfig.labels, meta.label, '#b3ada3');

  const body = (
    <>
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <span className="text-[12px] font-medium text-ink">属性</span>
        <div className="flex items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-[10px] text-faint">
            <Lock size={10} /> 已加密
          </span>
          <Tooltip label="元数据设置">
            <button
              type="button"
              className="rounded p-0.5 text-faint hover:bg-black/5"
              onClick={() => setMetaSettingsOpen(true)}
              aria-label="元数据设置"
            >
              <Settings2 size={13} />
            </button>
          </Tooltip>
          <Tooltip label="关闭属性">
            <button
              type="button"
              className="rounded p-0.5 text-faint hover:bg-black/5 lg:hidden"
              onClick={onClose}
              aria-label="关闭属性"
            >
              <X size={14} />
            </button>
          </Tooltip>
        </div>
      </div>

      <div className="px-4 py-4">
        <Field label="状态">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: statusColor }} />
            <Select
              className="min-w-0 flex-1"
              value={meta.status ?? ''}
              options={[
                { value: '', label: '未设置' },
                ...metadataConfig.statuses.map((option) => ({ value: option.value, label: option.label })),
                ...(meta.status && !metadataConfig.statuses.some((option) => option.value === meta.status)
                  ? [{ value: meta.status, label: meta.status }]
                  : []),
              ]}
              onChange={(value) => patch({ status: value })}
              ariaLabel="状态"
            />
          </div>
        </Field>

        <Field label="标签">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: labelColor }} />
            <Select
              className="min-w-0 flex-1"
              value={meta.label ?? ''}
              options={[
                { value: '', label: '未设置' },
                ...metadataConfig.labels.map((option) => ({ value: option.value, label: option.label })),
                ...(meta.label && !metadataConfig.labels.some((option) => option.value === meta.label)
                  ? [{ value: meta.label, label: optionLabel(metadataConfig.labels, meta.label, meta.label) }]
                  : []),
              ]}
              onChange={(value) => patch({ label: value })}
              ariaLabel="标签"
            />
          </div>
        </Field>

        <Field label="故事内时间">
          <input
            className="input h-8 py-0 text-[12px]"
            placeholder="例如：第三年冬"
            value={meta.storyTime ?? ''}
            onChange={(event) => patch({ storyTime: event.target.value })}
          />
        </Field>

        <Field label="关键字">
          <input
            className="input h-8 py-0 text-[12px]"
            placeholder="逗号分隔，可多个，如：伏笔, 雨夜"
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

        {metadataConfig.customFields.length > 0 && (
          <div className="mt-5 border-t border-line pt-4">
            <div className="field-label">自定义元数据</div>
            {metadataConfig.customFields.map((field) => (
              <CustomField
                key={field.id}
                field={field}
                value={(meta.custom ?? {})[field.id]}
                onChange={(value) => patchCustom(field.id, value)}
              />
            ))}
          </div>
        )}

        <div className="mt-5 border-t border-line pt-4">
          <div className="field-label">场景卡</div>
          <Field label="视角角色">
            <Select
              value={meta.povCharacterId ?? ''}
              options={[
                { value: '', label: '未指定' },
                ...characters.map((item) => ({ value: item.id, label: item.name })),
              ]}
              onChange={(value) => patch({ povCharacterId: value })}
              placeholder="未指定"
              searchable
              searchPlaceholder="搜索角色…"
              ariaLabel="视角角色"
            />
          </Field>
          <Field label="地点">
            <Select
              value={meta.locationId ?? ''}
              options={[
                { value: '', label: '未指定' },
                ...locations.map((item) => ({ value: item.id, label: item.name })),
              ]}
              onChange={(value) => patch({ locationId: value })}
              placeholder="未指定"
              searchable
              searchPlaceholder="搜索地点…"
              ariaLabel="地点"
            />
          </Field>
          <Field label="出场人物">
            {characters.length ? (
              <div className="flex flex-wrap gap-1">
                {characters.map((item) => {
                  const on = (meta.characterIds ?? []).includes(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() =>
                        patch({
                          characterIds: on
                            ? (meta.characterIds ?? []).filter((id) => id !== item.id)
                            : [...(meta.characterIds ?? []), item.id],
                        })
                      }
                      className={
                        on
                          ? 'rounded-full border border-transparent bg-ink px-2 py-0.5 text-[10px] text-white'
                          : 'rounded-full border border-line px-2 py-0.5 text-[10px] text-muted'
                      }
                    >
                      {item.name}
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-[10px] text-faint">先在「人物」里建立角色。</p>
            )}
          </Field>
          <Field label="目标">
            <input
              className="input h-8 py-0 text-[12px]"
              placeholder="这一场要达成什么"
              value={meta.sceneGoal ?? ''}
              onChange={(event) => patch({ sceneGoal: event.target.value })}
            />
          </Field>
          <Field label="冲突">
            <input
              className="input h-8 py-0 text-[12px]"
              placeholder="谁/什么在阻碍"
              value={meta.sceneConflict ?? ''}
              onChange={(event) => patch({ sceneConflict: event.target.value })}
            />
          </Field>
          <Field label="结果">
            <input
              className="input h-8 py-0 text-[12px]"
              placeholder="局面变成了什么样"
              value={meta.sceneOutcome ?? ''}
              onChange={(event) => patch({ sceneOutcome: event.target.value })}
            />
          </Field>
        </div>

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

        <InspirationsPanel />

        <div className="mt-5 border-t border-line pt-4">
          <div className="field-label">出链{outgoing.length ? ` · ${outgoing.length}` : ''}</div>
          {outgoing.length ? (
            <div className="space-y-1">
              {outgoing.map((item) =>
                item.doc ? (
                  <button
                    key={item.title}
                    type="button"
                    onClick={() => selectDoc(item.doc!.id)}
                    className="flex w-full items-center gap-1.5 rounded-md border border-line bg-white px-2 py-1.5 text-left text-[11px] text-muted hover:border-line-strong"
                  >
                    <span className="truncate">{item.title}</span>
                  </button>
                ) : (
                  <button
                    key={item.title}
                    type="button"
                    onClick={() => void createLinkedPage(item.title)}
                    className="flex w-full items-center gap-1.5 rounded-md border border-dashed border-[#d8b6b0] bg-white px-2 py-1.5 text-left text-[11px] text-danger hover:border-danger"
                    title="点击新建这个页面"
                  >
                    <span className="min-w-0 flex-1 truncate">{item.title}</span>
                    <span className="shrink-0 text-[10px]">未创建</span>
                  </button>
                ),
              )}
            </div>
          ) : (
            <p className="text-[10px] leading-4 text-faint">正文里用 [[标题]] 可以链接到其他页面。</p>
          )}
        </div>

        <div className="mt-5 border-t border-line pt-4">
          <div className="field-label">反向链接{backlinks.length ? ` · ${backlinks.length}` : ''}</div>
          {backlinksLoading ? (
            <p className="text-[10px] leading-4 text-faint">正在扫描反向链接…</p>
          ) : backlinks.length ? (
            <div className="space-y-1">
              {backlinks.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectDoc(item.id)}
                  className="flex w-full flex-col gap-0.5 rounded-md border border-line bg-white px-2 py-1.5 text-left text-[11px] text-muted hover:border-line-strong"
                  title={item.excerpt}
                >
                  <span className="truncate">{item.title}</span>
                  <span className="line-clamp-2 text-[10px] leading-4 text-faint">{item.excerpt}</span>
                </button>
              ))}
            </div>
          ) : (
            <p className="text-[10px] leading-4 text-faint">还没有其他文档用 [[{current.title}]] 链接到这里。</p>
          )}
        </div>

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
    </>
  );

  return (
    <>
      <aside className="hidden w-[288px] shrink-0 overflow-y-auto border-l border-line bg-[#fbfaf8] lg:block">
        {body}
      </aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-[55] bg-black/25 lg:hidden" onClick={onClose}>
          <aside
            className="absolute inset-y-0 right-0 w-[88%] max-w-[340px] overflow-y-auto bg-[#fbfaf8] shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            {body}
          </aside>
        </div>
      )}
      <MetadataSettingsDialog open={metaSettingsOpen} onClose={() => setMetaSettingsOpen(false)} />
    </>
  );
}

function CustomField({
  field,
  value,
  onChange,
}: {
  field: CustomFieldDef;
  value: string | number | boolean | undefined;
  onChange: (value: string | number | boolean) => void;
}) {
  const textValue = typeof value === 'string' || typeof value === 'number' ? String(value) : '';
  return (
    <Field label={field.name}>
      {field.type === 'text' && (
        <input
          className="input h-8 py-0 text-[12px]"
          value={textValue}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
      {field.type === 'number' && (
        <input
          type="number"
          className="input h-8 py-0 text-[12px]"
          value={textValue}
          onChange={(event) => onChange(event.target.value === '' ? '' : Number(event.target.value))}
        />
      )}
      {field.type === 'date' && (
        <input
          type="date"
          className="input h-8 py-0 text-[12px]"
          value={textValue}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
      {field.type === 'select' && (
        <select
          className="input h-8 py-0 text-[12px]"
          value={textValue}
          onChange={(event) => onChange(event.target.value)}
        >
          <option value="">未设置</option>
          {(field.options ?? []).map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
          {textValue && !(field.options ?? []).includes(textValue) && <option value={textValue}>{textValue}</option>}
        </select>
      )}
      {field.type === 'checkbox' && (
        <button
          type="button"
          className={
            value === true
              ? 'rounded-full border border-transparent bg-ink px-2.5 py-1 text-[11px] text-white'
              : 'rounded-full border border-line px-2.5 py-1 text-[11px] text-muted'
          }
          onClick={() => onChange(value !== true)}
        >
          {value === true ? '是' : '否'}
        </button>
      )}
    </Field>
  );
}
