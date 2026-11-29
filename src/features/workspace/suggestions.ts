import type { Editor } from '@tiptap/core';

export type SuggestType = 'slash' | 'mention' | 'link';

export interface SuggestState {
  type: SuggestType;
  query: string;
  from: number;
  to: number;
  x: number;
  y: number;
}

export interface SuggestItem {
  id: string;
  label: string;
  hint: string;
}

export function computeSuggest(
  editor: Editor,
  characters: { id: string; name: string }[],
  docs: { id: string; title: string }[],
): SuggestState | null {
  const selection = editor.state.selection;
  if (!selection.empty) return null;
  const $from = selection.$from;
  const textBefore = $from.parent.textBetween(0, $from.parentOffset, undefined, '\ufffc');
  const pos = selection.from;
  const coords = editor.view.coordsAtPos(pos);
  const base = {
    x: Math.max(8, Math.min(coords.left, window.innerWidth - 240)),
    y: coords.bottom + 6,
  };

  const link = /\[\[([^\]\n]*)$/.exec(textBefore);
  if (link) {
    void characters;
    void docs;
    return { type: 'link', query: link[1], from: pos - link[0].length, to: pos, ...base };
  }

  const mention = /(?:^|\s)@([^\s@]*)$/.exec(textBefore);
  if (mention) {
    const full = mention[0].trimStart();
    return { type: 'mention', query: mention[1], from: pos - full.length, to: pos, ...base };
  }

  const slash = /^\/([^\s/]*)$/.exec(textBefore);
  if (slash) {
    return { type: 'slash', query: slash[1], from: pos - slash[0].length, to: pos, ...base };
  }

  return null;
}

export interface SlashCommand {
  id: string;
  label: string;
  hint: string;
  run: (editor: Editor) => void;
}

export const SLASH_COMMANDS: SlashCommand[] = [
  { id: 'paragraph', label: '正文', hint: '段落', run: (editor) => editor.chain().focus().setParagraph().run() },
  { id: 'h2', label: '小标题', hint: 'H2', run: (editor) => editor.chain().focus().toggleHeading({ level: 2 }).run() },
  { id: 'h3', label: '三级标题', hint: 'H3', run: (editor) => editor.chain().focus().toggleHeading({ level: 3 }).run() },
  { id: 'bullet', label: '无序列表', hint: '列表', run: (editor) => editor.chain().focus().toggleBulletList().run() },
  { id: 'ordered', label: '有序列表', hint: '列表', run: (editor) => editor.chain().focus().toggleOrderedList().run() },
  { id: 'quote', label: '引用', hint: '块', run: (editor) => editor.chain().focus().toggleBlockquote().run() },
  { id: 'hr', label: '分割线', hint: '分隔', run: (editor) => editor.chain().focus().setHorizontalRule().run() },
];

export function buildSuggestItems(
  state: SuggestState,
  characters: { id: string; name: string }[],
  docs: { id: string; title: string; type: string }[],
): SuggestItem[] {
  const query = state.query.trim();
  if (state.type === 'slash') {
    return SLASH_COMMANDS.filter((item) => !query || item.label.includes(query)).map((item) => ({
      id: item.id,
      label: item.label,
      hint: item.hint,
    }));
  }
  if (state.type === 'mention') {
    return characters
      .filter((item) => !query || item.name.includes(query))
      .slice(0, 10)
      .map((item) => ({ id: item.id, label: item.name, hint: '角色' }));
  }
  return docs
    .filter((item) => !query || item.title.includes(query))
    .slice(0, 10)
    .map((item) => ({
      id: item.id,
      label: item.title,
      hint: item.type === 'part' ? '卷' : item.type === 'chapter' ? '章' : '场景',
    }));
}
