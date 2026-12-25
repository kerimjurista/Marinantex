'use client';

import type { MutableRefObject } from 'react';
import type { Editor } from '@tiptap/react';
import type { TextStyleActions } from '@/apps/web/components/editor/toolbar-panels';
import { applyCharacterStyle, applyTextStyle, captureTextStyle, resolveTextStyles, restyleDocument, type TextStyle } from '@/apps/web/lib/editor/text-styles';
import { usePersonalization } from '@/components/personalization/provider';
import { MAX_TEXT_STYLES, personalizationPatch, type SavedTextStyle } from '@/lib/personalization/settings';

/** Hazır stiller ve kişinin kendi stilleri; üyede hesapta, misafirde bu tarayıcıda durur. */
export function useTextStyles(editorRef: MutableRefObject<Editor | null>, announce: (message: string) => void): TextStyleActions {
  const { status, settings, save } = usePersonalization();
  const saved: TextStyle[] = settings.textStyles;
  const list = resolveTextStyles(saved);
  const labelOf = (id: string) => list.find((style) => style.id === id)?.label ?? '';

  /** Kaydedemezse nedenini verir. */
  function store(next: TextStyle[]): string | null {
    if (status !== 'ready') return 'Ayarlarınıza ulaşılamadı. Biraz sonra yeniden deneyin.';
    if (next.length > MAX_TEXT_STYLES) return `En çok ${MAX_TEXT_STYLES} stil saklanabilir.`;
    const parsed = personalizationPatch.safeParse({ textStyles: next as SavedTextStyle[] });
    if (!parsed.success) return 'Bu paragrafın biçimi stil olarak saklanamıyor.';
    save(parsed.data);
    return null;
  }

  return {
    list,
    saved: saved.map((style) => style.id),
    apply: (id) => editorRef.current && applyTextStyle(editorRef.current, id, list),
    applyCharacter: (style) => {
      if (editorRef.current && !applyCharacterStyle(editorRef.current, style)) announce('Önce bir yazı seçin.');
    },
    update: (id) => {
      const editor = editorRef.current;
      if (!editor) return;
      const next = captureTextStyle(editor.state, id, labelOf(id));
      const problem = store([...saved.filter((style) => style.id !== id), next]);
      if (problem) {
        announce(problem);
        return;
      }
      const count = restyleDocument(editor, next, list);
      announce(`“${next.label}” stili güncellendi, belgede ${count} paragrafa uygulandı`);
    },
    reset: (id) => {
      const problem = store(saved.filter((style) => style.id !== id));
      announce(problem ?? (id.startsWith('own-') ? `“${labelOf(id)}” stili silindi` : `“${labelOf(id)}” stili özgün hâline döndü`));
    },
    create: (label) => {
      const editor = editorRef.current;
      const name = label.trim();
      if (!editor) return 'Belge açık değil.';
      if (!name) return 'Stile bir ad yazın.';
      if (list.some((style) => style.label.toLocaleLowerCase('tr') === name.toLocaleLowerCase('tr'))) return 'Bu adda bir stil var.';
      const next = captureTextStyle(editor.state, `own-${crypto.randomUUID().slice(0, 8)}`, name);
      const problem = store([...saved, next]);
      if (problem) return problem;
      applyTextStyle(editor, next.id, resolveTextStyles([...saved, next]));
      announce(`“${name}” stili eklendi`);
      return null;
    },
  };
}
