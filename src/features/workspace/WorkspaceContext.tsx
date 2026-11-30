import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useNavigate } from 'react-router-dom';
import type { DocType } from '@/lib/db';
import {
  createDocument,
  decryptDocumentTitles,
  listDocumentRows,
  listProjects,
  loadDocument,
  renameDocument,
  renameProject as renameProjectRecord,
  saveDocumentContent,
  softDeleteDocument,
  softDeleteProject,
  placeDocument,
  type DecryptedDocument,
  type DecryptedProject,
  type DocMeta,
} from '@/lib/db/repo';
import { getVersionContent, recordWritingLog, snapshotDocument } from '@/lib/db/library';
import {
  DEFAULT_METADATA_CONFIG,
  loadMetadataConfig,
  saveMetadataConfig as persistMetadataConfig,
  type MetadataConfig,
} from '@/lib/db/metadata';
import { ideasKey } from '@/lib/crypto';
import { countWords } from '@/lib/text/wordCount';
import { pullProjectDocuments, pullProjectLibrary, pullProjects, pushDirty, schedulePush } from '@/lib/sync';
import { preserveLibraryConflicts, preserveRemoteConflicts, type ConflictResult } from '@/lib/sync/conflicts';
import { useAuth } from '@/features/auth/AuthContext';
import { useVault } from '@/features/auth/VaultContext';

type SaveState = 'local' | 'saving' | 'saved' | 'syncing' | 'synced' | 'syncError' | 'error';

interface WorkspaceValue {
  project: DecryptedProject | null;
  projects: DecryptedProject[];
  docs: DecryptedDocument[];
  current: DecryptedDocument | null;
  loading: boolean;
  saveState: SaveState;
  lastSavedAt: string | null;
  totalWords: number;
  key: CryptoKey | null;
  ideasCryptoKey: CryptoKey | null;
  metadataConfig: MetadataConfig;
  saveMetadataConfig: (config: MetadataConfig) => Promise<void>;
  updateDraft: (patch: { content?: string; meta?: DocMeta }) => void;
  renameDoc: (id: string, title: string) => Promise<void>;
  addDoc: (parentId: string | null, type: DocType, options?: { openEditor?: boolean }) => Promise<string | null>;
  removeDoc: (id: string) => Promise<void>;
  moveDoc: (id: string, parentId: string | null, beforeId: string | null) => Promise<void>;
  deleteProject: (id: string) => Promise<void>;
  renameProject: (id: string, title: string) => Promise<void>;
  switchProject: (id: string) => void;
  selectDoc: (id: string) => void;
  reloadDocs: () => Promise<void>;
  ensureDocsTitles: (ids: string[]) => Promise<void>;
  markSyncing: () => void;
  docRevision: number;
  restoreDocVersion: (versionId: string) => Promise<void>;
  conflictNotice: ConflictResult | null;
  dismissConflictNotice: () => void;
  syncError: string | null;
  dismissSyncError: () => void;
  retrySync: () => void;
}

const WorkspaceContext = createContext<WorkspaceValue | null>(null);

const DEFAULT_TITLE: Record<DocType, string> = {
  part: '新的一卷',
  chapter: '新的章节',
  scene: '新的场景',
  note: '笔记',
  research: '资料',
};

/** 记住每部作品上次写到的文档，重新进入时回到原位，而不是落在第一个空场景。 */
function lastDocKey(projectId: string) {
  return `wen.last-doc.${projectId}`;
}

