import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import clsx from 'clsx';
import { ArrowRight, BookOpen, Check, Lightbulb, ListChecks, Target, Trash2, Wrench, Anchor } from 'lucide-react';
import { useWorkspace } from '@/features/workspace/WorkspaceContext';
import { useAuth } from '@/features/auth/AuthContext';
import {
  getActivePlan,
  getTodayLog,
  listAnnotations,
  listForeshadows,
  listInspirations,
  listWritingLogs,
  savePlan,
  todayKey,
  type DecryptedInspiration,
  type DecryptedPlan,
} from '@/lib/db/library';
import type { LocalWritingLog } from '@/lib/db';
import {
  createPlanItem,
  deletePlanItem,
  listPlanItems,
  updatePlanItem,
  type DecryptedPlanItem,
} from '@/lib/db/extras';
import { ModuleBody, ModuleHeader } from '@/features/library/LibraryUI';
import { DateField } from '@/components/ui/DateField';
import { Tooltip } from '@/components/ui/Tooltip';

function StatCard({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg border border-line bg-white px-4 py-3">
      <div className="text-[11px] text-faint">{label}</div>
      <div className="mt-1 font-serif text-[24px] leading-none text-ink">{value}</div>
      {hint && <div className="mt-1.5 text-[10px] text-faint">{hint}</div>}
    </div>
  );
}

