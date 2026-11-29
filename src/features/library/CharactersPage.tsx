import { useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { Plus, Trash2, UserRound } from 'lucide-react';
import { useWorkspace } from '@/features/workspace/WorkspaceContext';
import { useAuth } from '@/features/auth/AuthContext';
import {
  createCharacter,
  deleteCharacter,
  listCharacters,
  updateCharacter,
  type CharacterProfile,
  type DecryptedCharacter,
} from '@/lib/db/library';
import { EmptyState, EncryptedTag, ModuleBody, ModuleHeader, FieldRow } from '@/features/library/LibraryUI';

const ROLE_SUGGEST = ['主角', '配角', '反派', '恋人', '导师', '群像'];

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
  const { project, key, markSyncing } = useWorkspace();
  const { ownerId } = useAuth();
  const [list, setList] = useState<DecryptedCharacter[]>([]);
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
  }, [selectedId, list]);

  function scheduleSave() {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(async () => {
      const current = draftRef.current;
      const id = selectedRef.current;
      if (!key || !current || !id) return;
      await updateCharacter(key, id, current);
      setList((prev) => prev.map((row) => (row.id === id ? { ...row, name: current.name, profile: current.profile } : row)));
      markSyncing();
    }, 500);
  }

  function patchProfile(patch: Partial<CharacterProfile>) {
    setDraft((prev) => (prev ? { ...prev, profile: { ...prev.profile, ...patch } } : prev));
    scheduleSave();
  }

  function patchName(name: string) {
    setDraft((prev) => (prev ? { ...prev, name } : prev));
    scheduleSave();
  }

  async function addCharacter() {
    if (!key || !project) return;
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
    if (!window.confirm('删除这个角色？')) return;
    await deleteCharacter(id);
    setList((prev) => {
      const next = prev.filter((row) => row.id !== id);
      if (selectedId === id) setSelectedId(next[0]?.id ?? null);
      return next;
    });
    markSyncing();
  }

  const role = draft?.profile.role ?? '';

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
    return (
      <div className="flex gap-5">
        <div className="w-[190px] shrink-0 space-y-1">
          {list.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSelectedId(item.id)}
              className={clsx(
                'flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-[13px] transition-colors',
                selectedId === item.id ? 'bg-[#ece9e3] font-medium text-ink' : 'text-muted hover:bg-[#f2f0ec]',
              )}
            >
              <UserRound size={13} className="shrink-0 text-[#8a8378]" />
              <span className="min-w-0 flex-1 truncate">{item.name}</span>
              {item.profile.role && <span className="shrink-0 text-[10px] text-faint">{item.profile.role}</span>}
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
                </div>
                <button
                  type="button"
                  title="删除角色"
                  className="rounded p-1.5 text-[#9a9188] hover:bg-black/5 hover:text-danger"
                  onClick={() => void removeCharacter(draft ? (selectedId as string) : '')}
                >
                  <Trash2 size={14} />
                </button>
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