export function WorkspaceProvider({
  projectId,
  docId,
  enableAutoSelect = true,
  children,
}: {
  projectId: string;
  docId?: string;
  enableAutoSelect?: boolean;
  children: ReactNode;
}) {
  const { ownerId, session } = useAuth();
  const hasCloud = Boolean(session);
  const { mk, getProjectKey } = useVault();
  const navigate = useNavigate();

  const [projects, setProjects] = useState<DecryptedProject[]>([]);
  const [project, setProject] = useState<DecryptedProject | null>(null);
  const [docs, setDocs] = useState<DecryptedDocument[]>([]);
  const [current, setCurrent] = useState<DecryptedDocument | null>(null);
  const [loading, setLoading] = useState(true);
  const [saveState, setSaveState] = useState<SaveState>('local');
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [key, setKey] = useState<CryptoKey | null>(null);
  const [ideaKey, setIdeaKey] = useState<CryptoKey | null>(null);
  const [metadataConfig, setMetadataConfig] = useState<MetadataConfig>(DEFAULT_METADATA_CONFIG);
  const [docRevision, setDocRevision] = useState(0);
  const [conflictNotice, setConflictNotice] = useState<ConflictResult | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  const keyRef = useRef<CryptoKey | null>(null);
  const draftRef = useRef<{ content: string; meta: DocMeta } | null>(null);
  const docIdRef = useRef<string | null>(null);
  const timerRef = useRef<number | null>(null);
  const lastConflictCheckRef = useRef(0);
  const reloadDocsRef = useRef<(() => Promise<void>) | null>(null);
  const savedWordsRef = useRef(0);
  const savedSignatureRef = useRef<string | null>(null);
  const lastSnapshotRef = useRef<Map<string, number>>(new Map());
  const titleCacheRef = useRef<Map<string, string>>(new Map());
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;

  const ensureDocsTitles = useCallback(async (ids: string[]) => {
    const projKey = keyRef.current;
    if (!projKey) return;
    const missing = [...new Set(ids)].filter((id) => id && !titleCacheRef.current.has(id));
    if (!missing.length) return;
    const titles = await decryptDocumentTitles(projKey, missing);
    if (!titles.size) return;
    for (const [id, title] of titles) titleCacheRef.current.set(id, title);
    setDocs((prev) =>
      prev.map((doc) => (titles.has(doc.id) ? { ...doc, title: titles.get(doc.id)! } : doc)),
    );
  }, []);

  const scheduleSyncPush = useCallback(() => {
    setSaveState('syncing');
    schedulePush(
      ownerId,
      () => {
        setSaveState('synced');
        setSyncError(null);
      },
      (error) => {
        console.error('[wen] 云同步失败', error);
        setSaveState('syncError');
        setSyncError(error.message || '未知错误');
      },
    );
  }, [ownerId]);

  const flush = useCallback(async () => {
    const projKey = keyRef.current;
    const id = docIdRef.current;
    const draft = draftRef.current;
    if (!projKey || !id || !draft) return;
    const signature = `${id}:${draft.content}:${JSON.stringify(draft.meta)}`;
    if (signature === savedSignatureRef.current) {
      setSaveState((prev) => (prev === 'saving' ? (hasCloud ? 'synced' : 'saved') : prev));
      return;
    }
    setSaveState('saving');
    try {
      const result = await saveDocumentContent(projKey, { id, content: draft.content, meta: draft.meta });
      savedSignatureRef.current = signature;
      const delta = result.wordCount - savedWordsRef.current;
      savedWordsRef.current = result.wordCount;
      if (delta !== 0) {
        await recordWritingLog(projectId, ownerId, delta, result.wordCount);
      }
      setCurrent((prev) =>
        prev && prev.id === id
          ? { ...prev, content: draft.content, meta: draft.meta, wordCount: result.wordCount, updatedAt: result.updatedAt }
          : prev,
      );
      setDocs((prev) => prev.map((doc) => (doc.id === id ? { ...doc, wordCount: result.wordCount, updatedAt: result.updatedAt } : doc)));
      setLastSavedAt(result.updatedAt);
      const lastSnapshot = lastSnapshotRef.current.get(id) ?? 0;
      if (Date.now() - lastSnapshot > 5 * 60 * 1000) {
        lastSnapshotRef.current.set(id, Date.now());
        void snapshotDocument(projKey, {
          id,
          projectId,
          ownerId,
          title: titleCacheRef.current.get(id) ?? '',
          content: draft.content,
          meta: draft.meta,
          wordCount: result.wordCount,
        }).catch(() => {});
      }
      if (hasCloud) {
        setSaveState('syncing');
        // 保存前先看远端是否被另一台设备改过：有则把云端版本留成冲突副本，本地修改继续作为主文档
        const now = Date.now();
        if (now - lastConflictCheckRef.current > 90_000) {
          lastConflictCheckRef.current = now;
          try {
            const conflicts = await preserveRemoteConflicts(projKey, ownerId, projectId);
            const libraryConflicts = await preserveLibraryConflicts(projKey, ownerId, projectId);
            if (conflicts.count > 0 || libraryConflicts.count > 0) {
              setConflictNotice({
                count: conflicts.count + libraryConflicts.count,
                titles: [...conflicts.titles, ...libraryConflicts.titles],
              });
              if (conflicts.count > 0) await reloadDocsRef.current?.();
            }
          } catch {
            // 冲突检测失败不阻断正常保存
          }
        }
        scheduleSyncPush();
      } else {
        setSaveState('saved');
      }
    } catch {
      setSaveState('error');
    }
  }, [ownerId, hasCloud, projectId, scheduleSyncPush]);

  const flushRef = useRef(flush);
  flushRef.current = flush;

  const scheduleSave = useCallback(() => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      void flush();
    }, 800);
  }, [flush]);

  const updateDraft = useCallback(
    (patch: { content?: string; meta?: DocMeta }) => {
      if (!draftRef.current) return;
      const next = {
        content: patch.content ?? draftRef.current.content,
        meta: patch.meta ?? draftRef.current.meta,
      };
      draftRef.current = next;
      setSaveState('saving');
      if (patch.content !== undefined) {
        const words = countWords(patch.content);
        setCurrent((prev) => (prev ? { ...prev, wordCount: words } : prev));
        setDocs((prev) => prev.map((doc) => (doc.id === docIdRef.current ? { ...doc, wordCount: words } : doc)));
      }
      if (patch.meta !== undefined) {
        setCurrent((prev) => (prev ? { ...prev, meta: next.meta } : prev));
      }
      scheduleSave();
    },
    [scheduleSave],
  );

  const hydrateTitles = useCallback((rows: DecryptedDocument[]) => {
    const withCache = rows.map((doc) => {
      const cached = titleCacheRef.current.get(doc.id);
      return cached ? { ...doc, title: cached } : doc;
    });
    setDocs(withCache);
    // 后台按 50 个一批补齐标题，避免打开作品时阻塞在整目录解密上
    const pending = withCache.filter((doc) => !doc.title).map((doc) => doc.id);
    if (!pending.length) return;
    void (async () => {
      for (let index = 0; index < pending.length; index += 50) {
        await ensureDocsTitles(pending.slice(index, index + 50));
      }
    })();
  }, [ensureDocsTitles]);

  const reloadDocs = useCallback(async () => {
    const key = keyRef.current;
    if (!key) return;
    const list = await listDocumentRows(projectId);
    hydrateTitles(list);
  }, [projectId, hydrateTitles]);
  reloadDocsRef.current = reloadDocs;

  // 初始化项目与文档
  useEffect(() => {
    let active = true;
    setLoading(true);
    (async () => {
      try {
        const projKey = await getProjectKey(projectId);
        if (!active) return;
        keyRef.current = projKey;
        setKey(projKey);
        if (mk) {
          ideasKey(mk).then((next) => {
            if (active) setIdeaKey(next);
          });
        }

        // 先渲染本地目录，云端同步放到后台，避免每次打开都被网络卡住
        const loadLocal = async (afterSync: boolean) => {
          const [allProjects, projectRows, config] = await Promise.all([
            listProjects(mk!, ownerId),
            listDocumentRows(projectId),
            loadMetadataConfig(projKey, projectId),
          ]);
          if (!active) return;
          setProjects(allProjects);
          setProject(allProjects.find((item) => item.id === projectId) ?? null);
          setMetadataConfig(config);
          hydrateTitles(projectRows);
          localStorage.setItem('wen.last-project', projectId);
          setLoading(false);
          if (!afterSync) setSaveState(hasCloud ? 'synced' : 'local');
        };

        await loadLocal(false);

        if (hasCloud) {
          void (async () => {
            try {
              await pullProjects(ownerId);
              await pullProjectDocuments(ownerId, projectId);
              await pullProjectLibrary(ownerId, projectId);
              // 打开作品时先处理多端冲突，再补推离线修改，避免静默覆盖云端
              const conflicts = await preserveRemoteConflicts(projKey, ownerId, projectId).catch(() => null);
              const libraryConflicts = await preserveLibraryConflicts(projKey, ownerId, projectId).catch(() => null);
              const totalCount = (conflicts?.count ?? 0) + (libraryConflicts?.count ?? 0);
              if (totalCount > 0 && active) {
                setConflictNotice({
                  count: totalCount,
                  titles: [...(conflicts?.titles ?? []), ...(libraryConflicts?.titles ?? [])],
                });
              }
              // 打开作品时把上次离线/未完成的修改补推一次
              await pushDirty(ownerId);
              if (!active) return;
              await loadLocal(true);
            } catch {
              // 离线或网络异常时保持本地数据，不打断写作
              if (active) setSaveState('saved');
            }
          })();
        }
      } catch {
        if (active) {
          setLoading(false);
          setSaveState('error');
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [projectId, ownerId, hasCloud, mk, getProjectKey, hydrateTitles]);

  // 选中文档：切换前先把上一份草稿落盘，避免未到防抖间隔的修改丢失
  useEffect(() => {
    let active = true;
    const previousId = docIdRef.current;
    const flushPrevious = async () => {
      if (previousId && previousId !== docId) {
        if (timerRef.current) {
          window.clearTimeout(timerRef.current);
          timerRef.current = null;
        }
        await flushRef.current();
      }
    };

    if (!docId) {
      void flushPrevious().then(() => {
        if (!active) return;
        setCurrent(null);
        docIdRef.current = null;
        draftRef.current = null;
        savedSignatureRef.current = null;
      });
      return () => {
        active = false;
      };
    }
    const projKey = keyRef.current;
    if (!projKey) return;
    (async () => {
      await flushPrevious();
      if (!active) return;
      const loaded = await loadDocument(projKey, docId);
      if (!active || !loaded) return;
      setCurrent(loaded);
      titleCacheRef.current.set(loaded.id, loaded.title);
      setDocs((prev) => prev.map((doc) => (doc.id === loaded.id ? { ...doc, title: loaded.title } : doc)));
      docIdRef.current = loaded.id;
      draftRef.current = { content: loaded.content, meta: loaded.meta };
      savedSignatureRef.current = `${loaded.id}:${loaded.content}:${JSON.stringify(loaded.meta)}`;
      savedWordsRef.current = loaded.wordCount;
      setLastSavedAt(loaded.updatedAt);
      localStorage.setItem(lastDocKey(projectId), loaded.id);
    })();
    return () => {
      active = false;
    };
  }, [docId, loading, projectId]);

  // 没有指定文档时回到上次写到的位置；没有记录则选最近编辑过的场景
  useEffect(() => {
    if (!enableAutoSelect || loading || docId || !docs.length) return;
    const remembered = localStorage.getItem(lastDocKey(projectId));
    const rememberedDoc = remembered ? docs.find((doc) => doc.id === remembered) : undefined;
    const recentScene = docs
      .filter((doc) => doc.type === 'scene')
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
    const target = rememberedDoc ?? recentScene ?? docs[0];
    navigateRef.current(`/p/${projectId}/d/${target.id}`, { replace: true });
  }, [enableAutoSelect, loading, docId, docs, projectId]);

  // 离开页面、刷新或切到后台前落盘，避免丢失未到防抖间隔的修改
  useEffect(() => {
    const flushNow = () => {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      void flushRef.current();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushNow();
    };
    window.addEventListener('pagehide', flushNow);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flushNow);
      document.removeEventListener('visibilitychange', onVisibility);
      flushNow();
    };
  }, []);

  // 网络恢复后自动补推
  useEffect(() => {
    if (!hasCloud) return;
    const onOnline = () => {
      void pushDirty(ownerId);
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [hasCloud, ownerId]);

  // 回到前台/网络恢复时自动拉取一次，避免换设备后要手动重进作品才能看到新内容
  useEffect(() => {
    if (!hasCloud) return;
    let active = true;
    let last = Date.now();
    const refresh = async () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - last < 30_000) return;
      last = Date.now();
      try {
        await pullProjects(ownerId);
        await pullProjectDocuments(ownerId, projectId);
        await pullProjectLibrary(ownerId, projectId);
        if (active) await reloadDocs();
      } catch {
        // 离线时保持当前内容
      }
    };
    window.addEventListener('focus', refresh);
    window.addEventListener('online', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      active = false;
      window.removeEventListener('focus', refresh);
      window.removeEventListener('online', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [hasCloud, ownerId, projectId, reloadDocs]);

  const renameDoc = useCallback(
    async (id: string, title: string) => {
      const key = keyRef.current;
      if (!key || !title.trim()) return;
      await renameDocument(key, id, title.trim());
      titleCacheRef.current.set(id, title.trim());
      setDocs((prev) => prev.map((doc) => (doc.id === id ? { ...doc, title: title.trim() } : doc)));
      setCurrent((prev) => (prev && prev.id === id ? { ...prev, title: title.trim() } : prev));
      if (hasCloud) scheduleSyncPush();
    },
    [hasCloud, scheduleSyncPush],
  );

  const addDoc = useCallback(
    async (parentId: string | null, type: DocType, options?: { openEditor?: boolean }) => {
      const key = keyRef.current;
      if (!key) return null;
      const siblings = docs.filter((doc) => doc.parentId === parentId);
      const sortOrder = siblings.length ? Math.max(...siblings.map((doc) => doc.sortOrder)) + 1 : 0;
      const created = await createDocument(key, {
        projectId,
        ownerId,
        parentId,
        type,
        title: DEFAULT_TITLE[type],
        sortOrder,
      });
      titleCacheRef.current.set(created.id, created.title);
      await reloadDocs();
      if (hasCloud) scheduleSyncPush();
      if (options?.openEditor !== false) {
        navigateRef.current(`/p/${projectId}/d/${created.id}`);
      }
      return created.id;
    },
    [docs, ownerId, projectId, reloadDocs, hasCloud],
  );

  const removeDoc = useCallback(
    async (id: string) => {
      if (docIdRef.current === id) {
        if (timerRef.current) {
          window.clearTimeout(timerRef.current);
          timerRef.current = null;
        }
        draftRef.current = null;
        savedSignatureRef.current = null;
      }
      await softDeleteDocument(id);
      titleCacheRef.current.delete(id);
      if (localStorage.getItem(lastDocKey(projectId)) === id) localStorage.removeItem(lastDocKey(projectId));
      await reloadDocs();
      if (hasCloud) scheduleSyncPush();
      if (docIdRef.current === id) {
        navigateRef.current(`/p/${projectId}`, { replace: true });
      }
    },
    [ownerId, projectId, reloadDocs, hasCloud],
  );

  const moveDoc = useCallback(
    async (id: string, parentId: string | null, beforeId: string | null) => {
      const doc = docs.find((item) => item.id === id);
      if (!doc || (doc.type !== 'scene' && doc.type !== 'chapter')) return;
      const parent = parentId ? docs.find((item) => item.id === parentId) : null;
      if (parentId && !parent) return;
      if (doc.type === 'scene' && parent?.type !== 'chapter') return;
      if (doc.type === 'chapter' && parent && parent.type !== 'part') return;
      const siblings = docs
        .filter((item) => item.parentId === parentId && item.id !== id)
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((item) => item.id);
      const index = beforeId ? siblings.indexOf(beforeId) : -1;
      if (index >= 0) siblings.splice(index, 0, id);
      else siblings.push(id);
      await placeDocument(id, parentId, siblings);
      await reloadDocs();
      if (hasCloud) scheduleSyncPush();
    },
    [docs, reloadDocs, hasCloud, ownerId],
  );

  const switchProject = useCallback((id: string) => {
    localStorage.setItem('wen.last-project', id);
    navigateRef.current(`/p/${id}`);
  }, []);

  const deleteProject = useCallback(
    async (id: string) => {
      await softDeleteProject(id);
      if (hasCloud) scheduleSyncPush();
      localStorage.removeItem(lastDocKey(id));
      if (!mk) return;
      if (id !== projectId) {
        setProjects(await listProjects(mk, ownerId));
        return;
      }
      if (timerRef.current) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      draftRef.current = null;
      savedSignatureRef.current = null;
      docIdRef.current = null;
      titleCacheRef.current.clear();
      const rest = await listProjects(mk, ownerId);
      setProjects(rest);
      const next = rest[rest.length - 1];
      if (next) {
        localStorage.setItem('wen.last-project', next.id);
        navigateRef.current(`/p/${next.id}`, { replace: true });
      } else {
        localStorage.removeItem('wen.last-project');
        navigateRef.current('/', { replace: true });
      }
    },
    [hasCloud, ownerId, projectId, mk],
  );
  const renameProject = useCallback(
    async (id: string, title: string) => {
      if (!mk || !title.trim()) return;
      await renameProjectRecord(mk, id, title.trim());
      const next = title.trim();
      setProjects((prev) => prev.map((item) => (item.id === id ? { ...item, title: next } : item)));
      setProject((prev) => (prev && prev.id === id ? { ...prev, title: next } : prev));
      if (hasCloud) scheduleSyncPush();
    },
    [mk, hasCloud, ownerId],
  );

  const restoreDocVersion = useCallback(
    async (versionId: string) => {
      const projKey = keyRef.current;
      const id = docIdRef.current;
      if (!projKey || !id) return;
      const draft = draftRef.current;
      if (draft) {
        await snapshotDocument(
          projKey,
          {
            id,
            projectId,
            ownerId,
            title: titleCacheRef.current.get(id) ?? '',
            content: draft.content,
            meta: draft.meta,
            wordCount: countWords(draft.content),
          },
          '恢复前',
        ).catch(() => false);
      }
      const version = await getVersionContent(projKey, versionId);
      if (!version) return;
      const meta = (version.meta && typeof version.meta === 'object' ? version.meta : {}) as DocMeta;
      const result = await saveDocumentContent(projKey, { id, content: version.content, meta });
      draftRef.current = { content: version.content, meta };
      savedSignatureRef.current = `${id}:${version.content}:${JSON.stringify(meta)}`;
      savedWordsRef.current = result.wordCount;
      lastSnapshotRef.current.set(id, Date.now());
      setCurrent((prev) =>
        prev && prev.id === id
          ? { ...prev, content: version.content, meta, wordCount: result.wordCount, updatedAt: result.updatedAt }
          : prev,
      );
      setDocs((prev) =>
        prev.map((doc) =>
          doc.id === id ? { ...doc, wordCount: result.wordCount, updatedAt: result.updatedAt } : doc,
        ),
      );
      setLastSavedAt(result.updatedAt);
      setDocRevision((prev) => prev + 1);
      if (hasCloud) {
        scheduleSyncPush();
      } else {
        setSaveState('saved');
      }
    },
    [projectId, ownerId, hasCloud, scheduleSyncPush],
  );

  const selectDoc = useCallback((id: string) => navigateRef.current(`/p/${projectId}/d/${id}`), [projectId]);
  const dismissConflictNotice = useCallback(() => setConflictNotice(null), []);
  const dismissSyncError = useCallback(() => setSyncError(null), []);
  const markSyncing = useCallback(() => {
    if (!hasCloud) return;
    scheduleSyncPush();
  }, [hasCloud, scheduleSyncPush]);

  const saveMetadataConfig = useCallback(
    async (config: MetadataConfig) => {
      const projKey = keyRef.current;
      if (!projKey) return;
      await persistMetadataConfig(projKey, projectId, config);
      setMetadataConfig(config);
      markSyncing();
    },
    [projectId, markSyncing],
  );

  const totalWords = useMemo(() => docs.reduce((sum, doc) => sum + doc.wordCount, 0), [docs]);

  const value = useMemo<WorkspaceValue>(
    () => ({
      project,
      projects,
      docs,
      current,
      loading,
      saveState,
      lastSavedAt,
      totalWords,
      key,
      ideasCryptoKey: ideaKey,
      metadataConfig,
      saveMetadataConfig,
      updateDraft,
      renameDoc,
      addDoc,
      removeDoc,
      moveDoc,
      deleteProject,
      renameProject,
      switchProject,
      selectDoc,
      reloadDocs,
      ensureDocsTitles,
      markSyncing,
      docRevision,
      restoreDocVersion,
      conflictNotice,
      dismissConflictNotice,
      syncError,
      dismissSyncError,
      retrySync: scheduleSyncPush,
    }),
    [
      project,
      projects,
      docs,
      current,
      loading,
      saveState,
      lastSavedAt,
      totalWords,
      key,
      ideaKey,
      metadataConfig,
      saveMetadataConfig,
      updateDraft,
      renameDoc,
      addDoc,
      removeDoc,
      moveDoc,
      deleteProject,
      renameProject,
      switchProject,
      selectDoc,
      reloadDocs,
      ensureDocsTitles,
      markSyncing,
      docRevision,
      restoreDocVersion,
      conflictNotice,
      dismissConflictNotice,
      syncError,
      dismissSyncError,
      scheduleSyncPush,
    ],
  );

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace(): WorkspaceValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace 必须在 WorkspaceProvider 内使用');
  return ctx;
}
