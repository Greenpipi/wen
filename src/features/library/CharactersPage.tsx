import { useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { ChevronDown, List, Plus, Table2, Trash2, UserRound, X } from 'lucide-react';
import { useWorkspace } from '@/features/workspace/WorkspaceContext';
import { useAuth } from '@/features/auth/AuthContext';
import {
  createCharacter,
  createRelationship,
  deleteCharacter,
  deleteRelationship,
  listCharacters,
  listRelationships,
  updateCharacter,
  updateRelationship,
  type CharacterProfile,
  type DecryptedCharacter,
  type DecryptedRelationship,
  type RelationshipMetrics,
} from '@/lib/db/library';
import type { RelationshipCategory } from '@/lib/db';
import { loadDocument } from '@/lib/db/repo';
import {
  buildAppearanceIndex,
  createCharacterAlias,
  deleteCharacterAlias,
  listCharacterAliases,
  listProjectAliases,
  type AppearanceEntry,
  type DecryptedAlias,
} from '@/lib/db/extras';
import { EmptyState, EncryptedTag, ModuleBody, ModuleHeader, FieldRow } from '@/features/library/LibraryUI';
import { Select } from '@/components/ui/Select';
import { useConfirm } from '@/components/ui/ConfirmProvider';
import { Tooltip } from '@/components/ui/Tooltip';

const CATEGORY_LABEL: Record<RelationshipCategory, string> = {
  family: '家族',
  romance: '情感',
  friendship: '友情',
  rivalry: '对立',
  mentorship: '师承',
  alliance: '同盟',
  other: '其他',
};

const ROLE_SUGGEST = ['主角', '配角', '反派', '恋人', '导师', '群像'];

const TEMPLATES: { key: string; label: string; role: string; fields: string[] }[] = [
  { key: 'protagonist', label: '主角', role: '主角', fields: ['外貌', '性格', '欲望', '恐惧', '人物弧光', '秘密', '说话方式'] },
  { key: 'support', label: '配角', role: '配角', fields: ['身份', '与主角关系', '功能', '外貌', '说话方式'] },
  { key: 'villain', label: '反派', role: '反派', fields: ['动机', '手段', '底线', '与主角关系', '人物弧光'] },
  { key: 'lover', label: '恋人', role: '恋人', fields: ['与谁', '关系阶段', '阻碍', '秘密'] },
  { key: 'mentor', label: '导师', role: '导师', fields: ['能力', '代价', '与主角关系', '退场方式'] },
];

const PROFILE_FIELDS: { key: keyof CharacterProfile; label: string; multiline?: boolean; placeholder?: string }[] = [
  { key: 'identity', label: '身份', placeholder: '例如：边城守将之女' },
  { key: 'age', label: '年龄', placeholder: '例如：十九' },
  { key: 'appearance', label: '外貌', multiline: true, placeholder: '身形、衣着、标记性的细节' },
  { key: 'personality', label: '性格', multiline: true, placeholder: '用两三个矛盾点概括' },
  { key: 'desire', label: '欲望 / 目标', multiline: true, placeholder: '她真正想要的是什么' },
  { key: 'fear', label: '恐惧', multiline: true, placeholder: '她最怕失去什么' },
  { key: 'arc', label: '人物弧光', multiline: true, placeholder: '从哪来，到哪去' },
  { key: 'secret', label: '秘密', multiline: true, placeholder: '读者与角色知道得不一样的事' },
  { key: 'speech', label: '说话方式 / 口头禅', multiline: true, placeholder: '句长、用词、习惯动作' },
  { key: 'notes', label: '其他笔记', multiline: true },
];

export function CharactersPage() {
  const { project, docs, key, markSyncing, selectDoc } = useWorkspace();
  const { ownerId } = useAuth();
  const confirm = useConfirm();
  const [list, setList] = useState<DecryptedCharacter[]>([]);
  const [relationships, setRelationships] = useState<DecryptedRelationship[]>([]);
  const [aliases, setAliases] = useState<DecryptedAlias[]>([]);
  const [aliasInput, setAliasInput] = useState('');
  const [appearance, setAppearance] = useState<AppearanceEntry | null>(null);
  const [scanning, setScanning] = useState(false);
  const [view, setView] = useState<'list' | 'table'>('list');
  const [relTarget, setRelTarget] = useState('');
  const [relLabel, setRelLabel] = useState('');
  const [relCategory, setRelCategory] = useState<RelationshipCategory>('other');
  const [expandedRel, setExpandedRel] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ name: string; profile: CharacterProfile } | null>(null);
  const timer = useRef<number | null>(null);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const selectedRef = useRef<string | null>(null);
  selectedRef.current = selectedId;

  useEffect(() => {
    let active = true;
    if (!key || !project) return;
    (async () => {
      const next = await listCharacters(key, project.id);
      if (!active) return;
      setList(next);
      setSelectedId((prev) => prev ?? next[0]?.id ?? null);
    })();
    return () => {
      active = false;
    };
  }, [key, project]);

  useEffect(() => {
    const item = list.find((row) => row.id === selectedId);
    setDraft(item ? { name: item.name, profile: { ...item.profile } } : null);
    setRelTarget('');
    setRelLabel('');
    setAppearance(null);
  }, [selectedId, list]);

  useEffect(() => {
    let active = true;
    if (!key || !selectedId) {
      setAliases([]);
      return;
    }
    (async () => {
      const next = await listCharacterAliases(key, selectedId);
      if (active) setAliases(next);
    })();
    return () => {
      active = false;
    };
  }, [key, selectedId]);

  async function addAlias() {
    if (!key || !project || !selectedId || !aliasInput.trim()) return;
    const created = await createCharacterAlias(key, {
      projectId: project.id,
      ownerId,
      characterId: selectedId,
      alias: aliasInput.trim(),
    });
    setAliases((prev) => [...prev, created]);
    setAliasInput('');
    markSyncing();
  }

  async function removeAlias(id: string) {
    await deleteCharacterAlias(id);
    setAliases((prev) => prev.filter((row) => row.id !== id));
    markSyncing();
  }

  async function scanAppearance() {
    if (!key || !project || !selectedId) return;
    setScanning(true);
    try {
      const strip = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
      const docTexts: { id: string; title: string; text: string }[] = [];
      for (const doc of docs) {
        if (doc.type === 'part') continue;
        const loaded = await loadDocument(key, doc.id);
        docTexts.push({ id: doc.id, title: doc.title, text: strip(loaded?.content ?? '') });
      }
      const projectAliases = await listProjectAliases(key, project.id);
      const characters = list.map((row) => ({
        id: row.id,
        name: row.name,
        aliases: projectAliases.filter((alias) => alias.characterId === row.id).map((alias) => alias.alias),
      }));
      const index = buildAppearanceIndex(docTexts, characters);
      setAppearance(index.get(selectedId) ?? { count: 0, firstDocumentId: null, firstTitle: '', perDocument: [] });
    } finally {
      setScanning(false);
    }
  }

  useEffect(() => {
    let active = true;
    if (!key || !project) return;
    (async () => {
      const next = await listRelationships(key, project.id);
      if (active) setRelationships(next);
    })();
    return () => {
      active = false;
    };
  }, [key, project]);

  async function addRelationship() {
    if (!key || !project || !selectedId || !relTarget || !relLabel.trim()) return;
    const created = await createRelationship(key, {
      projectId: project.id,
      ownerId,
      fromCharacterId: selectedId,
      toCharacterId: relTarget,
      label: relLabel.trim(),
      category: relCategory,
    });
    setRelationships((prev) => [...prev, created]);
    setRelTarget('');
    setRelLabel('');
    markSyncing();
  }

  async function removeRelationship(id: string) {
    await deleteRelationship(id);
    setRelationships((prev) => prev.filter((row) => row.id !== id));
    markSyncing();
  }

  async function patchRel(rel: DecryptedRelationship, patchValue: { metrics?: RelationshipMetrics; notes?: string }) {
    if (!key) return;
    await updateRelationship(key, rel.id, patchValue);
    setRelationships((prev) =>
      prev.map((row) =>
        row.id === rel.id
          ? {
              ...row,
              metrics: { ...row.metrics, ...(patchValue.metrics ?? {}) },
              notes: patchValue.notes !== undefined ? patchValue.notes : row.notes,
            }
          : row,
      ),
    );
    markSyncing();
  }

  function scheduleSave() {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      void flushProfile();
    }, 500);
  }

  // 切换角色或离开页面前，把还在防抖窗口里的修改立即保存
  async function flushProfile() {
    if (timer.current) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
    const current = draftRef.current;
    const id = selectedRef.current;
    if (!key || !current || !id) return;
    await updateCharacter(key, id, current);
    setList((prev) => prev.map((row) => (row.id === id ? { ...row, name: current.name, profile: current.profile } : row)));
    markSyncing();
  }

  const flushRef = useRef(flushProfile);
  flushRef.current = flushProfile;

  useEffect(() => {
    return () => {
      void flushRef.current();
    };
  }, []);

  function patchProfile(patch: Partial<CharacterProfile>) {
    setDraft((prev) => (prev ? { ...prev, profile: { ...prev.profile, ...patch } } : prev));
    scheduleSave();
  }

  function patchName(name: string) {
    setDraft((prev) => (prev ? { ...prev, name } : prev));
    scheduleSave();
  }

  function applyTemplate(key: string) {
    const template = TEMPLATES.find((item) => item.key === key);
    if (!template) return;
    setDraft((prev) => {
      if (!prev) return prev;
      const existing = prev.profile.custom ?? [];
      const custom = template.fields.map(
        (label) => existing.find((field) => field.label === label) ?? { label, value: '' },
      );
      return { ...prev, profile: { ...prev.profile, role: template.role, template: template.label, custom } };
    });
    scheduleSave();
  }

  function patchCustom(index: number, value: string) {
    setDraft((prev) => {
      if (!prev) return prev;
      const custom = (prev.profile.custom ?? []).map((field, i) => (i === index ? { ...field, value } : field));
      return { ...prev, profile: { ...prev.profile, custom } };
    });
    scheduleSave();
  }

  function addCustomField() {
    const label = window.prompt('新字段名称');
    if (!label || !label.trim()) return;
    setDraft((prev) =>
      prev
        ? { ...prev, profile: { ...prev.profile, custom: [...(prev.profile.custom ?? []), { label: label.trim(), value: '' }] } }
        : prev,
    );
    scheduleSave();
  }

  function removeCustomField(index: number) {
    setDraft((prev) =>
      prev
        ? { ...prev, profile: { ...prev.profile, custom: (prev.profile.custom ?? []).filter((_, i) => i !== index) } }
        : prev,
    );
    scheduleSave();
  }

  async function addCharacter() {
    if (!key || !project) return;
    await flushProfile();
    const created = await createCharacter(key, {
      projectId: project.id,
      ownerId,
      name: `新角色 ${list.length + 1}`,
      sortOrder: list.length,
    });
    setList((prev) => [...prev, created]);
    setSelectedId(created.id);
    markSyncing();
  }

  async function removeCharacter(id: string) {
    if (!(await confirm({ title: '删除这个角色？', confirmLabel: '删除', danger: true }))) return;
    if (selectedRef.current === id) {
      if (timer.current) {
        window.clearTimeout(timer.current);
        timer.current = null;
      }
      draftRef.current = null;
    }
    await deleteCharacter(id);
    setList((prev) => {
      const next = prev.filter((row) => row.id !== id);
      if (selectedId === id) setSelectedId(next[0]?.id ?? null);
      return next;
    });
    markSyncing();
  }

  const role = draft?.profile.role ?? '';
  const relsForSelected = selectedId
    ? relationships.filter((row) => row.fromCharacterId === selectedId || row.toCharacterId === selectedId)
    : [];
  const nameOf = (id: string) => list.find((row) => row.id === id)?.name ?? '未知角色';
  const otherCharacters = list.filter((row) => row.id !== selectedId);

  const content = (() => {
    if (!list.length) {
      return (
        <EmptyState
          icon={<UserRound size={20} />}
          title="还没有角色"
          hint="先把主要人物建起来。姓名、身份、欲望与恐惧都会加密保存在本机，只有你能读到。"
          action={
            <button className="btn btn-primary" onClick={() => void addCharacter()}>
              <Plus size={15} /> 新建角色
            </button>
          }
        />
      );
    }
    if (view === 'table') {
      return (
        <div className="overflow-x-auto rounded-lg border border-line bg-white">
          <table className="w-full text-left text-[12px]">
            <thead className="border-b border-line text-[10px] uppercase tracking-wider text-faint">
              <tr>
                <th className="px-3 py-2 font-medium">姓名</th>
                <th className="px-3 py-2 font-medium">角色</th>
                <th className="px-3 py-2 font-medium">身份</th>
                <th className="px-3 py-2 font-medium">模板</th>
                <th className="px-3 py-2 font-medium">标签</th>
                <th className="px-3 py-2 font-medium">更新时间</th>
              </tr>
            </thead>
            <tbody>
              {list.map((item) => (
                <tr
                  key={item.id}
                  onClick={() => {
                    if (item.id !== selectedId) void flushProfile();
                    setSelectedId(item.id);
                    setView('list');
                  }}
                  className="cursor-pointer border-b border-line last:border-0 hover:bg-[#f7f6f3]"
                >
                  <td className="px-3 py-2 text-ink">{item.name}</td>
                  <td className="px-3 py-2 text-muted">{item.profile.role || '—'}</td>
                  <td className="px-3 py-2 text-muted">{item.profile.identity || '—'}</td>
                  <td className="px-3 py-2 text-muted">{item.profile.template || '—'}</td>
                  <td className="px-3 py-2 text-muted">{(item.profile.tags ?? []).join('、') || '—'}</td>
                  <td className="px-3 py-2 text-faint">{new Date(item.updatedAt).toLocaleDateString('zh-CN')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }

    return (
      <div className="flex flex-col gap-4 md:flex-row md:gap-5">
        <div className="flex gap-1 overflow-x-auto pb-1 md:w-[190px] md:shrink-0 md:flex-col md:space-y-1 md:overflow-visible md:pb-0">
          {list.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                if (item.id === selectedId) return;
                void flushProfile();
                setSelectedId(item.id);
              }}
              className={clsx(
                'flex shrink-0 items-center gap-2 rounded-md px-2.5 py-2 text-left text-[13px] transition-colors md:w-full',
                selectedId === item.id ? 'bg-[#ece9e3] font-medium text-ink' : 'text-muted hover:bg-[#f2f0ec]',
              )}
            >
              <UserRound size={13} className="shrink-0 text-[#8a8378]" />
              <span className="min-w-0 truncate whitespace-nowrap md:flex-1">{item.name}</span>
              {item.profile.role && <span className="hidden shrink-0 text-[10px] text-faint md:inline">{item.profile.role}</span>}
            </button>
          ))}
        </div>

        <div className="min-w-0 flex-1 rounded-lg border border-line bg-white p-5">
          {draft && (
            <>
              <div className="mb-4 flex items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#f2f0ec] font-serif text-[17px] text-ink">
                  {draft.name.slice(0, 1) || '?'}
                </div>
                <div className="min-w-0 flex-1">
                  <input
                    className="w-full bg-transparent font-serif text-[21px] font-semibold text-ink outline-none placeholder:text-faint"
                    placeholder="角色姓名"
                    value={draft.name}
                    onChange={(event) => patchName(event.target.value)}
                  />
                  <div className="mt-1 flex items-center gap-2">
                    {ROLE_SUGGEST.map((option) => (
                      <button
                        key={option}
                        type="button"
                        onClick={() => patchProfile({ role: role === option ? '' : option })}
                        className={clsx(
                          'rounded-full border px-2 py-0.5 text-[10px] transition-colors',
                          role === option
                            ? 'border-transparent bg-ink text-white'
                            : 'border-line text-faint hover:text-muted',
                        )}
                      >
                        {option}
                      </button>
                    ))}
                  </div>
                  <div className="mt-1.5 flex items-center gap-1.5 text-[10px] text-faint">
                    <span>模板</span>
                    <Select
                      size="sm"
                      className="w-[110px]"
                      value={draft.profile.template ?? ''}
                      options={[
                        { value: '', label: '选择模板' },
                        ...TEMPLATES.map((template) => ({ value: template.key, label: template.label })),
                      ]}
                      onChange={(value) => applyTemplate(value)}
                    />
                    {draft.profile.template && <span>已套用：{draft.profile.template}</span>}
                  </div>
                </div>
                <Tooltip label="删除角色">
                  <button
                    type="button"
                    aria-label="删除角色"
                    className="rounded p-1.5 text-[#9a9188] hover:bg-black/5 hover:text-danger"
                    onClick={() => void removeCharacter(draft ? (selectedId as string) : '')}
                  >
                    <Trash2 size={14} />
                  </button>
                </Tooltip>
              </div>

              <div className="grid grid-cols-1 gap-x-5 md:grid-cols-2">
                {PROFILE_FIELDS.map((field) => (
                  <div key={field.key} className={clsx(field.multiline && 'md:col-span-2')}>
                    <FieldRow label={field.label}>
                      {field.multiline ? (
                        <textarea
                          className="input min-h-[58px] resize-y py-2 text-[12px] leading-5"
                          placeholder={field.placeholder}
                          value={(draft.profile[field.key] as string) ?? ''}
                          onChange={(event) => patchProfile({ [field.key]: event.target.value } as Partial<CharacterProfile>)}
                        />
                      ) : (
                        <input
                          className="input h-8 py-0 text-[12px]"
                          placeholder={field.placeholder}
                          value={(draft.profile[field.key] as string) ?? ''}
                          onChange={(event) => patchProfile({ [field.key]: event.target.value } as Partial<CharacterProfile>)}
                        />
                      )}
                    </FieldRow>
                  </div>
                ))}
              </div>

              <div className="mt-5 border-t border-line pt-4">
                <div className="mb-2 flex items-center justify-between">
                  <span className="field-label mb-0">自定义字段</span>
                  <button
                    type="button"
                    className="rounded px-1.5 py-0.5 text-[10px] text-muted hover:bg-black/5"
                    onClick={addCustomField}
                  >
                    + 添加字段
                  </button>
                </div>
                {(draft.profile.custom ?? []).length ? (
                  <div className="space-y-1.5">
                    {(draft.profile.custom ?? []).map((field, index) => (
                      <div key={`${field.label}-${index}`} className="flex items-center gap-1.5">
                        <span className="w-[88px] shrink-0 truncate text-[11px] text-faint">{field.label}</span>
                        <input
                          className="input h-7 min-w-0 flex-1 py-0 text-[11px]"
                          value={field.value}
                          onChange={(event) => patchCustom(index, event.target.value)}
                        />
                        <button
                          type="button"
                          className="shrink-0 rounded p-0.5 text-[#9a9188] hover:bg-black/5 hover:text-danger"
                          onClick={() => removeCustomField(index)}
                        >
                          <X size={11} />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-faint">套用模板或手动添加字段，例如「口头禅」「退场方式」。</p>
                )}
              </div>

              <div className="mt-5 border-t border-line pt-4">
                <div className="field-label">别名</div>
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {aliases.length ? (
                    aliases.map((alias) => (
                      <span key={alias.id} className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-2 py-0.5 text-[11px] text-muted">
                        {alias.alias}
                        <button type="button" className="text-faint hover:text-danger" onClick={() => void removeAlias(alias.id)}>
                          <X size={9} />
                        </button>
                      </span>
                    ))
                  ) : (
                    <span className="text-[11px] text-faint">还没有别名。别名会参与出场统计。</span>
                  )}
                </div>
                <div className="flex gap-1.5">
                  <input
                    className="input h-7 min-w-[120px] flex-1 py-0 text-[11px]"
                    placeholder="添加别名，如小名、称号"
                    value={aliasInput}
                    onChange={(event) => setAliasInput(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') void addAlias();
                    }}
                  />
                  <button className="btn h-7 px-2 text-[11px]" disabled={!aliasInput.trim()} onClick={() => void addAlias()}>
                    添加
                  </button>
                </div>
              </div>

              <div className="mt-5 border-t border-line pt-4">
                <div className="mb-2 flex items-center justify-between">
                  <span className="field-label mb-0">出场</span>
                  <button
                    type="button"
                    className="rounded px-1.5 py-0.5 text-[10px] text-muted hover:bg-black/5"
                    onClick={() => void scanAppearance()}
                  >
                    {scanning ? '扫描中…' : '扫描出场'}
                  </button>
                </div>
                {appearance ? (
                  appearance.count > 0 ? (
                    <div className="space-y-1">
                      <div className="text-[10px] text-faint">
                        共提及 {appearance.count} 次，首次出现在「{appearance.firstTitle}」
                      </div>
                      {appearance.perDocument.slice(0, 8).map((hit) => (
                        <button
                          key={hit.documentId}
                          type="button"
                          onClick={() => selectDoc(hit.documentId)}
                          className="flex w-full items-center justify-between rounded-md border border-line bg-[#fbfaf8] px-2.5 py-1.5 text-left text-[11px] hover:border-line-strong"
                        >
                          <span className="truncate text-ink">{hit.title}</span>
                          <span className="shrink-0 text-faint">{hit.count} 次</span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[11px] text-faint">正文里还没有出现这个名字或别名。</p>
                  )
                ) : (
                  <p className="text-[11px] text-faint">点「扫描出场」统计这个角色在正文中出现的章节。扫描只在本机进行。</p>
                )}
              </div>

              <div className="mt-5 border-t border-line pt-4">
                <div className="field-label">关系</div>
                {relsForSelected.length ? (
                  <div className="mb-2 space-y-1">
                    {relsForSelected.map((rel) => {
                      const outgoing = rel.fromCharacterId === selectedId;
                      const other = nameOf(outgoing ? rel.toCharacterId : rel.fromCharacterId);
                      return (
                        <div key={rel.id} className="rounded-md border border-line bg-[#fbfaf8]">
                          <div className="flex items-center gap-2 px-2.5 py-1.5 text-[12px]">
                            <span className="text-faint">{outgoing ? '→' : '←'}</span>
                            <button
                              type="button"
                              className="min-w-0 flex-1 truncate text-left text-ink"
                              onClick={() => setExpandedRel(expandedRel === rel.id ? null : rel.id)}
                            >
                              <span className="font-medium">{rel.label}</span>
                              <span className="text-muted"> · {other}</span>
                            </button>
                            <span className="shrink-0 text-[10px] text-faint">{CATEGORY_LABEL[rel.category]}</span>
                            <Tooltip label="编辑关系">
                              <button
                                type="button"
                                aria-label="编辑关系"
                                className="rounded p-0.5 text-[#8a8378] hover:bg-black/5"
                                onClick={() => setExpandedRel(expandedRel === rel.id ? null : rel.id)}
                              >
                                <ChevronDown size={11} />
                              </button>
                            </Tooltip>
                            <Tooltip label="删除关系">
                              <button
                                type="button"
                                aria-label="删除关系"
                                className="rounded p-0.5 text-[#9a9188] hover:bg-black/5 hover:text-danger"
                                onClick={() => void removeRelationship(rel.id)}
                              >
                                <Trash2 size={11} />
                              </button>
                            </Tooltip>
                          </div>
                          {expandedRel === rel.id && (
                            <div className="space-y-1.5 border-t border-line px-2.5 py-2">
                              <div className="flex items-center gap-2 text-[10px] text-faint">
                                <label className="w-12 shrink-0">亲密度</label>
                                <input
                                  type="number"
                                  min={0}
                                  max={100}
                                  className="input h-7 w-16 py-0 text-[11px]"
                                  defaultValue={rel.metrics.intimacy ?? 0}
                                  onBlur={(event) => void patchRel(rel, { metrics: { ...rel.metrics, intimacy: Number(event.target.value) } })}
                                />
                                <label className="ml-2 w-12 shrink-0">冲突度</label>
                                <input
                                  type="number"
                                  min={0}
                                  max={100}
                                  className="input h-7 w-16 py-0 text-[11px]"
                                  defaultValue={rel.metrics.conflict ?? 0}
                                  onBlur={(event) => void patchRel(rel, { metrics: { ...rel.metrics, conflict: Number(event.target.value) } })}
                                />
                              </div>
                              <input
                                className="input h-7 w-full py-0 text-[11px]"
                                placeholder="备注：阶段、秘密、转折…"
                                defaultValue={rel.notes}
                                onBlur={(event) => void patchRel(rel, { notes: event.target.value })}
                              />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="mb-2 text-[11px] text-faint">还没有人物关系。</p>
                )}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-faint">与</span>
                  <Select
                    size="sm"
                    className="min-w-[120px]"
                    value={relTarget}
                    options={[
                      { value: '', label: '选择角色' },
                      ...otherCharacters.map((row) => ({ value: row.id, label: row.name })),
                    ]}
                    onChange={(value) => setRelTarget(value)}
                  />
                  <input
                    className="input h-7 w-[92px] py-0 text-[11px]"
                    placeholder="关系，如宿敌"
                    value={relLabel}
                    onChange={(event) => setRelLabel(event.target.value)}
                  />
                  <Select
                    size="sm"
                    className="min-w-[100px]"
                    value={relCategory}
                    options={(Object.keys(CATEGORY_LABEL) as RelationshipCategory[]).map((key) => ({
                      value: key,
                      label: CATEGORY_LABEL[key],
                    }))}
                    onChange={(value) => setRelCategory(value as RelationshipCategory)}
                  />
                  <button
                    type="button"
                    className="btn h-7 px-2 text-[11px]"
                    disabled={!relTarget || !relLabel.trim()}
                    onClick={() => void addRelationship()}
                  >
                    添加
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    );
  })();

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-canvas">
      <ModuleHeader
        title="人物"
        subtitle={project ? `${project.title} · 已加密角色档案` : undefined}
        actions={
          <>
            <div className="flex overflow-hidden rounded-md border border-line">
              <Tooltip label="列表视图">
                <button
                  type="button"
                  aria-label="列表视图"
                  className={clsx('flex h-7 w-7 items-center justify-center', view === 'list' ? 'bg-ink text-white' : 'text-muted')}
                  onClick={() => setView('list')}
                >
                  <List size={13} />
                </button>
              </Tooltip>
              <Tooltip label="表格视图">
                <button
                  type="button"
                  aria-label="表格视图"
                  className={clsx('flex h-7 w-7 items-center justify-center', view === 'table' ? 'bg-ink text-white' : 'text-muted')}
                  onClick={() => setView('table')}
                >
                  <Table2 size={13} />
                </button>
              </Tooltip>
            </div>
            <EncryptedTag />
            <button className="btn" onClick={() => void addCharacter()}>
              <Plus size={14} /> 新建角色
            </button>
          </>
        }
      />
      <ModuleBody>{content}</ModuleBody>
    </div>
  );
}
