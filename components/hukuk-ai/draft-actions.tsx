import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useGuest } from '@/components/guest/context';
import { useCaseSelect } from '@/components/tools/udf/case-select';
import { Button } from '@/components/ui/button';
import { WorkspaceDialog } from '@/components/ui/workspace-dialog';
import type { Origin } from '@/lib/hukuk-ai/case-documents';
import type { Turn } from '@/lib/hukuk-ai/context';
import { createDraft, editorContent, plainDraft, withImprint, type Values } from '@/lib/hukuk-ai/draft';
import { saveGuestCopy, saveToCase } from '@/lib/hukuk-ai/draft-store';
import { restoreText } from '@/lib/hukuk-ai/restore';
import { petitionFromNoblerai } from '@/lib/udf/petition-draft';
import { isPetition, petitionContent } from '@/lib/udf/petition-layout';
import { openWithDocument } from '@/lib/udf/document-transfer';

export type Target = { id: string; title: string };
type Message = { text: string; error?: boolean; links: [string, string][] };
export const documentUrl = (caseId: string, documentId: string) =>
  '/api/dashboard/cases/documents/download?caseId=' + encodeURIComponent(caseId) + '&documentId=' + encodeURIComponent(documentId);

/** Dosyası bilinmeyen sonuç için dosya sorar. */
export function CaseChooser({ close, choose }: { close: () => void; choose: (target: Target) => void }) {
  return useGuest() ? <GuestChooser close={close} choose={choose} /> : <MemberChooser close={close} choose={choose} />;
}
function Chooser({ close, submit, disabled, children }: { close: () => void; submit: () => void; disabled: boolean; children: ReactNode }) {
  return (
    <WorkspaceDialog label="Dosya seç" close={close}>
      <form
        className="w-[min(92vw,30rem)] space-y-4 rounded-2xl bg-[var(--surface)] p-5 text-[var(--text)]"
        onKeyDown={(event) => event.key === 'Escape' && event.stopPropagation()}
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          submit();
        }}
      >
        <h2 className="text-lg font-semibold">Hangi dosyaya kaydedilsin?</h2>
        {children}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" onClick={close}>Vazgeç</Button>
          <Button type="submit" disabled={disabled}>Dosyaya kaydet</Button>
        </div>
      </form>
    </WorkspaceDialog>
  );
}
function GuestChooser({ close, choose }: { close: () => void; choose: (target: Target) => void }) {
  const files = useGuest()!.files();
  const [value, setValue] = useState('');
  const file = files.find((item) => item.id === value);
  return (
    <Chooser close={close} disabled={!file} submit={() => file && choose({ id: file.id, title: file.caseCode + ' · ' + file.title })}>
      <label className="block space-y-1 text-sm">
        <span>Dosya</span>
        <select autoFocus required value={value} onChange={(event) => setValue(event.target.value)} className="h-11 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3">
          <option value="">{files.length ? 'Dosya seçin' : 'Önce Dosyalar’dan bir dosya oluşturun'}</option>
          {files.map((item) => (
            <option key={item.id} value={item.id}>{item.caseCode} · {item.title}</option>
          ))}
        </select>
      </label>
    </Chooser>
  );
}
function MemberChooser({ close, choose }: { close: () => void; choose: (target: Target) => void }) {
  const { caseId, field } = useCaseSelect('');
  return (
    <Chooser close={close} disabled={!caseId} submit={() => choose({ id: caseId, title: '' })}>
      {field}
    </Chooser>
  );
}

