import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Anchor, FileText, Lightbulb, MapPin, Search, UserRound } from 'lucide-react';
import { useWorkspace } from '@/features/workspace/WorkspaceContext';
import { useAuth } from '@/features/auth/AuthContext';
import { loadDocument } from '@/lib/db/repo';
import {
  listCharacters,
  listForeshadows,
  listInspirations,
  listLocations,
  type DecryptedCharacter,
  type DecryptedForeshadow,
  type DecryptedInspiration,
  type DecryptedLocation,
} from '@/lib/db/library';
import { EmptyState, ModuleBody, ModuleHeader } from '@/features/library/LibraryUI';

interface DocHit {
  id: string;
  title: string;
  snippet: string;
}

function stripHtml(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function makeSnippet(text: string, query: string): string {
  const index = text.toLowerCase().indexOf(query.toLowerCase());
  if (index < 0) return text.slice(0, 80);
  const start = Math.max(0, index - 30);
  const end = Math.min(text.length, index + query.length + 50);
  return `${start > 0 ? '…' : ''}${text.slice(start, end)}${end < text.length ? '…' : ''}`;
}

function Highlight({ text, query }: { text: string; query: string }) {
  if (!query) return <>{text}</>;
  const index = text.toLowerCase().indexOf(query.toLowerCase());
  if (index < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, index)}
      <mark className="rounded bg-[#f6e7b8] px-0.5 text-ink">{text.slice(index, index + query.length)}</mark>
      {text.slice(index + query.length)}
    </>
  );
}

