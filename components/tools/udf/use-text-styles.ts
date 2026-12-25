'use client';

import { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import type { Editor } from '@tiptap/react';
import { OPEN_STYLE_MENU_EVENT, type StyleActions } from '@/apps/web/lib/editor/styles/actions';
import { applyStyle, captureProps, changeStyles, documentStyles, styleRanges, withStyles } from '@/apps/web/lib/editor/styles/apply';
import { shortcutOf } from '@/apps/web/lib/editor/styles/describe';
import { editorSheet, setTemplate } from '@/apps/web/lib/editor/styles/extension';
import { READY_STYLES, SET_STYLE_IDS, applySet, isReady, isUntouched, styleOfId, type StyleDef, type StyleSet } from '@/apps/web/lib/editor/styles/model';
import { MultiSelection } from '@/apps/web/lib/editor/styles/multi-selection';
import { clearFormatting } from '@/apps/web/lib/editor/word-tools';
import { usePersonalization } from '@/components/personalization/provider';
import { MAX_STYLE_SETS, MAX_TEXT_STYLES, personalizationPatch, type PersonalizationPatch } from '@/lib/personalization/settings';

/** Hesaptaki ayar satırı sınırlıdır; stiller en çok bu kadar yer tutar. */
const MAX_STORED = 9_000;
const sameName = (a: string, b: string) => a.toLocaleLowerCase('tr') === b.toLocaleLowerCase('tr');

export interface StyleTools extends StyleActions {
  /** Kişinin yeni belgelerine gelen stilleri. */
  template: readonly StyleDef[];
  sets: readonly StyleSet[];
  /** Açık düzenleme penceresi. */
  editing: { id: string | null } | null;
  closeEditor: () => void;
  closePanel: () => void;
  /** Kaydedemezse nedenini verir. */
  save: (style: StyleDef) => string | null;
  applySet: (set: StyleSet) => void;
  saveSet: (name: string) => string | null;
  removeSet: (id: string) => void;
  /** Stilleri açık belgeye alır; aynı adlı olanın yerine geçer. */
  copyToDocument: (styles: readonly StyleDef[]) => string | null;
  copyToTemplate: (styles: readonly StyleDef[]) => string | null;
  removeFromDocument: (ids: readonly string[]) => void;
  removeFromTemplate: (ids: readonly string[]) => string | null;
}

/** Belgenin ve kişinin şablonunun stilleri. Şablon üyede hesapta, misafirde bu tarayıcıda durur. */
export function useTextStyles(editorRef: MutableRefObject<Editor | null>, readyEditor: Editor | null, announce: (message: string) => void, isActive: () => boolean): StyleTools {
  const { status, settings, save: saveSettings } = usePersonalization();
  const template = settings.textStyles;
  const sets = settings.styleSets;
  const [panelOpen, setPanelOpen] = useState(false);
  const [editing, setEditing] = useState<{ id: string | null } | null>(null);

  useEffect(() => {
    if (!readyEditor || readyEditor.isDestroyed) return;
    setTemplate(readyEditor, template);
    // Araç çubuğundaki stil adı yeni şablonla yeniden okunsun.
    readyEditor.view.dispatch(readyEditor.state.tr.setMeta('addToHistory', false));
  }, [readyEditor, template]);

  function store(patch: Pick<PersonalizationPatch, 'textStyles' | 'styleSets'>): string | null {
    if (status !== 'ready') return 'Ayarlarınıza ulaşılamadı. Biraz sonra yeniden deneyin.';
    if ((patch.textStyles?.length ?? 0) > MAX_TEXT_STYLES) return `Şablonda en çok ${MAX_TEXT_STYLES} stil saklanabilir.`;
    if ((patch.styleSets?.length ?? 0) > MAX_STYLE_SETS) return `En çok ${MAX_STYLE_SETS} stil seti saklanabilir. Önce birini silin.`;
    if (JSON.stringify([patch.textStyles ?? template, patch.styleSets ?? sets]).length > MAX_STORED) return 'Stilleriniz için ayrılan yer doldu. Kullanmadığınız bir stili veya seti silin.';
    const parsed = personalizationPatch.safeParse(patch);
    if (!parsed.success) return 'Bu stil saklanamıyor. Adını ve değerlerini kontrol edin.';
    saveSettings(parsed.data);
    return null;
  }

  const editor = () => editorRef.current;
  const writable = () => {
    const current = editorRef.current;
    return current?.isEditable ? current : null;
  };
  const find = (id: string) => (editor() ? styleOfId(editorSheet(editor()!), id) : undefined);
  const inTemplate = (style: StyleDef): StyleDef => ({ ...style, scope: 'template' });
  const mergeTemplate = (styles: readonly StyleDef[]) => [...template.filter((item) => !styles.some((style) => style.id === item.id)), ...styles.map(inTemplate)];

  function write(...styles: StyleDef[]) {
    const current = writable();
    if (current) changeStyles(current, template, (own) => withStyles(own, ...styles));
  }

  const actions: StyleTools = {
    template,
    sets,
    panelOpen,
    editing,
    closeEditor: () => {
      setEditing(null);
      // Pencere kapanınca imleç metne döner; yoksa Enter pencereyi açan düğmeye yeniden basar.
      window.requestAnimationFrame(() => editor()?.view.focus());
    },
    closePanel: () => setPanelOpen(false),
    togglePanel: () => setPanelOpen((open) => !open),
    apply: (id) => {
      const current = writable();
      if (!current) return;
      const result = applyStyle(current, editorSheet(current), id);
      if (result === 'select-text') announce('Önce bir yazı seçin');
      if (result === 'select-table') announce('Önce bir tabloya tıklayın');
    },
    update: (id) => {
      const current = writable();
      const style = find(id);
      if (!current || !style) return;
      const sheet = editorSheet(current);
      write({ ...style, props: captureProps(current.state, sheet, style) });
      // Güncellemeyi yaptıran paragraf da bu stile geçer.
      if (style.type === 'paragraph' || style.type === 'linked') applyStyle(current, editorSheet(current), id);
      announce(`“${style.name}” stili güncellendi, belgede bu stildeki her yer değişti`);
    },
    select: (id) => {
      const current = editor();
      if (!current) return;
      const ranges = styleRanges(current.state.doc, editorSheet(current), id);
      if (!ranges.length) return;
      current.view.dispatch(current.state.tr.setSelection(MultiSelection.create(current.state.doc, ranges)).scrollIntoView());
      current.view.focus();
      announce(`${ranges.length} yer seçildi. Vereceğiniz biçim hepsine uygulanır`);
    },
    edit: (id) => setEditing({ id }),
    setVisibility: (id, visibility) => {
      const style = find(id);
      if (!style) return;
      write({ ...style, ...visibility });
      announce(visibility.galleryVisible === false ? `“${style.name}” menüden kaldırıldı. Aramada ve stil panelinde bulunur` : visibility.hideUntilUsed ? `“${style.name}” kullanılana kadar menüde görünmez` : `“${style.name}” menüde görünür`);
    },
    isChanged: (style) => isReady(style.id) && !isUntouched(style),
    remove: (id) => {
      const style = find(id);
      if (!style) return;
      if (isReady(id)) write(styleOfId(READY_STYLES, id)!);
      else {
        if (template.some((item) => item.id === id)) {
          const problem = store({ textStyles: template.filter((item) => item.id !== id) });
          if (problem) return announce(problem);
        }
        actions.removeFromDocument([id]);
      }
      announce(isReady(id) ? `“${style.name}” stili özgün hâline döndü` : `“${style.name}” stili silindi`);
    },
    clear: () => writable() && clearFormatting(writable()!),
    save: (style) => {
      const current = writable();
      if (!current) return 'Belge düzenlenemiyor.';
      const sheet = editorSheet(current);
      if (sheet.some((item) => item.id !== style.id && sameName(item.name, style.name))) return 'Bu adda bir stil var.';
      const clash = sheet.find((item) => item.id !== style.id && item.shortcuts.some((shortcut) => style.shortcuts.includes(shortcut)));
      if (clash) return `Bu kısayol “${clash.name}” stilinde kullanılıyor.`;
      if (style.scope === 'template') {
        const problem = store({ textStyles: mergeTemplate([style]) });
        if (problem) return problem;
      }
      const isNew = !styleOfId(sheet, style.id);
      write(style);
      if (isNew) actions.apply(style.id);
      announce(isNew ? `“${style.name}” stili eklendi` : `“${style.name}” stili kaydedildi`);
      return null;
    },
    saveAsDefaults: () => {
      const current = editor();
      if (!current) return;
      const changed = editorSheet(current).filter((style) => !isUntouched(style));
      announce(store({ textStyles: changed.map(inTemplate) }) ?? 'Bu belgenin stilleri kaydedildi. Yeni belgeleriniz bu stillerle açılır');
    },
    useDefaults: () => {
      const current = writable();
      if (!current) return;
      // Yalnız bu belgede olan stiller silinmez; metin onları kullanıyor olabilir.
      changeStyles(current, template, (own) => ({ list: own.list.filter((style) => !isReady(style.id) && !template.some((item) => item.id === style.id)) }));
      announce(template.length ? 'Varsayılan stilleriniz uygulandı' : 'Kaydettiğiniz varsayılan stil yok, hazır stiller uygulandı');
    },
    resetAll: () => {
      const current = writable();
      if (!current) return;
      const own = editorSheet(current).filter((style) => !isReady(style.id));
      changeStyles(current, template, () => ({ ignoreTemplate: true, list: own }));
      announce('Hazır stiller özgün hâline döndü. Geri almak için Ctrl+Z'.replace('Ctrl+Z', /Mac|iP(hone|ad)/.test(navigator.platform) ? '⌘Z' : 'Ctrl+Z'));
    },
    applySet: (set) => {
      const current = writable();
      if (!current) return;
      write(...applySet(editorSheet(current), set));
      announce(`“${set.name}” seti uygulandı`);
    },
    saveSet: (name) => {
      const current = editor();
      const label = name.trim();
      if (!current) return 'Belge açık değil.';
      if (!label) return 'Sete bir ad yazın.';
      if (sets.some((set) => sameName(set.name, label))) return 'Bu adda bir set var.';
      const sheet = editorSheet(current);
      const styles = SET_STYLE_IDS.map((id) => ({ id, props: styleOfId(sheet, id)!.props }));
      const problem = store({ styleSets: [...sets, { id: `set-${crypto.randomUUID().slice(0, 8)}`, name: label, styles }] });
      if (!problem) announce(`“${label}” seti kaydedildi`);
      return problem;
    },
    removeSet: (id) => {
      const problem = store({ styleSets: sets.filter((set) => set.id !== id) });
      announce(problem ?? 'Set silindi');
    },
    copyToDocument: (styles) => {
      const current = writable();
      if (!current) return 'Belge düzenlenemiyor.';
      const sheet = editorSheet(current);
      write(...styles.map((style) => adopt(style, sheet, styles)));
      return null;
    },
    copyToTemplate: (styles) => store({ textStyles: mergeTemplate(styles.map((style) => adopt(style, [...READY_STYLES, ...template], styles))) }),
    removeFromDocument: (ids) => {
      const current = writable();
      if (current) changeStyles(current, template, (own) => ({ ...own, list: own.list.filter((style) => !ids.includes(style.id)) }));
    },
    removeFromTemplate: (ids) => {
      // Açık belge şablondan aldığı görünümü korusun diye tanım önce belgeye yazılır.
      const current = writable();
      const kept = current ? template.filter((style) => ids.includes(style.id) && !documentStyles(current.state.doc)?.list.some((own) => own.id === style.id) && styleRanges(current.state.doc, editorSheet(current), style.id).length) : [];
      const problem = store({ textStyles: template.filter((style) => !ids.includes(style.id)) });
      if (!problem && kept.length) write(...kept);
      return problem;
    },
  };

  const latest = useRef({ actions, isActive });
  latest.current = { actions, isActive };
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      const current = editorRef.current;
      if (!current || !latest.current.isActive() || window.document.querySelector('dialog[open]')) return;
      const command = event.ctrlKey || event.metaKey;
      const run = (action: () => void) => {
        event.preventDefault();
        event.stopPropagation();
        action();
      };
      if (command && event.shiftKey && !event.altKey && event.code === 'KeyS') return run(() => window.dispatchEvent(new Event(OPEN_STYLE_MENU_EVENT)));
      const target = event.target as Element | null;
      const writing = target instanceof HTMLElement && current.view.dom.contains(target);
      // "Üstü çizili" Ctrl+Shift+S'yi stil menüsüne bıraktı.
      if (writing && current.isEditable && ((event.altKey && event.shiftKey && !command && event.code === 'Digit5') || (event.metaKey && event.shiftKey && !event.altKey && event.code === 'KeyX'))) return run(() => current.chain().focus().toggleStrike().run());
      const shortcut = shortcutOf(event);
      if (shortcut === 'Mod-Alt-Shift-S') return run(() => latest.current.actions.togglePanel());
      if (!shortcut || !writing) return;
      const style = editorSheet(current).find((item) => item.shortcuts.includes(shortcut));
      if (style) run(() => latest.current.actions.apply(style.id));
      // Editörün kendi başlık kısayolları stil adını yazmaz; boş kalan rakamlar bir şey yapmasın.
      else if (/^Mod-Alt-\d$/.test(shortcut)) run(() => undefined);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [editorRef]);

  return actions;
}

