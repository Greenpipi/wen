import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { Node as PMNode } from '@tiptap/pm/model';
import type { DecryptedAnnotation } from '@/lib/db/library';

const annotationKey = new PluginKey('annotationDecorations');

const KIND_CLASS: Record<string, string> = {
  patch: 'ann-mark ann-patch',
  foreshadow_setup: 'ann-mark ann-foreshadow',
  foreshadow_payoff: 'ann-mark ann-foreshadow',
  note: 'ann-mark ann-note',
  question: 'ann-mark ann-question',
};

function buildDecorations(doc: PMNode, annotations: DecryptedAnnotation[]): DecorationSet {
  const usable = annotations.filter((item) => item.quote.trim().length > 0);
  if (!usable.length) return DecorationSet.empty;
  const used = new Set<string>();
  const decorations: Decoration[] = [];

  doc.descendants((node, pos) => {
    if (!node.isText || !node.text) return;
    for (const annotation of usable) {
      if (used.has(annotation.id)) continue;
      const index = node.text.indexOf(annotation.quote);
      if (index < 0) continue;
      used.add(annotation.id);
      decorations.push(
        Decoration.inline(pos + index, pos + index + annotation.quote.length, {
          class: KIND_CLASS[annotation.kind] ?? 'ann-mark',
          title: annotation.body.title || annotation.quote,
        }),
      );
    }
  });

  return DecorationSet.create(doc, decorations);
}

/**
 * 正文内联注释：按注释保存的引用文本在正文中找到位置并加下划线/波浪线。
 * 不改变正文内容，导出与复制天然干净。
 */
export function createAnnotationExtension(getAnnotations: () => DecryptedAnnotation[]) {
  return Extension.create({
    name: 'annotationDecorations',
    addProseMirrorPlugins() {
      return [
        new Plugin({
          key: annotationKey,
          state: {
            init: (_config, state) => buildDecorations(state.doc, getAnnotations()),
            apply: (tr, old, _oldState, newState) => {
              if (tr.docChanged || tr.getMeta('annRefresh')) {
                return buildDecorations(newState.doc, getAnnotations());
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
