/**
 * 导入导出工具：AO3 HTML、Markdown、纯文本解析，以及 AO3/Markdown 导出。
 * 全部在浏览器内完成，不上传任何原文。
 */

export interface ImportedChapter {
  title: string;
  content: string;
  notes: string;
}

const ALLOWED_TAGS = new Set([
  'P',
  'BR',
  'STRONG',
  'B',
  'EM',
  'I',
  'U',
  'S',
  'BLOCKQUOTE',
  'UL',
  'OL',
  'LI',
  'H2',
  'H3',
  'HR',
]);

/** 轻量清洗：仅保留编辑器支持的标签，去掉脚本、样式与事件属性 */
export function sanitizeHtml(root: ParentNode): string {
  const container = document.createElement('div');
  container.innerHTML = (root as Element).innerHTML ?? '';
  container.querySelectorAll('script,style,iframe,object,embed,link,meta').forEach((node) => node.remove());
  const walk = (node: Element) => {
    for (const child of Array.from(node.children)) {
      if (!ALLOWED_TAGS.has(child.tagName)) {
        // 未知标签：把内容提到父级，保留文本与子元素
        while (child.firstChild) node.insertBefore(child.firstChild, child);
        child.remove();
      } else {
        for (const attr of Array.from(child.attributes)) {
          if (!['href', 'class'].includes(attr.name)) child.removeAttribute(attr.name);
        }
        walk(child);
      }
    }
  };
  walk(container);
  return container.innerHTML.trim();
}

export function textToHtml(text: string): string {
  const trimmed = text.replace(/\r\n/g, '\n').trim();
  if (!trimmed) return '';
  return trimmed
    .split(/\n{2,}/)
    .map((block) => `<p>${escapeHtml(block).replace(/\n/g, '<br>')}</p>`)
    .join('');
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function parseAo3Html(text: string): { workTitle?: string; chapters: ImportedChapter[] } {
  const doc = new DOMParser().parseFromString(text, 'text/html');
  const workTitle =
    doc.querySelector('.work.title')?.textContent?.trim() ||
    doc.querySelector('h1.title')?.textContent?.trim() ||
    undefined;

  const nodes = Array.from(doc.querySelectorAll('#chapters .chapter, .chapter'));
  const chapters: ImportedChapter[] = [];

  for (const node of nodes) {
    const title =
      node.querySelector('.chapter .title, .preface .title, h2.title')?.textContent?.trim() ||
      `第 ${chapters.length + 1} 章`;
    const notesEl = node.querySelector('.chapter .notes, .preface .notes');
    const notes = notesEl ? notesEl.textContent?.trim() ?? '' : '';
    const bodyEl = node.querySelector('.userstuff, .chapter .userstuff, .chapter > div[role="article"]');
    const content = bodyEl ? sanitizeHtml(bodyEl) : '';
    if (title || content) chapters.push({ title, content, notes });
  }

  if (!chapters.length) {
    const bodyEl = doc.querySelector('.userstuff') ?? doc.body;
    const content = sanitizeHtml(bodyEl);
    if (content.trim()) chapters.push({ title: workTitle ?? '导入的章节', content, notes: '' });
  }

  return { workTitle, chapters };
}

export function parseMarkdown(text: string): ImportedChapter[] {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const chapters: ImportedChapter[] = [];
  let title = '';
  let buffer: string[] = [];

  const flush = () => {
    const body = buffer.join('\n').trim();
    if (body || title) chapters.push({ title: title || `第 ${chapters.length + 1} 章`, content: textToHtml(body), notes: '' });
    buffer = [];
  };

  for (const line of lines) {
    const heading = /^#{1,2}\s+(.+)$/.exec(line);
    if (heading) {
      flush();
      title = heading[1].trim();
    } else {
      buffer.push(line);
    }
  }
  flush();
  return chapters.filter((item) => item.title || item.content);
}

export function parsePlainText(text: string): ImportedChapter[] {
  const normalized = text.replace(/\r\n/g, '\n');
  const parts = normalized.split(/\n(?:-{3,}|={3,})\n/);
  if (parts.length > 1) {
    return parts
      .map((part, index) => {
        const trimmed = part.trim();
        const firstLine = trimmed.split('\n')[0] ?? '';
        const looksTitle = firstLine.length <= 40 && /^(第.+章|chapter\s+\d+)/i.test(firstLine);
        return {
          title: looksTitle ? firstLine : `第 ${index + 1} 章`,
          content: textToHtml(looksTitle ? trimmed.slice(firstLine.length) : trimmed),
          notes: '',
        };
      })
      .filter((item) => item.content);
  }
  const chapterRegex = /(^|\n)(第[一二三四五六七八九十百零\d]+[章节卷回][^\n]*)/g;
  const matches = Array.from(normalized.matchAll(chapterRegex));
  if (matches.length >= 2) {
    const chapters: ImportedChapter[] = [];
    for (let i = 0; i < matches.length; i += 1) {
      const start = matches[i].index ?? 0;
      const title = matches[i][2].trim();
      const end = i + 1 < matches.length ? matches[i + 1].index ?? normalized.length : normalized.length;
      const body = normalized.slice(start + matches[i][0].length, end).trim();
      chapters.push({ title, content: textToHtml(body), notes: '' });
    }
    return chapters;
  }
  return [{ title: '导入的文本', content: textToHtml(normalized), notes: '' }];
}

export function htmlToMarkdown(html: string): string {
  if (!html) return '';
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const out: string[] = [];
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      out.push(node.textContent ?? '');
      return;
    }
    if (!(node instanceof HTMLElement)) return;
    const tag = node.tagName;
    if (tag === 'P') {
      node.childNodes.forEach(walk);
      out.push('\n\n');
    } else if (tag === 'BR') {
      out.push('\n');
    } else if (tag === 'STRONG' || tag === 'B') {
      out.push('**');
      node.childNodes.forEach(walk);
      out.push('**');
    } else if (tag === 'EM' || tag === 'I') {
      out.push('*');
      node.childNodes.forEach(walk);
      out.push('*');
    } else if (tag === 'BLOCKQUOTE') {
      const inner: string[] = [];
      node.childNodes.forEach((child) => {
        const tmp = document.createElement('div');
        tmp.appendChild(child.cloneNode(true));
        inner.push(htmlToMarkdown(tmp.innerHTML));
      });
      out.push(
        inner
          .join('')
          .trim()
          .split('\n')
          .map((line) => `> ${line}`)
          .join('\n'),
      );
      out.push('\n\n');
    } else if (tag === 'LI') {
      out.push('- ');
      node.childNodes.forEach(walk);
      out.push('\n');
    } else if (tag === 'H2' || tag === 'H3') {
      out.push(tag === 'H2' ? '## ' : '### ');
      node.childNodes.forEach(walk);
      out.push('\n\n');
    } else if (tag === 'HR') {
      out.push('\n---\n\n');
    } else {
      node.childNodes.forEach(walk);
    }
  };
  doc.body.childNodes.forEach(walk);
  return out.join('').replace(/\n{3,}/g, '\n\n').trim();
}

