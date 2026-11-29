import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { Node as PMNode } from '@tiptap/pm/model';

interface DocRef {
  id: string;
  title: string;
}

const pageLinkKey = new PluginKey('pageLinks');

function buildDecorations(doc: PMNode, docs: DocRef[]): DecorationSet {
  if (!docs.length) return DecorationSet.empty;
  const byTitle = new Map(docs.map((item) => [item.title.trim(), item.id]));
  const decorations: Decoration[] = [];

  doc.descendants((node, pos) => {
    if (!node.isText || !node.text) return;
    const regex = /\[\[([^\]\n]+)\]\]/g;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(node.text))) {
      const title = match[1].trim();
      const id = byTitle.get(title);
      const start = pos + match.index;
      const end = start + match[0].length;
      decorations.push(
        Decoration.inline(start, end, {
          class: id ? 'doc-link' : 'doc-link doc-link-unresolved',
          'data-doc-id': id ?? '',
          'data-doc-title': title,
          title: id ? `打开：${title}` : `未找到页面：${title}`,
        }),
      );
    }
  });

  return DecorationSet.create(doc, decorations);
}

/**
 * 把正文里的 [[标题]] 渲染成可点击的页面链接。
 * 正文仍然是纯文本 [[标题]]，不写入额外节点，导出干净。
 */
export function createPageLinkExtension(getDocs: () => DocRef[]) {
  return Extension.create({
    name: 'pageLinks',
    addProseMirrorPlugins() {
      return [
        new Plugin({
          key: pageLinkKey,
          state: {
            init: (_config, state) => buildDecorations(state.doc, getDocs()),
            apply: (tr, old, _oldState, newState) => {
              if (tr.docChanged || tr.getMeta('linkRefresh')) {
                return buildDecorations(newState.doc, getDocs());
              }
              return old.map(tr.mapping, tr.doc);
            },
          },
          props: {
            decorations(state) {
              return this.getState(state);
            },
          },
        }),
      ];
    },
  });
}
