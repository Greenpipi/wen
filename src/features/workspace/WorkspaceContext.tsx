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
  listDocuments,
  listProjects,
  loadDocument,
  renameDocument,
  saveDocumentContent,
  softDeleteDocument,
  type DecryptedDocument,
  type DecryptedProject,
  type DocMeta,
} from '@/lib/db/repo';
import { recordWritingLog, snapshotDocument } from '@/lib/db/library';
import { ideasKey } from '@/lib/crypto';
import { countWords } from '@/lib/text/wordCount';
import { pullProjectDocuments, pullProjectLibrary, pullProjects, pushDirty, schedulePush } from '@/lib/sync';
import { useAuth } from '@/features/auth/AuthContext';
import { useVault } from '@/features/auth/VaultContext';

type SaveState = 'local' | 'saving' | 'saved' | 'syncing' | 'synced' | 'error';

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
  updateDraft: (patch: { content?: string; meta?: DocMeta }) => void;
  renameDoc: (id: string, title: string) => Promise<void>;
  addDoc: (parentId: string | null, type: DocType) => Promise<void>;
  removeDoc: (id: string) => Promise<void>;
  switchProject: (id: string) => void;
  selectDoc: (id: string) => void;
  reloadDocs: () => Promise<void>;
  markSyncing: () => void;
  contentRevision: number;
  restoreContent: (html: string) => void;
  snapshotCurrent: (label?: string) => Promise<boolean>;
}

const WorkspaceContext = createContext<WorkspaceValue | null>(null);

