'use client';
import { useEffect, useRef, useState } from 'react';
import type { Block, Run } from '@/lib/hukuk-ai/draft';
import { isImprint } from '@/lib/hukuk-ai/draft';
import { editorEntry, restoreEditorTitles, saveToCase, type EditorEntry } from '@/lib/hukuk-ai/draft-store';
import { CaseChooser, documentUrl } from './draft-actions';

/** Listede künye yerine belge adı görünsün diye editörün dizini açılmadan önce düzeltilir. */
export function EditorTitles() {
  useState(() => {
    if (typeof window !== 'undefined') restoreEditorTitles();
  });
  return null;
}

function runsOf(node: Element): Run[] {
  const found: Run[] = [];
  const walk = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const text = walk.currentNode.textContent || '';
    if (text) found.push({ text, bold: Boolean(walk.currentNode.parentElement?.closest('strong,b')) || undefined });
  }
  return found;
}
/** Düzenleyicide o an görünen metin; henüz otomatik kaydedilmemiş değişiklikler de dahildir. */
export function editorBlocks(root: Element): Block[] {
  const blocks: Block[] = [];
  const add = (node: Element, prefix = '') => {
    const runs = runsOf(node);
    const text = runs.map((run) => run.text).join('');
    if (!text.trim()) return;
    if (prefix) runs.unshift({ text: prefix });
    blocks.push({
      kind: /^H[1-6]$/.test(node.tagName) ? 'heading' : 'paragraph',
      center: (node as HTMLElement).style?.textAlign === 'center' || undefined,
      note: (!blocks.length && isImprint(text)) || undefined,
      runs,
    });
  };
  const visit = (node: Element) => {
    if (/^(?:UL|OL)$/.test(node.tagName)) {
      let number = Number(node.getAttribute('start')) || 1;
      for (const item of node.children) {
        const [first, ...rest] = item.children.length ? Array.from(item.children) : [item];
        add(first, node.tagName === 'OL' ? number++ + '. ' : '• ');
        rest.forEach(visit);
      }
    } else if (node.tagName === 'TABLE') {
      const rows = Array.from(node.querySelectorAll('tr'), (row) => Array.from(row.children, runsOf)).filter((row) => row.some((cell) => cell.some((run) => run.text.trim())));
      if (rows.length) blocks.push({ kind: 'table', runs: [], rows });
    } else if (/^(?:P|H[1-6]|PRE)$/.test(node.tagName) || !node.children.length) add(node);
    else Array.from(node.children).forEach(visit);
  };
  Array.from(root.children).forEach(visit);
  return blocks;
}

/** Noblerai'den gelen belgede kayıt yerini yazar ve düzenlenmiş hâli dosyaya ekler. */
export function EditorDraftBar({ documentId }: { documentId: string }) {
  const [entry, setEntry] = useState<EditorEntry | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [hidden, hide] = useState(false);
  const running = useRef(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean; caseId?: string; documentId?: string } | null>(null);
  useEffect(() => setEntry(editorEntry(documentId)), [documentId]);
  if (!entry || hidden) return null;
  async function save(caseId: string) {
    if (running.current || !entry) return;
    running.current = true;
    setBusy(true);
    setMessage(null);
    try {
      const root = document.querySelector('.ProseMirror');
      const blocks = root ? editorBlocks(root) : [];
      if (!blocks.length) throw new Error('Belgede kaydedilecek metin yok.');
      const saved = await saveToCase(caseId, entry.name, blocks);
      setMessage({
        text: saved.repeated ? 'Belgenin bu hâli dosyada zaten kayıtlı.' : 'Belgenin bu hâli dosyaya kaydedildi.',
        caseId,
        documentId: saved.documentId,
      });
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : 'Belge kaydedilemedi.', error: true });
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  return (
    <aside
      aria-label="Noblerai taslağı"
      className="fixed bottom-3 left-3 z-40 flex max-w-[min(34rem,calc(100vw-7.5rem))] flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-sm text-[var(--text)] shadow-lg print:hidden"
    >
      <p>{entry.local ? 'Bu belge yalnızca bu tarayıcıda saklanıyor.' : 'Bu belge Belgeler hesabınızda saklanıyor.'}</p>
      <button
        type="button"
        disabled={busy}
        className="min-h-10 rounded-lg bg-[var(--primary)] px-3 font-semibold text-white disabled:opacity-60"
        onClick={() => (entry.caseId ? void save(entry.caseId) : setChoosing(true))}
      >
        {busy ? 'Kaydediliyor…' : 'Dosyaya kaydet'}
      </button>
      <button type="button" className="min-h-10 px-2 underline" onClick={() => hide(true)}>
        Gizle<span className="sr-only">: Noblerai taslağı çubuğu</span>
      </button>
      {message && (
        <p role={message.error ? 'alert' : 'status'} className="flex flex-wrap gap-x-3">
          {message.text}
          {message.caseId && message.documentId && (
            <>
              <a className="underline" href={documentUrl(message.caseId, message.documentId)}>Belgeyi indir</a>
              <a className="underline" href={'/dashboard/cases/' + encodeURIComponent(message.caseId) + '?sekme=belgeler'}>Dosyayı aç</a>
            </>
          )}
        </p>
      )}
      {choosing && (
        <CaseChooser
          close={() => setChoosing(false)}
          choose={(target) => {
            setChoosing(false);
            void save(target.id);
          }}
        />
      )}
    </aside>
  );
}