function streakOf(logs: LocalWritingLog[]): number {
  const days = new Set(logs.filter((row) => row.words_added > 0).map((row) => row.log_date));
  let streak = 0;
  const cursor = new Date();
  for (let i = 0; i < 400; i += 1) {
    const key = todayKey(cursor);
    if (days.has(key)) {
      streak += 1;
    } else if (i > 0) {
      break;
    }
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export function TodayPage() {
  const { project, docs, key, ideasCryptoKey, totalWords, selectDoc, markSyncing } = useWorkspace();
  const { ownerId } = useAuth();
  const navigate = useNavigate();
  const [plan, setPlan] = useState<DecryptedPlan | null>(null);
  const [logs, setLogs] = useState<LocalWritingLog[]>([]);
  const [todayWords, setTodayWords] = useState(0);
  const [patchCount, setPatchCount] = useState(0);
  const [foreshadowCount, setForeshadowCount] = useState(0);
  const [ideas, setIdeas] = useState<DecryptedInspiration[]>([]);
  const [dailyDraft, setDailyDraft] = useState('');
  const [totalDraft, setTotalDraft] = useState('');
  const [items, setItems] = useState<DecryptedPlanItem[]>([]);
  const [itemTitle, setItemTitle] = useState('');
  const [itemTarget, setItemTarget] = useState('');
  const [itemDue, setItemDue] = useState('');
  const [notifyOn, setNotifyOn] = useState(() => localStorage.getItem('wen.notify') === '1');

  useEffect(() => {
    let active = true;
    if (!key || !project) return;
    (async () => {
      const [nextPlan, log, annotations, foreshadows, history, planItems] = await Promise.all([
        getActivePlan(key, project.id),
        getTodayLog(project.id),
        listAnnotations(key, project.id),
        listForeshadows(key, project.id),
        listWritingLogs(project.id, 84),
        listPlanItems(key, project.id),
      ]);
      if (!active) return;
      setPlan(nextPlan);
      setTodayWords(log?.words_added ?? 0);
      setPatchCount(annotations.filter((row) => row.kind === 'patch' && row.status === 'open').length);
      setForeshadowCount(foreshadows.filter((row) => row.status === 'planted').length);
      setLogs(history);
      setItems(planItems);
      setDailyDraft(nextPlan?.dailyTarget ? String(nextPlan.dailyTarget) : '');
      setTotalDraft(nextPlan?.totalTarget ? String(nextPlan.totalTarget) : '');
    })();
    return () => {
      active = false;
    };
  }, [key, project]);

  useEffect(() => {
    let active = true;
    if (!ideasCryptoKey) return;
    (async () => {
      const next = await listInspirations(ideasCryptoKey, ownerId);
      if (active) setIdeas(next.filter((row) => row.status === 'active').slice(0, 4));
    })();
    return () => {
      active = false;
    };
  }, [ideasCryptoKey, ownerId]);

  const nextScene = useMemo(() => {
    const scenes = docs.filter((doc) => doc.type === 'scene');
    return scenes.find((doc) => doc.wordCount === 0) ?? scenes[scenes.length - 1] ?? null;
  }, [docs]);

  const dailyTarget = plan?.dailyTarget ?? 0;
  const progress = dailyTarget > 0 ? Math.min(100, Math.round((todayWords / dailyTarget) * 100)) : 0;
  const streak = streakOf(logs);

  useEffect(() => {
    if (!notifyOn || typeof Notification === 'undefined') return;
    const check = () => {
      if (dailyTarget <= 0 || todayWords >= dailyTarget) return;
      if (new Date().getHours() < 20) return;
      const key = `wen.notify.${todayKey()}`;
      if (localStorage.getItem(key) === '1') return;
      try {
        new Notification('今天的写作还没完成', { body: `还差 ${dailyTarget - todayWords} 字` });
        localStorage.setItem(key, '1');
      } catch {
        /* ignore */
      }
    };
    const timer = window.setInterval(check, 60 * 60 * 1000);
    check();
    return () => window.clearInterval(timer);
  }, [notifyOn, dailyTarget, todayWords]);

  async function toggleNotify() {
    if (notifyOn) {
      localStorage.removeItem('wen.notify');
      setNotifyOn(false);
      return;
    }
    if (typeof Notification === 'undefined') {
      window.alert('当前浏览器不支持通知');
      return;
    }
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      window.alert('未获得通知权限，可在浏览器设置里允许');
      return;
    }
    localStorage.setItem('wen.notify', '1');
    setNotifyOn(true);
    try {
      new Notification('闻语 · 提醒已开启', { body: '每天 20:00 后若未达日目标，会提醒你一次。' });
    } catch {
      /* ignore */
    }
  }

  async function saveTargets() {
    if (!key || !project) return;
    const daily = dailyDraft.trim() ? Number(dailyDraft) : null;
    const total = totalDraft.trim() ? Number(totalDraft) : null;
    const saved = await savePlan(key, {
      projectId: project.id,
      ownerId,
      dailyTarget: Number.isFinite(daily) ? daily : null,
      totalTarget: Number.isFinite(total) ? total : null,
    });
    setPlan(saved);
    markSyncing();
  }

  async function addItem() {
    if (!key || !project || !itemTitle.trim()) return;
    let currentPlan = plan;
    if (!currentPlan) {
      currentPlan = await savePlan(key, {
        projectId: project.id,
        ownerId,
        dailyTarget: dailyDraft.trim() ? Number(dailyDraft) : null,
        totalTarget: totalDraft.trim() ? Number(totalDraft) : null,
      });
      setPlan(currentPlan);
    }
    const created = await createPlanItem(key, {
      planId: currentPlan.id,
      projectId: project.id,
      ownerId,
      title: itemTitle.trim(),
      targetWords: itemTarget.trim() ? Number(itemTarget) : null,
      dueDate: itemDue || null,
      sortOrder: items.length,
    });
    setItems((prev) => [...prev, created]);
    setItemTitle('');
    setItemTarget('');
    setItemDue('');
    markSyncing();
  }

  async function toggleItem(item: DecryptedPlanItem) {
    const status = item.status === 'done' ? 'planned' : 'done';
    await updatePlanItem(item.id, { status });
    setItems((prev) => prev.map((row) => (row.id === item.id ? { ...row, status } : row)));
    markSyncing();
  }

  async function removeItem(id: string) {
    await deletePlanItem(id);
    setItems((prev) => prev.filter((row) => row.id !== id));
    markSyncing();
  }

  const heatmap = useMemo(() => {
    const wordsByDate = new Map(logs.map((row) => [row.log_date, row.words_added]));
    const today = new Date();
    const start = new Date(today);
    start.setDate(today.getDate() - today.getDay() - 11 * 7);
    const cells: { date: string; words: number; future: boolean }[] = [];
    for (let i = 0; i < 84; i += 1) {
      const day = new Date(start);
      day.setDate(start.getDate() + i);
      const key = todayKey(day);
      cells.push({ date: key, words: wordsByDate.get(key) ?? 0, future: day > today });
    }
    return cells;
  }, [logs]);

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-canvas">
      <ModuleHeader title="今日" subtitle={project ? `${project.title} · 今天写什么` : undefined} />
      <ModuleBody>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <StatCard label="今日已写" value={todayWords.toLocaleString('zh-CN')} hint={dailyTarget ? `日目标 ${dailyTarget}` : '未设日目标'} />
          <StatCard label="全书字数" value={totalWords.toLocaleString('zh-CN')} hint={plan?.totalTarget ? `总目标 ${plan.totalTarget.toLocaleString('zh-CN')}` : '未设总目标'} />
          <StatCard label="连续写作" value={`${streak} 天`} hint="按每日有字计算" />
          <StatCard label="待处理" value={`${patchCount + foreshadowCount}`} hint={`补丁 ${patchCount} · 伏笔 ${foreshadowCount}`} />
        </div>

        {dailyTarget > 0 && todayWords < dailyTarget && (
          <div className="mt-4 rounded-md border border-[#f0e2c4] bg-[#fbf3e6] px-3 py-2 text-[12px] text-[#8a6420]">
            今天还差 {(dailyTarget - todayWords).toLocaleString('zh-CN')} 字，写一点是一点。
          </div>
        )}

        <div className="mt-4 rounded-lg border border-line bg-white p-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-ink">
              <Target size={14} className="text-[#8a8378]" /> 今日进度
            </span>
            <span className="text-[11px] text-faint">
              {todayWords.toLocaleString('zh-CN')} / {dailyTarget ? dailyTarget.toLocaleString('zh-CN') : '—'}
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-[#f1efec]">
            <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${progress}%` }} />
          </div>
          <div className="mt-3 text-[11px] text-faint">
            <div className="grid grid-cols-2 gap-2">
              <label className="min-w-0">
                <span className="mb-1 block">日目标</span>
                <input
                  className="input h-9 w-full py-0 text-[12px]"
                  inputMode="numeric"
                  placeholder="例如 2000"
                  value={dailyDraft}
                  onChange={(event) => setDailyDraft(event.target.value)}
                />
              </label>
              <label className="min-w-0">
                <span className="mb-1 block">总目标</span>
                <input
                  className="input h-9 w-full py-0 text-[12px]"
                  inputMode="numeric"
                  placeholder="例如 700000"
                  value={totalDraft}
                  onChange={(event) => setTotalDraft(event.target.value)}
                />
              </label>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button className="btn h-8 px-3 text-[11px]" onClick={() => void saveTargets()}>
                保存目标
              </button>
              <button className="btn h-8 px-3 text-[11px]" onClick={() => void toggleNotify()}>
                {notifyOn ? '提醒已开启' : '开启提醒'}
              </button>
            </div>
          </div>
        </div>

        <div className="mt-4 rounded-lg border border-line bg-white p-4">
          <div className="mb-3 flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-ink">
              <ListChecks size={14} className="text-[#8a8378]" /> 写作计划项
            </span>
            <span className="text-[10px] text-faint">
              {items.filter((item) => item.status === 'done').length}/{items.length} 完成
            </span>
          </div>
          {items.length > 0 ? (
            <div className="mb-2 space-y-1">
              {items.map((item) => (
                <div key={item.id} className="flex items-center gap-2 rounded-md border border-line bg-[#fbfaf8] px-2.5 py-1.5">
                  <button
                    type="button"
                    onClick={() => void toggleItem(item)}
                    className={
                      item.status === 'done'
                        ? 'flex h-4 w-4 items-center justify-center rounded bg-[#3f7d5c] text-white'
                        : 'h-4 w-4 rounded border border-line-strong'
                    }
                  >
                    {item.status === 'done' && <Check size={10} />}
                  </button>
                  <span className={item.status === 'done' ? 'min-w-0 flex-1 truncate text-[12px] text-faint line-through' : 'min-w-0 flex-1 truncate text-[12px] text-ink'}>
                    {item.title}
                  </span>
                  {item.targetWords ? <span className="shrink-0 text-[10px] text-faint">{item.targetWords} 字</span> : null}
                  {item.dueDate ? <span className="shrink-0 text-[10px] text-faint">{item.dueDate}</span> : null}
                  <Tooltip label="删除">
                    <button
                      type="button"
                      aria-label="删除"
                      className="shrink-0 rounded p-0.5 text-[#9a9188] hover:bg-black/5 hover:text-danger"
                      onClick={() => void removeItem(item.id)}
                    >
                      <Trash2 size={11} />
                    </button>
                  </Tooltip>
                </div>
              ))}
            </div>
          ) : (
            <p className="mb-2 text-[11px] text-faint">把接下来要写的章节列成计划项，今天只做眼前这一件。</p>
          )}
          <div className="mt-2 space-y-2">
            <input
              className="input h-9 w-full py-0 text-[12px]"
              placeholder="计划项，例如：写完第二章对峙"
              value={itemTitle}
              onChange={(event) => setItemTitle(event.target.value)}
            />
            <div className="flex flex-wrap items-center gap-2">
              <input
                className="input h-9 min-w-0 flex-1 py-0 text-[12px]"
                inputMode="numeric"
                placeholder="目标字数"
                value={itemTarget}
                onChange={(event) => setItemTarget(event.target.value)}
              />
              <DateField
                className="w-[134px] shrink-0"
                value={itemDue}
                onChange={setItemDue}
                placeholder="截止日期"
              />
              <button className="btn h-9 shrink-0 px-3 text-[11px]" disabled={!itemTitle.trim()} onClick={() => void addItem()}>
                添加
              </button>
            </div>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-lg border border-line bg-white p-4">
            <div className="mb-3 inline-flex items-center gap-1.5 text-[12px] font-medium text-ink">
              <BookOpen size={14} className="text-[#8a8378]" /> 下一场
            </div>
            {nextScene ? (
              <button
                type="button"
                onClick={() => selectDoc(nextScene.id)}
                className="flex w-full items-center justify-between rounded-md border border-line px-3 py-2 text-left hover:border-line-strong"
              >
                <span className="min-w-0">
                  <span className="block truncate text-[13px] text-ink">{nextScene.title}</span>
                  <span className="text-[10px] text-faint">
                    {nextScene.wordCount > 0 ? `${nextScene.wordCount.toLocaleString('zh-CN')} 字` : '还没开始写'}
                  </span>
                </span>
                <ArrowRight size={14} className="shrink-0 text-faint" />
              </button>
            ) : (
              <p className="text-[12px] text-faint">还没有场景，先在左侧「正文」里新建。</p>
            )}

            <div className="mt-3 space-y-1.5">
              <button
                type="button"
                onClick={() => project && navigate(`/p/${project.id}/x/patches`)}
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12px] text-muted hover:bg-[#f2f0ec]"
              >
                <Wrench size={13} className="text-[#8a8378]" /> 处理补丁
                <span className="ml-auto text-faint">{patchCount}</span>
              </button>
              <button
                type="button"
                onClick={() => project && navigate(`/p/${project.id}/x/foreshadows`)}
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12px] text-muted hover:bg-[#f2f0ec]"
              >
                <Anchor size={13} className="text-[#8a8378]" /> 待回收伏笔
                <span className="ml-auto text-faint">{foreshadowCount}</span>
              </button>
            </div>
          </div>

          <div className="rounded-lg border border-line bg-white p-4">
            <div className="mb-3 inline-flex items-center gap-1.5 text-[12px] font-medium text-ink">
              <Lightbulb size={14} className="text-[#c2a45a]" /> 灵感提醒
            </div>
            {ideas.length ? (
              <div className="space-y-2">
                {ideas.map((item) => (
                  <div key={item.id} className="rounded-md border border-line px-3 py-2">
                    <div className="truncate text-[12px] text-ink">{item.title}</div>
                    {item.body && <div className="mt-0.5 line-clamp-2 text-[11px] leading-5 text-muted">{item.body}</div>}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[12px] text-faint">暂时没有未用的灵感。去「灵感堆」随手记一条。</p>
            )}
          </div>
        </div>

        {logs.length > 0 && (
          <div className="mt-4 rounded-lg border border-line bg-white p-4">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-[12px] font-medium text-ink">近 12 周写作</span>
              <span className="flex items-center gap-1 text-[9px] text-faint">
                少
                {['#f1efec', '#ddd6fd', '#b9acf5', '#8b7df0', '#5b4bd6'].map((color) => (
                  <span key={color} className="h-2.5 w-2.5 rounded-[2px]" style={{ background: color }} />
                ))}
                多
              </span>
            </div>
            <div className="grid grid-flow-col grid-rows-7 gap-[3px]">
              {heatmap.map((cell) => {
                const level =
                  cell.words <= 0 ? 0 : cell.words < 500 ? 1 : cell.words < 1500 ? 2 : cell.words < 3000 ? 3 : 4;
                const colors = ['#f1efec', '#ddd6fd', '#b9acf5', '#8b7df0', '#5b4bd6'];
                return (
                  <div
                    key={cell.date}
                    title={`${cell.date} · ${cell.words} 字`}
                    className={clsx('h-3 w-3 rounded-[2px]', cell.future && 'opacity-30')}
                    style={{ background: colors[level] }}
                  />
                );
              })}
            </div>
          </div>
        )}
      </ModuleBody>
    </div>
  );
}