export function SearchPage() {
  const { project, docs, key, ideasCryptoKey, selectDoc } = useWorkspace();
  const { ownerId } = useAuth();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [docHits, setDocHits] = useState<DocHit[]>([]);
  const [characters, setCharacters] = useState<DecryptedCharacter[]>([]);
  const [locations, setLocations] = useState<DecryptedLocation[]>([]);
  const [foreshadows, setForeshadows] = useState<DecryptedForeshadow[]>([]);
  const [ideas, setIdeas] = useState<DecryptedInspiration[]>([]);

  useEffect(() => {
    let active = true;
    if (!key || !project) return;
    (async () => {
      const [c, l, f] = await Promise.all([
        listCharacters(key, project.id),
        listLocations(key, project.id),
        listForeshadows(key, project.id),
      ]);
      if (active) {
        setCharacters(c);
        setLocations(l);
        setForeshadows(f);
      }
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
      if (active) setIdeas(next);
    })();
    return () => {
      active = false;
    };
  }, [ideasCryptoKey, ownerId]);

  useEffect(() => {
    let active = true;
    const q = query.trim();
    if (!key || !q) {
      setDocHits([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      const hits: DocHit[] = [];
      for (const doc of docs) {
        const loaded = await loadDocument(key, doc.id);
        const plain = stripHtml(loaded?.content ?? '');
        const haystack = `${doc.title} ${plain}`;
        if (haystack.toLowerCase().includes(q.toLowerCase())) {
          hits.push({ id: doc.id, title: doc.title, snippet: makeSnippet(plain, q) });
        }
      }
      if (active) setDocHits(hits);
    }, 260);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [query, docs, key]);

  const q = query.trim();
  const lower = q.toLowerCase();
  const charHits = useMemo(
    () => (q ? characters.filter((row) => `${row.name} ${row.profile.identity ?? ''} ${row.profile.notes ?? ''}`.toLowerCase().includes(lower)) : []),
    [characters, q, lower],
  );
  const locHits = useMemo(
    () => (q ? locations.filter((row) => `${row.name} ${row.profile.description ?? ''} ${row.profile.notes ?? ''}`.toLowerCase().includes(lower)) : []),
    [locations, q, lower],
  );
  const fsHits = useMemo(
    () => (q ? foreshadows.filter((row) => `${row.title} ${row.description}`.toLowerCase().includes(lower)) : []),
    [foreshadows, q, lower],
  );
  const ideaHits = useMemo(
    () => (q ? ideas.filter((row) => `${row.title} ${row.body}`.toLowerCase().includes(lower)) : []),
    [ideas, q, lower],
  );

  const total = docHits.length + charHits.length + locHits.length + fsHits.length + ideaHits.length;

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-canvas">
      <ModuleHeader title="搜索" subtitle={project ? `${project.title} · 本地解密后检索` : undefined} />
      <ModuleBody>
        <div className="relative">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
          <input
            autoFocus
            className="input h-11 pl-9 text-[14px]"
            placeholder="搜索章节正文、人物、地点、伏笔、灵感…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>

        {!q ? (
          <EmptyState
            icon={<Search size={20} />}
            title="搜索你的作品"
            hint="所有检索都在本机解密后进行，不会把关键词或正文发送到服务器。"
          />
        ) : total === 0 ? (
          <div className="mt-8 text-center text-[12px] text-faint">没有找到与「{q}」相关的内容。</div>
        ) : (
          <div className="mt-5 space-y-5">
            {docHits.length > 0 && (
              <section>
                <h2 className="mb-2 text-[11px] font-medium uppercase tracking-wider text-faint">正文 · {docHits.length}</h2>
                <div className="space-y-1.5">
                  {docHits.map((hit) => (
                    <button
                      key={hit.id}
                      type="button"
                      onClick={() => selectDoc(hit.id)}
                      className="flex w-full items-start gap-2 rounded-md border border-line bg-white px-3 py-2 text-left hover:border-line-strong"
                    >
                      <FileText size={14} className="mt-0.5 shrink-0 text-[#8a8378]" />
                      <span className="min-w-0">
                        <span className="block text-[13px] text-ink">{hit.title}</span>
                        <span className="mt-0.5 block text-[11px] leading-5 text-muted">
                          <Highlight text={hit.snippet} query={q} />
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {charHits.length > 0 && (
              <section>
                <h2 className="mb-2 text-[11px] font-medium uppercase tracking-wider text-faint">人物 · {charHits.length}</h2>
                <div className="space-y-1.5">
                  {charHits.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => project && navigate(`/p/${project.id}/x/characters`)}
                      className="flex w-full items-center gap-2 rounded-md border border-line bg-white px-3 py-2 text-left text-[13px] hover:border-line-strong"
                    >
                      <UserRound size={14} className="shrink-0 text-[#8a8378]" />
                      <Highlight text={item.name} query={q} />
                      {item.profile.identity && <span className="truncate text-[11px] text-faint">{item.profile.identity}</span>}
                    </button>
                  ))}
                </div>
              </section>
            )}

            {locHits.length > 0 && (
              <section>
                <h2 className="mb-2 text-[11px] font-medium uppercase tracking-wider text-faint">地点 · {locHits.length}</h2>
                <div className="space-y-1.5">
                  {locHits.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => project && navigate(`/p/${project.id}/x/locations`)}
                      className="flex w-full items-center gap-2 rounded-md border border-line bg-white px-3 py-2 text-left text-[13px] hover:border-line-strong"
                    >
                      <MapPin size={14} className="shrink-0 text-[#8a8378]" />
                      <Highlight text={item.name} query={q} />
                      {item.profile.type && <span className="truncate text-[11px] text-faint">{item.profile.type}</span>}
                    </button>
                  ))}
                </div>
              </section>
            )}

            {fsHits.length > 0 && (
              <section>
                <h2 className="mb-2 text-[11px] font-medium uppercase tracking-wider text-faint">伏笔 · {fsHits.length}</h2>
                <div className="space-y-1.5">
                  {fsHits.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => project && navigate(`/p/${project.id}/x/foreshadows`)}
                      className="flex w-full items-center gap-2 rounded-md border border-line bg-white px-3 py-2 text-left text-[13px] hover:border-line-strong"
                    >
                      <Anchor size={14} className="shrink-0 text-[#8a8378]" />
                      <Highlight text={item.title} query={q} />
                    </button>
                  ))}
                </div>
              </section>
            )}

            {ideaHits.length > 0 && (
              <section>
                <h2 className="mb-2 text-[11px] font-medium uppercase tracking-wider text-faint">灵感 · {ideaHits.length}</h2>
                <div className="space-y-1.5">
                  {ideaHits.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => project && navigate(`/p/${project.id}/x/inspirations`)}
                      className="flex w-full items-start gap-2 rounded-md border border-line bg-white px-3 py-2 text-left hover:border-line-strong"
                    >
                      <Lightbulb size={14} className="mt-0.5 shrink-0 text-[#c2a45a]" />
                      <span className="min-w-0">
                        <span className="block text-[13px] text-ink">
                          <Highlight text={item.title} query={q} />
                        </span>
                        {item.body && (
                          <span className="mt-0.5 block text-[11px] leading-5 text-muted">
                            <Highlight text={makeSnippet(item.body, q)} query={q} />
                          </span>
                        )}
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </ModuleBody>
    </div>
  );
}
