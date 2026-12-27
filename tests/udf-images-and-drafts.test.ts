import { getSchema, type Editor } from '@tiptap/core';
import Image from '@tiptap/extension-image';
import StarterKit from '@tiptap/starter-kit';
import { EditorState, NodeSelection } from '@tiptap/pm/state';
import type { JSONContent } from '@tiptap/react';
import { describe, expect, it, vi } from 'vitest';
import { fitWithin, needsRedraw } from '@/apps/web/lib/editor/image-file';
import { insertImage } from '@/apps/web/lib/editor/insert-image';
import { blankLines } from '@/apps/web/lib/editor/pagination';
import { AccountStorageError, saveDraftToAccount } from '@/components/tools/udf/account-drafts';
import { guardNavigation, leavePage } from '@/lib/navigation-guard';
import { STORE_LIMIT, keepRecent, readDocuments, sameContent, writeDraftText } from '@/lib/udf/browser-documents';
import { isImageFile, planDrop } from '@/lib/udf/dropped-files';
import { hasPackedImages, ImageKeeper, packImages, restoreImages, sweepImages, type ImageRecord, type ImageStore } from '@/lib/udf/image-vault';

const schema = getSchema([StarterKit, Image]);
const file = (name: string, type = '') => ({ name, type });
const photo = (size = 12 * 1024 * 1024, fill = 'A') => `data:image/jpeg;base64,${fill.repeat(size)}`;
const doc = (...images: string[]): JSONContent => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Önemli metin' }] }, ...images.map((src) => ({ type: 'image', attrs: { src } }))],
});

describe('editöre bırakılan dosya', () => {
  const opens = (name: string) => /\.(udf|docx|pdf|png|jpe?g)$/i.test(name);
  const drop = (files: Array<{ name: string; type: string }>, editing = true, locked = false) => planDrop(files, { editing, locked, opens });

  it('açık belgeye bırakılan görselin yazısı okunmaz, görsel eklenir', () => {
    const images = [file('fatura.png', 'image/png'), file('imza.jpg', 'image/jpeg')];
    expect(drop(images)).toEqual({ kind: 'insert', images });
  });
  it('açık belge yoksa sorar', () => expect(drop([file('fatura.png')], false)).toEqual({ kind: 'ask', image: file('fatura.png') }));
  it('salt okunur belgeye eklemez', () => expect(drop([file('a.png')], true, true)).toEqual({ kind: 'refuse', reason: 'locked' }));
  it('belge dosyasını açar', () => expect(drop([file('a.png'), file('dilekçe.udf')])).toEqual({ kind: 'open', file: file('dilekçe.udf') }));
  it('tanımadığı dosyayı geri çevirir', () => expect(drop([file('a.zip')])).toEqual({ kind: 'refuse', reason: 'unknown' }));
  it('türü bildirilmeyen telefon fotoğrafını tanır', () => expect(isImageFile(file('IMG_1.HEIC'))).toBe(true));
});

describe('görsel ekleme', () => {
  const editorOf = (content: object[], select?: number) => {
    const start = EditorState.create({ doc: schema.nodeFromJSON({ type: 'doc', content }) });
    const editor = {
      state: select === undefined ? start : start.apply(start.tr.setSelection(NodeSelection.create(start.doc, select))),
      view: {
        focus() {},
        dispatch(tr: EditorState['tr']) {
          editor.state = editor.state.apply(tr);
        },
      },
    };
    return editor;
  };
  const shape = (editor: { state: EditorState }) => editor.state.doc.content.content.map((node) => (node.type.name === 'image' ? node.attrs.src : node.textContent));
  const p = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] });

  it('bırakılan yere, paragrafların arasına girer', () => {
    const editor = editorOf([p('bir'), p('iki')]);
    insertImage(editor as unknown as Editor, 'x', 4, true);
    expect(shape(editor)).toEqual(['bir', 'x', 'iki']);
  });
  it('seçili görselin üstüne yazmaz', () => {
    const editor = editorOf([{ type: 'image', attrs: { src: 'ilk' } }, p('son')], 0);
    insertImage(editor as unknown as Editor, 'ikinci', null, true);
    expect(shape(editor)).toEqual(['ilk', 'ikinci', 'son']);
  });
  it('yalnız büyük veya UDF’ye yazılamayan görseli yeniden çizer', () => {
    expect(needsRedraw({ size: 12 * 1024 * 1024, type: 'image/jpeg' })).toBe(true);
    expect(needsRedraw({ size: 1000, type: 'image/webp' })).toBe(true);
    expect(needsRedraw({ size: 1000, type: 'image/png' })).toBe(false);
    expect(fitWithin(6000, 3000)).toEqual({ width: 2480, height: 1240 });
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
  });
});

describe('boş satırlar', () => {
  it('Shift+Enter ile açılan boş satırları bulur, dolu satırı saymaz', () => {
    const br = { type: 'hardBreak' };
    const text = (value: string) => ({ type: 'text', text: value });
    const at = (...content: object[]) => blankLines(schema.nodeFromJSON({ type: 'doc', content: [{ type: 'paragraph', content }] }));
    expect(at(text('a'), br, text('b'))).toEqual([]);
    expect(at(text('a'), br, br, text('b'))).toEqual([3]);
    expect(at(text('a'), br, br)).toEqual([3, 4]);
  });
});