export interface ExportChapter {
  title: string;
  content: string;
  notes: string;
}

export function exportAo3Html(workTitle: string, chapters: ExportChapter[]): string {
  const body = chapters
    .map((chapter, index) => {
      const notes = chapter.notes
        ? `\n      <div class="notes">${escapeHtml(chapter.notes)}</div>`
        : '';
      return `    <div class="chapter" id="chapter-${index + 1}">
      <div class="chapter preface group">
        <h2 class="title">${escapeHtml(chapter.title)}</h2>${notes}
      </div>
      <div class="userstuff">
${chapter.content || '<p></p>'}
      </div>
    </div>`;
    })
    .join('\n');

  return `<!-- 由「闻」导出的 AO3 可粘贴 HTML：${escapeHtml(workTitle)} -->
<div id="chapters">
${body}
</div>`;
}

export function exportMarkdown(workTitle: string, chapters: ExportChapter[]): string {
  const header = `# ${workTitle}\n\n`;
  const body = chapters
    .map((chapter) => {
      const notes = chapter.notes ? `\n> ${chapter.notes}\n` : '';
      return `## ${chapter.title}\n${notes}\n${htmlToMarkdown(chapter.content)}\n`;
    })
    .join('\n');
  return header + body;
}

export function downloadFile(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function splitByHeadings(html: string): ImportedChapter[] {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const chapters: ImportedChapter[] = [];
  let title = '';
  let buffer: string[] = [];
  const flush = () => {
    const content = buffer.join('').trim();
    if (title || content) chapters.push({ title: title || `第 ${chapters.length + 1} 章`, content, notes: '' });
    buffer = [];
  };
  for (const node of Array.from(doc.body.childNodes)) {
    if (node instanceof HTMLElement && (node.tagName === 'H1' || node.tagName === 'H2')) {
      flush();
      title = node.textContent?.trim() ?? '';
    } else {
      const wrapper = document.createElement('div');
      wrapper.appendChild(node.cloneNode(true));
      buffer.push(sanitizeHtml(wrapper));
    }
  }
  flush();
  return chapters.filter((item) => item.content || item.title);
}

export async function parseDocx(buffer: ArrayBuffer): Promise<ImportedChapter[]> {
  const { default: mammoth } = await import('mammoth/mammoth.browser');
  const result = await mammoth.convertToHtml({ arrayBuffer: buffer });
  const chapters = splitByHeadings(result.value);
  return chapters.length ? chapters : [{ title: '导入的文档', content: sanitizeHtml(new DOMParser().parseFromString(result.value, 'text/html').body), notes: '' }];
}

export async function parseEpub(buffer: ArrayBuffer): Promise<{ title?: string; chapters: ImportedChapter[] }> {
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(buffer);
  const chapters: ImportedChapter[] = [];
  let workTitle: string | undefined;

  const htmlFiles = Object.keys(zip.files)
    .filter((name) => /\.x?html?$/i.test(name) && !/nav|toc|cover|title\.page/i.test(name))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  for (const name of htmlFiles) {
    const text = await zip.files[name].async('text');
    const doc = new DOMParser().parseFromString(text, 'text/html');
    if (!workTitle) {
      workTitle = doc.querySelector('h1')?.textContent?.trim() || doc.title?.trim() || undefined;
    }
    const heading = doc.querySelector('h1, h2')?.textContent?.trim();
    const content = sanitizeHtml(doc.body);
    if (content.trim() || heading) {
      chapters.push({ title: heading || doc.title?.trim() || `第 ${chapters.length + 1} 节`, content, notes: '' });
    }
  }

  return { title: workTitle, chapters };
}
