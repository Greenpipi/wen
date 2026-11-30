import { useMemo, useRef, useState } from 'react';
import { decryptJson, encryptJson } from '@/lib/crypto';
import type { DocType } from '@/lib/db';
import { createDocument, loadDocument, saveDocumentContent, type DocMeta } from '@/lib/db/repo';
import {
  downloadBlob,
  downloadFile,
  exportAo3Html,
  exportEpub,
  exportMarkdown,
  htmlToMarkdown,
  parseAo3Html,
  parseDocx,
  parseEpub,
  parseMarkdown,
  parsePlainText,
  type ExportChapter,
  type ImportedChapter,
} from '@/lib/io';
import { useWorkspace } from '@/features/workspace/WorkspaceContext';
import { useAuth } from '@/features/auth/AuthContext';
import { useConfirm } from '@/components/ui/ConfirmProvider';
import {
  pullProjectDocuments,
  pullProjectLibrary,
  pullProjects,
  pushDirty,
} from '@/lib/sync';
import { EncryptedTag, ModuleBody, ModuleHeader } from '@/features/library/LibraryUI';

interface BackupDocument {
  parentIndex: number | null;
  type: DocType;
  title: string;
  content: string;
  meta: DocMeta;
  sortOrder: number;
}

interface BackupPayload {
  v: 1;
  kind: 'wen-backup';
  projectId: string;
  title: string;
  exportedAt: string;
  documents: BackupDocument[];
}