const DEFAULT_TITLE: Record<DocType, string> = {
  part: '新的一卷',
  chapter: '新的章节',
  scene: '新的场景',
  note: '笔记',
  research: '资料',
};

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
  const [contentRevision, setContentRevision] = useState(0);

  const keyRef = useRef<CryptoKey | null>(null);
  const draftRef = useRef<{ content: string; meta: DocMeta } | null>(null);
  const docIdRef = useRef<string | null>(null);
  const currentRef = useRef<DecryptedDocument | null>(null);
  currentRef.current = current;
  const timerRef = useRef<number | null>(null);
  const savedWordsRef = useRef(0);
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;

  const flush = useCallback(async () => {
    const projKey = keyRef.current;
    const id = docIdRef.current;
    const draft = draftRef.current;
    if (!projKey || !id || !draft) return;
    setSaveState('saving');
    try {
      const result = await saveDocumentContent(projKey, { id, content: draft.content, meta: draft.meta });
      const delta = result.wordCount - savedWordsRef.current;
      savedWordsRef.current = result.wordCount;
      if (delta !== 0 && ownerId !== 'local') {
        await recordWritingLog(projectId, ownerId, delta, 0);
      }
      setCurrent((prev) =>
        prev && prev.id === id
          ? { ...prev, content: draft.content, meta: draft.meta, wordCount: result.wordCount, updatedAt: result.updatedAt }
          : prev,
      );
      setDocs((prev) => prev.map((doc) => (doc.id === id ? { ...doc, wordCount: result.wordCount, updatedAt: result.updatedAt } : doc)));
      setLastSavedAt(result.updatedAt);
      if (hasCloud) {
        setSaveState('syncing');
        schedulePush(ownerId, () => setSaveState('synced'));
      } else {
        setSaveState('saved');
      }
    } catch {
      setSaveState('error');
    }
  }, [ownerId, hasCloud, projectId]);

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

  const reloadDocs = useCallback(async () => {
    const key = keyRef.current;
    if (!key) return;
    const list = await listDocuments(key, projectId);
    setDocs(list);
  }, [projectId]);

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

        if (hasCloud) {
          setSaveState('syncing');
          await pullProjects(ownerId);
          await pullProjectDocuments(ownerId, projectId);
          await pullProjectLibrary(ownerId, projectId);
          // 打开作品时把上次离线/未完成的修改补推一次
          await pushDirty(ownerId);
        }

        const [allProjects, projectDocs] = await Promise.all([
          listProjects(mk!, ownerId),
          listDocuments(projKey, projectId),
        ]);
        if (!active) return;
        setProjects(allProjects);
        setProject(allProjects.find((item) => item.id === projectId) ?? null);
        setDocs(projectDocs);
        setSaveState(hasCloud ? 'synced' : 'local');
        setLoading(false);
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
  }, [projectId, ownerId, hasCloud, mk, getProjectKey]);

  // 选中文档
  useEffect(() => {
    let active = true;
    if (!docId) {
      setCurrent(null);
      docIdRef.current = null;
      draftRef.current = null;
      return;
    }
    const projKey = keyRef.current;
    if (!projKey) return;
    (async () => {
      const loaded = await loadDocument(projKey, docId);
      if (!active || !loaded) return;
      setCurrent(loaded);
      docIdRef.current = loaded.id;
      draftRef.current = { content: loaded.content, meta: loaded.meta };
      savedWordsRef.current = loaded.wordCount;
      setLastSavedAt(loaded.updatedAt);
    })();
    return () => {
      active = false;
    };
  }, [docId, loading]);

  // 没有指定文档时自动选中第一个场景
  useEffect(() => {
    if (!enableAutoSelect || loading || docId || !docs.length) return;
    const first = docs.find((doc) => doc.type === 'scene') ?? docs[0];
    navigateRef.current(`/p/${projectId}/d/${first.id}`, { replace: true });
  }, [enableAutoSelect, loading, docId, docs, projectId]);

  // 离开前落盘
  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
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

  const renameDoc = useCallback(
    async (id: string, title: string) => {
      const key = keyRef.current;
      if (!key || !title.trim()) return;
      await renameDocument(key, id, title.trim());
      setDocs((prev) => prev.map((doc) => (doc.id === id ? { ...doc, title: title.trim() } : doc)));
      setCurrent((prev) => (prev && prev.id === id ? { ...prev, title: title.trim() } : prev));
      if (hasCloud) schedulePush(ownerId);
    },
    [ownerId, hasCloud],
  );

  const addDoc = useCallback(
    async (parentId: string | null, type: DocType) => {
      const key = keyRef.current;
      if (!key) return;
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
      await reloadDocs();
      if (hasCloud) schedulePush(ownerId);
      navigateRef.current(`/p/${projectId}/d/${created.id}`);
    },
    [docs, ownerId, projectId, reloadDocs, hasCloud],
  );

  const removeDoc = useCallback(
    async (id: string) => {
      await softDeleteDocument(id);
      await reloadDocs();
      if (hasCloud) schedulePush(ownerId);
      if (docIdRef.current === id) {
        navigateRef.current(`/p/${projectId}`, { replace: true });
      }
    },
    [ownerId, projectId, reloadDocs, hasCloud],
  );

  const switchProject = useCallback((id: string) => navigateRef.current(`/p/${id}`), []);
  const selectDoc = useCallback((id: string) => navigateRef.current(`/p/${projectId}/d/${id}`), [projectId]);
  const markSyncing = useCallback(() => {
    if (!hasCloud) return;
    setSaveState('syncing');
    schedulePush(ownerId, () => setSaveState('synced'));
  }, [hasCloud, ownerId]);

  const restoreContent = useCallback(
    (html: string) => {
      if (!draftRef.current) return;
      draftRef.current = { ...draftRef.current, content: html };
      const words = countWords(html);
      setCurrent((prev) => (prev ? { ...prev, content: html, wordCount: words } : prev));
      setDocs((prev) => prev.map((doc) => (doc.id === docIdRef.current ? { ...doc, wordCount: words } : doc)));
      setContentRevision((value) => value + 1);
      setSaveState('saving');
      scheduleSave();
    },
    [scheduleSave],
  );

  const snapshotCurrent = useCallback(
    async (label?: string) => {
      const projKey = keyRef.current;
      const draft = draftRef.current;
      const doc = currentRef.current;
      if (!projKey || !draft || !doc) return false;
      return snapshotDocument(
        projKey,
        {
          id: doc.id,
          projectId,
          ownerId,
          title: doc.title,
          content: draft.content,
          meta: draft.meta,
          wordCount: countWords(draft.content),
        },
        label,
      );
    },
    [projectId, ownerId],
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
      updateDraft,
      renameDoc,
      addDoc,
      removeDoc,
      switchProject,
      selectDoc,
      reloadDocs,
      markSyncing,
      contentRevision,
      restoreContent,
      snapshotCurrent,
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
      updateDraft,
      renameDoc,
      addDoc,
      removeDoc,
      switchProject,
      selectDoc,
      reloadDocs,
      markSyncing,
      contentRevision,
      restoreContent,
      snapshotCurrent,
    ],
  );

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace(): WorkspaceValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace 必须在 WorkspaceProvider 内使用');
  return ctx;
}
