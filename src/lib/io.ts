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

  return `<!-- 由「闻语」导出的 AO3 可粘贴 HTML：${escapeHtml(workTitle)} -->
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
  downloadBlob(filename, blob);
}

export function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** 把编辑器 HTML 中常见的空标签补成 XHTML 自闭合形式 */
function toXhtml(html: string): string {
  return html
    .replace(/&nbsp;/g, '&#160;')
    .replace(/<(br|hr|img|input|meta|link)([^>]*?)\s*\/?>/gi, '<$1$2/>');
}

/** 生成 EPUB 3 文件；章节结构与正文导出规则保持一致 */
export async function exportEpub(workTitle: string, author: string, chapters: ExportChapter[]): Promise<Blob> {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });

  zip.file(
    'META-INF/container.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`,
  );

  zip.file(
    'OEBPS/style.css',
    `body { font-family: "Noto Serif SC", "Songti SC", Georgia, serif; line-height: 1.9; margin: 5%; }
h1 { font-size: 1.5em; margin: 0 0 1.2em; }
p { text-indent: 2em; margin: 0 0 1em; }
.notes { margin: 0 0 1.5em; padding-left: 1em; border-left: 2px solid #ddd; color: #666; font-size: 0.9em; }
.notes p { text-indent: 0; }`,
  );

  const identifier = `urn:uuid:${crypto.randomUUID()}`;
  const modified = new Date().toISOString();
  const files: { id: string; href: string; title: string }[] = [];

  chapters.forEach((chapter, index) => {
    const id = `chapter-${index + 1}`;
    const href = `${id}.xhtml`;
    const notes = chapter.notes ? `<div class="notes">${escapeXml(chapter.notes)}</div>` : '';
    zip.file(
      `OEBPS/${href}`,
      `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="zh-CN">
<head>
  <meta charset="utf-8"/>
  <title>${escapeXml(chapter.title)}</title>
  <link rel="stylesheet" type="text/css" href="style.css"/>
</head>
<body>
  <h1>${escapeXml(chapter.title)}</h1>
  ${notes}
  <div class="content">${toXhtml(chapter.content || '<p></p>')}</div>
</body>
</html>`,
    );
    files.push({ id, href, title: chapter.title });
  });

  zip.file(
    'OEBPS/nav.xhtml',
    `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="zh-CN">
<head><meta charset="utf-8"/><title>目录</title></head>
<body>
  <nav epub:type="toc" id="toc">
    <h1>目录</h1>
    <ol>
${files.map((file) => `      <li><a href="${file.href}">${escapeXml(file.title)}</a></li>`).join('\n')}
    </ol>
  </nav>
</body>
</html>`,
  );

  zip.file(
    'OEBPS/toc.ncx',
    `<?xml version="1.0" encoding="utf-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head><meta name="dtb:uid" content="${identifier}"/></head>
  <docTitle><text>${escapeXml(workTitle)}</text></docTitle>
  <navMap>
${files
  .map(
    (file, index) =>
      `    <navPoint id="navPoint-${index + 1}" playOrder="${index + 1}"><navLabel><text>${escapeXml(
        file.title,
      )}</text></navLabel><content src="${file.href}"/></navPoint>`,
  )
  .join('\n')}
  </navMap>
</ncx>`,
  );

  zip.file(
    'OEBPS/content.opf',
    `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid" xml:lang="zh-CN">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="bookid">${identifier}</dc:identifier>
    <dc:title>${escapeXml(workTitle)}</dc:title>
    <dc:language>zh-CN</dc:language>
    <dc:creator>${escapeXml(author)}</dc:creator>
    <meta property="dcterms:modified">${modified}</meta>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
    <item id="css" href="style.css" media-type="text/css"/>
${files
  .map((file) => `    <item id="${file.id}" href="${file.href}" media-type="application/xhtml+xml"/>`)
  .join('\n')}
  </manifest>
  <spine toc="ncx">
${files.map((file) => `    <itemref idref="${file.id}"/>`).join('\n')}
  </spine>
</package>`,
  );

  return zip.generateAsync({ type: 'blob', mimeType: 'application/epub+zip' });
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
