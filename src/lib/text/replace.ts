import type { DocMeta } from '@/lib/db/repo';

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** 纯文本替换（标题、元数据），不区分大小写，返回替换次数。 */
export function replacePlainText(
  text: string,
  search: string,
  replacement: string,
): { text: string; count: number } {
  if (!search) return { text, count: 0 };
  let count = 0;
  const pattern = new RegExp(escapeRegExp(search), 'gi');
  const next = text.replace(pattern, () => {
    count += 1;
    return replacement;
  });
  return { text: next, count };
}

/**
 * 只替换 HTML 中的文本节点，保留标签与属性不变。
 * 替换内容按纯文本转义，避免把用户输入当作标签插入。
 */
export function replaceHtmlText(
  html: string,
  search: string,
  replacement: string,
): { html: string; count: number } {
  if (!search) return { html, count: 0 };
  const pattern = new RegExp(escapeRegExp(search), 'gi');
  const escaped = escapeHtml(replacement);
  let count = 0;
  // split 捕获标签，偶数下标是文本，奇数下标是标签
  const parts = html.split(/(<[^>]*>)/);
  for (let index = 0; index < parts.length; index += 2) {
    parts[index] = parts[index].replace(pattern, () => {
      count += 1;
      return escaped;
    });
  }
  return { html: parts.join(''), count };
}

const TEXT_KEYS = [
  'pov',
  'location',
  'characters',
  'storyTime',
  'synopsis',
  'notes',
  'sceneGoal',
  'sceneConflict',
  'sceneOutcome',
] as const;

/**
 * 替换文档元数据里的用户文本字段。
 * 跳过 status/label 这类枚举键和各类 id，避免破坏关联关系。
 */
export function replaceMetaText(
  meta: DocMeta,
  search: string,
  replacement: string,
): { meta: DocMeta; count: number } {
  if (!search) return { meta, count: 0 };
  let count = 0;
  const next: DocMeta = { ...meta };
  for (const key of TEXT_KEYS) {
    const value = next[key];
    if (typeof value !== 'string') continue;
    const result = replacePlainText(value, search, replacement);
    if (result.count > 0) {
      next[key] = result.text;
      count += result.count;
    }
  }
  if (Array.isArray(next.tags)) {
    next.tags = next.tags.map((tag) => {
      const result = replacePlainText(tag, search, replacement);
      count += result.count;
      return result.text;
    });
  }
  if (next.custom) {
    const custom: DocMeta['custom'] = {};
    for (const [id, value] of Object.entries(next.custom)) {
      if (typeof value === 'string') {
        const result = replacePlainText(value, search, replacement);
        custom[id] = result.text;
        count += result.count;
      } else {
        custom[id] = value;
      }
    }
    next.custom = custom;
  }
  return { meta: next, count };
}