function imageStore(works = true) {
  const records = new Map<string, ImageRecord>();
  const store: ImageStore = {
    put: async (items) => {
      if (!works) throw new Error('QuotaExceededError');
      for (const item of items) records.set(item.id, item);
    },
    get: async (ids) => ids.flatMap((id) => records.get(id) ?? []),
    list: async () => [...records.values()].map(({ id, at }) => ({ id, at })),
    remove: async (ids) => ids.forEach((id) => records.delete(id)),
  };
  return { records, store };
}

function memoryStore(limit = 5_200_000) {
  const values = new Map<string, string>();
  return {
    values,
    get length() {
      return values.size;
    },
    key: (index: number) => [...values.keys()][index] ?? null,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      const others = [...values].reduce((sum, [other, text]) => sum + (other === key ? 0 : text.length), 0);
      if (others + value.length > limit) throw new Error('QuotaExceededError');
      values.set(key, value);
    },
  };
}

describe('büyük görselli taslak', () => {
  it('12 MB’lık görselle tarayıcıya sığar ve eksiksiz geri gelir', async () => {
    const { store } = imageStore();
    const local = memoryStore();
    const content = doc(photo());
    expect(writeDraftText(local, 'taslak', JSON.stringify({ content }), 'son', 'çöp')).toBe(false);

    const packed = packImages(content);
    expect(await new ImageKeeper(store).keep(packed.images)).toBe(true);
    expect(writeDraftText(local, 'taslak', JSON.stringify({ content: packed.content }), 'son', 'çöp')).toBe(true);
    const saved = (JSON.parse(local.getItem('taslak')!) as { content: JSONContent }).content;
    expect(hasPackedImages(saved)).toBe(true);
    expect(await restoreImages(saved, store)).toEqual({ content, missing: 0 });
  });

  it('küçük görseli ve kullanıcının yazdığı metni değiştirmez', () => {
    const content = { ...doc('data:image/png;base64,AAAA'), content: [{ type: 'text', text: photo(40_000) }] };
    expect(packImages(content).content).toBe(content);
  });

  it('depo kapalıysa kaydedildi demez', async () => {
    const keeper = new ImageKeeper(imageStore(false).store);
    const { images } = packImages(doc(photo(40_000)));
    expect(await keeper.keep(images)).toBe(false);
    expect(keeper.holds(images)).toBe(false);
  });

  it('bulunamayan görseli sayar', async () => {
    expect((await restoreImages(packImages(doc(photo(40_000))).content, imageStore().store)).missing).toBe(1);
  });

  it('ayrılmış ve ayrılmamış aynı belgeyi bir sayar', () => {
    const content = doc(photo(40_000));
    expect(sameContent(packImages(content).content, content)).toBe(true);
    expect(sameContent(packImages(content).content, doc(photo(40_000, 'B')))).toBe(false);
  });

  it('yalnız hiçbir kayıtta geçmeyen eski görseli siler', async () => {
    const { records, store } = imageStore();
    const kept = packImages(doc(photo(40_000)));
    const lost = packImages(doc(photo(40_000, 'B')));
    const keeper = new ImageKeeper(store);
    await keeper.keep(kept.images);
    await keeper.keep(lost.images);
    const local = memoryStore();
    local.setItem('lexlieu:udf-recent:x', JSON.stringify(kept.content));
    expect(await sweepImages(local, store)).toBe(0);
    expect(await sweepImages(local, store, Date.now() + 2 * 24 * 60 * 60 * 1000)).toBe(1);
    expect([...records.keys()]).toEqual([...kept.images.keys()]);
  });

  it('hiç sığmayacak belge için eski belgeleri ve çöp kutusunu silmez', () => {
    const local = memoryStore();
    const old = { id: 'eski', name: 'eski', content: doc(), savedAt: '2026-12-22T10:00:00.000Z' };
    local.setItem('son', JSON.stringify([old]));
    local.setItem('çöp', JSON.stringify([old]));
    expect(writeDraftText(local, 'taslak', 'x'.repeat(STORE_LIMIT + 1), 'son', 'çöp')).toBe(false);
    expect(keepRecent(local, 'son', { ...old, id: 'yeni', content: doc(photo(STORE_LIMIT)) }, 'çöp')).toBe(false);
    expect(readDocuments(local, 'son')).toHaveLength(1);
    expect(readDocuments(local, 'çöp')).toHaveLength(1);
  });

  it('hesaba sığmayacak belgeyi yollamadan söyler', async () => {
    const send = vi.spyOn(globalThis, 'fetch');
    const failure = await saveDraftToAccount({ id: 'x', revision: 0, name: 'x', content: doc(photo()), keepPrevious: false }).catch((cause: unknown) => cause);
    expect(failure).toBeInstanceOf(AccountStorageError);
    expect((failure as AccountStorageError).code).toBe('TOO_LARGE');
    expect(send).not.toHaveBeenCalled();
    send.mockRestore();
  });
});

describe('sayfadan çıkış koruması', () => {
  it('koruma varken geçişi ona bırakır, kalkınca doğrudan geçer', () => {
    const go = vi.fn();
    const guard = vi.fn();
    const release = guardNavigation(guard);
    leavePage(go);
    expect(go).not.toHaveBeenCalled();
    expect(guard).toHaveBeenCalledWith(go);
    release();
    leavePage(go);
    expect(go).toHaveBeenCalledOnce();
  });
});