/** Yanıtı UDF Editörü'ne veya dosyaya aktarır; sonuç mesajı yanıtın altında kalır. */
export function useDraftActions(visitor: boolean) {
  const guest = useGuest();
  const running = useRef(false);
  const [busy, setBusy] = useState('');
  const [messages, setMessages] = useState<Record<string, Message>>({});
  const [asking, setAsking] = useState<{ turn: Turn; origin?: Origin; values?: Values } | null>(null);
  const say = (id: string, message: Message) => setMessages((old) => ({ ...old, [id]: message }));
  async function run(id: string, work: () => Promise<void> | void) {
    // Çift tıklamada ikinci işlem başlamaz.
    if (running.current) return;
    running.current = true;
    setBusy(id);
    try {
      await work();
    } catch (error) {
      say(id, { text: error instanceof Error ? error.message : 'İşlem tamamlanamadı.', error: true, links: [] });
    } finally {
      running.current = false;
      setBusy('');
    }
  }
  const edit = (turn: Turn, origin?: Origin, values?: Values) =>
    run(turn.id, async () => {
      const draft = createDraft(turn, origin?.name, undefined, values);
      // Dilekçe mahkemeye gidecek düzende açılır; künye yalnız diğer yanıtlarda yazılır.
      const petition = isPetition(draft.blocks);
      const blocks = petition ? draft.blocks : withImprint(draft);
      if (!openWithDocument('/tools/udf', draft.name, plainDraft(blocks), { content: petition ? petitionContent(blocks) : editorContent(blocks), caseId: origin?.caseId }))
        throw new Error('UDF Editörü’nü açmak için bu sitenin yeni sekme açmasına izin verin.');
      say(turn.id, { text: '“' + draft.name + '” UDF Editörü’nde yeni sekmede açıldı.', links: [] });
    });
  const petition = (turn: Turn, origin?: Origin, values?: Values) =>
    run(turn.id, () => {
      const real = (text: string) => (values?.real ? restoreText(text, values.vault) : text);
      const { name, content } = petitionFromNoblerai(real(turn.answer), real(turn.question));
      if (!openWithDocument('/tools/udf', name, turn.answer, { content, caseId: origin?.caseId }))
        throw new Error('UDF Editörü’nü açmak için bu sitenin yeni sekme açmasına izin verin.');
      say(turn.id, { text: '“' + name + '” UDF Editörü’nde yeni sekmede açıldı. Eksik bilgileri oradaki karttan tamamlayın.', links: [] });
    });
  const store = (turn: Turn, target: Target, origin?: Origin, values?: Values) =>
    run(turn.id, async () => {
      const draft = createDraft(turn, origin?.name, undefined, values);
      const blocks = withImprint(draft);
      const saved = guest ? saveGuestCopy(guest, target.id, draft.name, plainDraft(blocks)) : await saveToCase(target.id, draft.name, blocks);
      const file = guest?.files().find((item) => item.id === target.id);
      say(turn.id, {
        text:
          (saved.repeated ? 'Bu sonuç dosyada zaten kayıtlı; yeniden eklenmedi.' : '“' + draft.name + '” dosyaya kaydedildi.') +
          (file ? ' Dosya: ' + file.caseCode + ' · ' + file.title + '.' : target.title ? ' Dosya: ' + target.title + '.' : '') +
          (visitor ? ' Örnek dosya yalnızca bu sekmede saklanır.' : ''),
        links: [
          ...(guest ? [] : [['Belgeyi indir', documentUrl(target.id, saved.documentId)] as [string, string]]),
          ['Dosyayı aç', '/dashboard/cases/' + encodeURIComponent(file?.caseCode || target.id) + (guest ? '' : '?sekme=belgeler')],
        ],
      });
    });
  return {
    edit,
    petition,
    save(turn: Turn, origin?: Origin, values?: Values) {
      if (running.current) return;
      if (origin?.caseId) void store(turn, { id: origin.caseId, title: [origin.caseCode, origin.caseTitle].filter(Boolean).join(' · ') }, origin, values);
      else setAsking({ turn, origin, values });
    },
    busy,
    message(id: string) {
      const message = messages[id];
      if (!message && busy !== id) return null;
      return (
        <div className="hai-delivery" role={message?.error ? 'alert' : 'status'}>
          {busy === id ? 'Hazırlanıyor…' : message.text}
          {busy !== id &&
            message.links.map(([label, href]) => (
              // rel="opener": yeni sekme, misafir kayıtlarının (sessionStorage) kopyasını alır.
              <a key={label} href={href} {...(visitor && { target: '_blank', rel: 'opener' })}>
                {label}
                {visitor && <span className="sr-only"> (yeni sekmede)</span>}
              </a>
            ))}
        </div>
      );
    },
    dialog: asking && (
      <CaseChooser
        close={() => setAsking(null)}
        choose={(target) => {
          setAsking(null);
          void store(asking.turn, target, asking.origin, asking.values);
        }}
      />
    ),
  };
}