function safeName(title: string): string {
  return title.replace(/[\\/:*?"<>|]/g, '').slice(0, 60) || '作品';
}

export function ImportExportPage() {
  const { project, docs, key, reloadDocs, markSyncing, ensureDocsTitles } = useWorkspace();
  const { ownerId, session } = useAuth();
  const confirm = useConfirm();
  const [preview, setPreview] = useState<ImportedChapter[]>([]);
  const [sourceName, setSourceName] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const exportable = useMemo(() => docs.filter((doc) => doc.type === 'chapter' || doc.type === 'scene' || doc.type === 'part'), [docs]);

  async function collectChapters(): Promise<ExportChapter[]> {
    if (!key) return [];
    await ensureDocsTitles(exportable.map((doc) => doc.id));
    const chapterIds = new Set(exportable.filter((doc) => doc.type === 'chapter').map((doc) => doc.id));
    const scenesByChapter = new Map<string, typeof exportable>();
    for (const doc of exportable) {
      if (doc.type !== 'scene' || !doc.parentId || !chapterIds.has(doc.parentId)) continue;
      const list = scenesByChapter.get(doc.parentId) ?? [];
      list.push(doc);
      scenesByChapter.set(doc.parentId, list);
    }
    for (const list of scenesByChapter.values()) {
      list.sort((a, b) => a.sortOrder - b.sortOrder);
    }

    const chapters: ExportChapter[] = [];
    for (const doc of exportable) {
      if (doc.type === 'part') continue;
      // 章下的场景并入本章正文，不再单独作为章节导出
      if (doc.type === 'scene' && doc.parentId && chapterIds.has(doc.parentId)) continue;
      const loaded = await loadDocument(key, doc.id);
      let content = loaded?.content ?? '';
      // 章自己有正文时以章为准；章为空时才把下辖场景按顺序拼起来
      if (doc.type === 'chapter' && !content.trim()) {
        for (const scene of scenesByChapter.get(doc.id) ?? []) {
          const sceneDoc = await loadDocument(key, scene.id);
          const text = sceneDoc?.content?.trim();
          if (!text) continue;
          content = content.trim() ? `${content}\n${text}` : text;
        }
      }
      chapters.push({ title: doc.title, content, notes: loaded?.meta.notes ?? '' });
    }
    return chapters;
  }

  async function onPickFile(file: File) {
    setError(null);
    setMessage(null);
    setPreview([]);
    setSourceName(file.name);
    const lower = file.name.toLowerCase();
    try {
      if (lower.endsWith('.json')) {
        await restoreBackup(await file.text());
        return;
      }
      if (lower.endsWith('.docx')) {
        setPreview(await parseDocx(await file.arrayBuffer()));
        return;
      }
      if (lower.endsWith('.epub')) {
        const parsed = await parseEpub(await file.arrayBuffer());
        setPreview(parsed.chapters);
        if (parsed.title) setSourceName(`${file.name} · ${parsed.title}`);
        return;
      }
      const text = await file.text();
      if (lower.endsWith('.html') || lower.endsWith('.htm')) {
        const parsed = parseAo3Html(text);
        setPreview(parsed.chapters);
      } else if (lower.endsWith('.md') || lower.endsWith('.markdown')) {
        setPreview(parseMarkdown(text));
      } else {
        setPreview(parsePlainText(text));
      }
    } catch {
      setError('文件解析失败，请确认格式。');
    }
  }

  async function runImport() {
    if (!key || !project || !ownerId || !preview.length) return;
    setBusy(true);
    setError(null);
    try {
      const base = docs.reduce((max, doc) => Math.max(max, doc.sortOrder), 0) + 1;
      let firstId = '';
      for (let index = 0; index < preview.length; index += 1) {
        const chapter = preview[index];
        const created = await createDocument(key, {
          projectId: project.id,
          ownerId,
          parentId: null,
          type: 'chapter',
          title: chapter.title || `第 ${index + 1} 章`,
          sortOrder: base + index,
        });
        if (!firstId) firstId = created.id;
        await saveDocumentContent(key, {
          id: created.id,
          content: chapter.content,
          meta: { notes: chapter.notes },
        });
      }
      await reloadDocs();
      markSyncing();
      setMessage(`已导入 ${preview.length} 章。${firstId ? '可以在左侧目录查看。' : ''}`);
      setPreview([]);
    } catch {
      setError('导入失败，请重试。');
    } finally {
      setBusy(false);
    }
  }

  async function exportAs(kind: 'ao3' | 'markdown' | 'epub') {
    if (!project) return;
    setBusy(true);
    setError(null);
    try {
      const chapters = await collectChapters();
      if (!chapters.length) {
        setError('还没有可导出的章节。');
        return;
      }
      const name = safeName(project.title);
      if (kind === 'ao3') {
        downloadFile(`${name}-AO3.html`, exportAo3Html(project.title, chapters), 'text/html');
        setMessage('已导出 AO3 可粘贴 HTML。伏笔、补丁与灵感不会进入正文。');
      } else if (kind === 'epub') {
        const blob = await exportEpub(project.title, '闻语', chapters);
        downloadBlob(`${name}.epub`, blob);
        setMessage('已导出 EPUB，可直接导入阅读器或投稿平台。');
      } else {
        downloadFile(`${name}.md`, exportMarkdown(project.title, chapters), 'text/markdown');
        setMessage('已导出 Markdown。');
      }
    } catch {
      setError('导出失败，请重试。');
    } finally {
      setBusy(false);
    }
  }

  async function exportBackup() {
    if (!project || !key || !ownerId) return;
    setBusy(true);
    setError(null);
    try {
      await ensureDocsTitles(docs.map((doc) => doc.id));
      const flat: BackupDocument[] = [];
      const indexOf = new Map<string, number>();
      const walk = async (parentId: string | null, parentIndex: number | null) => {
        const children = docs
          .filter((doc) => doc.parentId === parentId)
          .sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt));
        for (const doc of children) {
          const index = flat.length;
          indexOf.set(doc.id, index);
          const loaded = key ? await loadDocument(key, doc.id) : null;
          flat.push({
            parentIndex,
            type: doc.type,
            title: doc.title,
            content: loaded?.content ?? '',
            meta: loaded?.meta ?? {},
            sortOrder: doc.sortOrder,
          });
          await walk(doc.id, index);
        }
      };
      await walk(null, null);

      const payload: BackupPayload = {
        v: 1,
        kind: 'wen-backup',
        projectId: project.id,
        title: project.title,
        exportedAt: new Date().toISOString(),
        documents: flat,
      };
      const encrypted = await encryptJson(key, payload, `backup:${project.id}`);
      const file = JSON.stringify({ v: 1, kind: 'wen-backup', projectId: project.id, payload: encrypted }, null, 2);
      downloadFile(`${safeName(project.title)}-备份.json`, file, 'application/json');
      setMessage('已导出加密备份。请妥善保管，恢复时需要同一作品的密钥。');
    } finally {
      setBusy(false);
    }
  }

  async function restoreBackup(text: string) {
    if (!project || !key || !ownerId) return;
    setBusy(true);
    try {
      const wrapper = JSON.parse(text) as { kind?: string; projectId?: string; payload?: string };
      if (wrapper.kind !== 'wen-backup' || !wrapper.payload) throw new Error('bad');
      if (wrapper.projectId !== project.id) {
        setError('这份备份属于另一个作品，只能恢复到它原来的作品里。');
        return;
      }
      const payload = await decryptJson<BackupPayload>(key, wrapper.payload, `backup:${project.id}`);
      if (!payload || !Array.isArray(payload.documents)) throw new Error('bad');
      if (
        !(await confirm({
          title: `追加 ${payload.documents.length} 个文档？`,
          description: '这些文档将追加到当前作品，现有内容不会被覆盖。',
          confirmLabel: '追加',
        }))
      )
        return;
      const idMap = new Map<number, string>();
      let count = 0;
      for (let index = 0; index < payload.documents.length; index += 1) {
        const item = payload.documents[index];
        if (!item.title) continue;
        const parentId = item.parentIndex === null ? null : idMap.get(item.parentIndex) ?? null;
        const created = await createDocument(key, {
          projectId: project.id,
          ownerId,
          parentId,
          type: item.type,
          title: item.title,
          sortOrder: item.sortOrder ?? index,
        });
        idMap.set(index, created.id);
        if (item.content) {
          await saveDocumentContent(key, { id: created.id, content: item.content, meta: item.meta ?? {} });
        }
        count += 1;
      }
      await reloadDocs();
      markSyncing();
      setMessage(`已从备份恢复 ${count} 个文档。`);
    } catch {
      setError('备份无法解密或已损坏。');
    } finally {
      setBusy(false);
    }
  }

  async function runSync() {
    if (!project || !ownerId) return;
    setSyncing(true);
    setSyncMessage(null);
    try {
      const pulledProjects = await pullProjects(ownerId);
      const pulledDocs = await pullProjectDocuments(ownerId, project.id);
      const pulledLibrary = await pullProjectLibrary(ownerId, project.id);
      const pushed = await pushDirty(ownerId);
      await reloadDocs();
      setSyncMessage(
        `同步完成：拉取 ${pulledProjects} 个作品、${pulledDocs} 篇文档、${pulledLibrary} 条资料，推送 ${pushed} 条本地变更。`,
      );
    } catch (err) {
      setSyncMessage(`同步失败：${err instanceof Error ? err.message : '未知错误'}`);
    } finally {
      setSyncing(false);
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-canvas">
      <ModuleHeader
        title="导入导出"
        subtitle={project ? `${project.title} · 全部在浏览器内完成` : undefined}
        actions={<EncryptedTag />}
      />
      <ModuleBody>
        <section className="mb-4 rounded-lg border border-line bg-white p-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-[13px] font-medium text-ink">云同步</h2>
              <p className="mt-1 text-[11px] leading-5 text-faint">
                立即拉取云端密文并推送本地未同步的修改。换设备后打开同一作品会自动拉取，这里可手动触发一次。
              </p>
              <p className="mt-1 text-[11px] text-muted">
                当前账号：{session?.user.email ?? '未登录（仅本地，数据不会上传）'}
              </p>
            </div>
            <button className="btn h-8 shrink-0 px-3 text-[12px]" disabled={syncing} onClick={() => void runSync()}>
              {syncing ? '同步中…' : '立即同步'}
            </button>
          </div>
          {syncMessage && <div className="mt-3 rounded-md bg-[#f2f0ec] px-3 py-2 text-[11px] text-muted">{syncMessage}</div>}
        </section>

        {message && <div className="mb-4 rounded-md bg-[#eef6f1] px-3 py-2 text-[12px] text-ok">{message}</div>}
        {error && <div className="mb-4 rounded-md bg-[#fbeeeb] px-3 py-2 text-[12px] text-danger">{error}</div>}

        <section className="rounded-lg border border-line bg-white p-4">
          <h2 className="text-[13px] font-medium text-ink">导入旧稿</h2>
          <p className="mt-1 text-[11px] leading-5 text-faint">
            支持 AO3 下载的 HTML、EPUB、Word（.docx）、Markdown、纯文本。每个识别到的章节会作为新章节追加到当前作品，原文不会上传。
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept=".html,.htm,.md,.markdown,.txt,.docx,.epub,.json"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void onPickFile(file);
                event.target.value = '';
              }}
            />
            <button className="btn" onClick={() => fileRef.current?.click()}>
              选择文件
            </button>
            {sourceName && <span className="text-[11px] text-faint">{sourceName}</span>}
          </div>

          {preview.length > 0 && (
            <div className="mt-3 rounded-md border border-line">
              <div className="flex items-center justify-between border-b border-line px-3 py-2 text-[11px] text-muted">
                <span>识别到 {preview.length} 个章节</span>
                <button className="btn h-7 px-2.5 text-[11px]" disabled={busy} onClick={() => void runImport()}>
                  {busy ? '导入中…' : '导入到当前作品'}
                </button>
              </div>
              <div className="max-h-[240px] overflow-y-auto">
                {preview.map((chapter, index) => (
                  <div key={index} className="border-b border-line px-3 py-2 last:border-b-0">
                    <div className="text-[12px] text-ink">{chapter.title}</div>
                    <div className="mt-0.5 line-clamp-1 text-[10px] text-faint">
                      {htmlToMarkdown(chapter.content).slice(0, 80) || '（空章节）'}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="mt-4 rounded-lg border border-line bg-white p-4">
          <h2 className="text-[13px] font-medium text-ink">导出</h2>
          <p className="mt-1 text-[11px] leading-5 text-faint">
            导出内容只包含正文与作者注；伏笔、补丁、灵感等注释层会被自动剔除。
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button className="btn" disabled={busy} onClick={() => void exportAs('ao3')}>
              导出 AO3 HTML
            </button>
            <button className="btn" disabled={busy} onClick={() => void exportAs('markdown')}>
              导出 Markdown
            </button>
            <button className="btn" disabled={busy} onClick={() => void exportAs('epub')}>
              导出 EPUB
            </button>
          </div>
        </section>

        <section className="mt-4 rounded-lg border border-line bg-white p-4">
          <h2 className="text-[13px] font-medium text-ink">加密备份</h2>
          <p className="mt-1 text-[11px] leading-5 text-faint">
            备份文件在本机加密后再下载，只能恢复到同一个作品。定期导出到离线介质，避免浏览器清缓存丢失版本。
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button className="btn" disabled={busy} onClick={() => void exportBackup()}>
              导出加密备份
            </button>
            <button className="btn" disabled={busy} onClick={() => fileRef.current?.click()}>
              从备份恢复
            </button>
          </div>
        </section>
      </ModuleBody>
    </div>
  );
}