/** Başka yerden gelen stil: aynı adlı kendi stilinin yerine geçer, bulunmayan üst stile bağlı kalmaz. */
function adopt(style: StyleDef, target: readonly StyleDef[], coming: readonly StyleDef[]): StyleDef {
  const twin = isReady(style.id) ? undefined : target.find((item) => !isReady(item.id) && sameName(item.name, style.name));
  const known = (id: string | null) => (id && (styleOfId(target, id) || styleOfId(coming, id)) ? id : null);
  const taken = target.some((item) => item.id !== (twin?.id ?? style.id) && item.shortcuts.some((shortcut) => style.shortcuts.includes(shortcut)));
  return { ...style, id: twin?.id ?? style.id, parentStyleId: known(style.parentStyleId) ?? (style.parentStyleId ? 'normal' : null), nextStyleId: known(style.nextStyleId), shortcuts: taken ? [] : style.shortcuts };
}

/** Editörde her değişiklikte yeniden çizdirir; paneller seçimi izler. */
export function useEditorTick(editor: Editor | null): number {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!editor) return;
    let frame = 0;
    const update = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => setTick((value) => value + 1));
    };
    editor.on('transaction', update);
    return () => {
      window.cancelAnimationFrame(frame);
      editor.off('transaction', update);
    };
  }, [editor]);
  return useMemo(() => tick, [tick]);
}
