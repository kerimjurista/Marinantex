import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useFieldErrors } from '@/components/ui/field-errors';
import { guessKind, linkTag, maskRest, maskSelection, maskSummary, maskSuspects, openTag, roleConflicts, separateTag, settleTag, suspectPlaces, type Masked, type Vault } from '@/lib/hukuk-ai/pseudonyms';
import { approvalProblem, riskRanges } from '@/lib/hukuk-ai/redact';
import { restoreReport } from '@/lib/hukuk-ai/restore';
import { kinds, tagsIn, type Kind } from '@/lib/hukuk-ai/tags';
import { Sheet } from './sheet';

const names: Record<Kind, string> = { KİŞİ: 'Kişi', ŞİRKET: 'Şirket', TCKN: 'TCKN', IBAN: 'IBAN', TELEFON: 'Telefon', 'E-POSTA': 'E-posta', ADRES: 'Adres', 'DOSYA NO': 'Dosya no', BİLGİ: 'Diğer bilgi' };

/** Gönderilecek maskeli metin. Onaylanana kadar hiçbir istek çıkmaz; maskesiz gönderme seçeneği yoktur. */
export function MaskReview({
  title,
  intro,
  label,
  note,
  action,
  initial,
  rows = 11,
  limit,
  close,
  approve,
}: {
  title: string;
  intro?: ReactNode;
  label: string;
  note: string;
  action: string;
  initial: Masked;
  rows?: number;
  limit?: number;
  close: () => void;
  approve: (result: Masked) => void;
}) {
  const [{ text, vault, suspects = [] }, setState] = useState(initial);
  const [kind, setKind] = useState<Kind | ''>('');
  const [said, say] = useState<{ text: string; error?: boolean }>({ text: '' });
  const field = useRef<HTMLTextAreaElement>(null);
  // Pencere açılınca ilk düğmeye değil metne odaklanılır.
  useEffect(() => field.current?.focus(), []);
  const problems = useFieldErrors();
  const checked = useDeferredValue(text);
  // Yanıtlanan sorunun düğmesi kalkınca odak metne döner; sayfanın başına düşmez.
  useEffect(() => {
    if (document.activeElement === document.body) field.current?.focus();
  }, [said, checked]);
  const risks = useMemo(() => riskRanges(checked), [checked]);
  const used = useMemo(() => tagsIn(checked), [checked]);
  const entities = vault.entities.filter((entity) => used.has(entity.tag));
  const doubts = useMemo(() => suspectPlaces(checked, suspects), [checked, suspects]);
  const conflicts = useMemo(() => roleConflicts(checked, vault), [checked, vault]);
  const valueOf = (tag: string) => vault.entities.find((entity) => entity.tag === tag)?.value ?? tag;
  const unsure = entities.filter((entity) => entity.candidates?.length);
  function show(start: number, end: number) {
    const node = field.current;
    if (!node || start < 0) return;
    node.focus();
    node.setSelectionRange(start, end);
    // Tarayıcı seçimi kendiliğinden görünür alana kaydırmaz.
    node.scrollTop = Math.max(0, (start / Math.max(1, text.length)) * node.scrollHeight - node.clientHeight / 2);
  }
  function change(next: { text: string; vault?: Vault; suspects?: string[] }, message: string) {
    setState({ text: next.text, vault: next.vault ?? vault, suspects: next.suspects ?? suspects });
    say({ text: message });
  }
  function maskChosen() {
    const node = field.current;
    const value = node ? text.slice(node.selectionStart, node.selectionEnd) : '';
    if (!value.trim()) return say({ text: 'Önce metinde maskelenecek bölümü seçin.', error: true });
    const next = maskSelection(text, vault, value, kind || guessKind(value));
    if (next.text === text) return say({ text: 'Seçim maskelenemedi. Etiketleri seçime katmadan yeniden deneyin.', error: true });
    change(next, 'Seçilen bölüm maskelendi.');
  }
  return (
    <Sheet title={title} close={close} wide>
      {intro}
      <p className="hai-warn">Bu metin Google’a (Gemini, yanıt vermezse Gemma) gönderilir ve model geliştirmede kullanılabilir. Kalan kişisel bilgileri silin.</p>
      <p className="hai-summary">
        <b role="status">{maskSummary(checked)}</b> Maskeleme bazı bilgileri kaçırabilir; göndermeden önce metni okuyun.
      </p>
      {conflicts.map(({ tag, roles: [first, second] }) => (
        <div key={tag + first + second} className="hai-risks hai-ask" role="group" aria-label={'Aynı kişi mi? ' + valueOf(tag)}>
          <span role="alert">
            <b>Aynı kişi mi?</b> “{valueOf(tag)}” hem {first} hem {second} olarak geçiyor ve tek etiket aldı: {tag}
          </span>
          <button type="button" className="hai-mask" onClick={() => change(separateTag(text, vault, tag, second), second + ' olarak geçen “' + valueOf(tag) + '” ayrı etiketlendi.')}>Farklı kişiler, ayır</button>
          <button type="button" onClick={() => change({ text, vault: settleTag(vault, tag, true) }, '“' + valueOf(tag) + '” tek kişi olarak bırakıldı.')}>Aynı kişi</button>
        </div>
      ))}
      {risks.length > 0 && (
        <div className="hai-risks" role="group" aria-label="Kişisel bilgi olabilecek bölümler">
          <span>{risks.length} bölümde kişisel bilgi olabilir:</span>
          {risks.slice(0, 6).map((risk) => (
            <button type="button" key={risk.start} onClick={() => show(risk.start, risk.end)}>
              {checked.slice(risk.start, risk.end).replace(/\s+/g, ' ').slice(0, 32)}
            </button>
          ))}
          <button type="button" className="hai-mask" onClick={() => change(maskRest(text, vault), 'İşaretli bölümler maskelendi.')}>Tümünü maskele</button>
        </div>
      )}
      {doubts.length > 0 && (
        <div className="hai-risks" role="group" aria-label="Ad olabilecek sözcükler">
          <span>Ad olabilir, maskelenmedi:</span>
          {doubts.slice(0, 12).map((doubt) => (
            <button type="button" key={doubt.start} onClick={() => show(doubt.start, doubt.end)}>{doubt.word}</button>
          ))}
          {doubts.length > 12 && <span>ve {doubts.length - 12} sözcük daha</span>}
          <button type="button" className="hai-mask" onClick={() => change({ ...maskSuspects(text, vault, suspects), suspects: [] }, 'Ad olabilecek sözcükler maskelendi.')}>Hepsini maskele</button>
          <button type="button" onClick={() => change({ text, suspects: [] }, 'Bu sözcükler metinde bırakıldı.')}>Ad değil</button>
        </div>
      )}
      {unsure.map((entity) => (
        <div key={entity.tag} className="hai-risks" role="group" aria-label={'Aynı kişi mi? ' + entity.value}>
          <span>
            <b>Aynı kişi mi?</b> “{entity.value}{entity.roles?.length ? '” (' + entity.roles.join(', ') + ')' : '”'} ayrı etiketlendi: {entity.tag}
          </span>
          {entity.candidates!.map((tag) => {
            const person = vault.entities.find((item) => item.tag === tag);
            return (
              person && (
                <button type="button" key={tag} onClick={() => change({ text: linkTag(text, entity.tag, tag), vault: settleTag(vault, tag, true) }, entity.tag + ' yerine ' + tag + ' yazıldı.')}>
                  Evet, {person.value}{person.roles?.length ? ' (' + person.roles.join(', ') + ')' : ''}
                </button>
              )
            );
          })}
          <button type="button" onClick={() => change({ text, vault: settleTag(vault, entity.tag, false) }, '“' + entity.value + '” ayrı kişi olarak bırakıldı.')}>Hayır, ayrı kişi</button>
        </div>
      ))}
      <label htmlFor="hai-review-text" className="hai-label">{label}</label>
      <textarea
        id="hai-review-text"
        ref={field}
        rows={rows}
        {...problems.field('content')}
        value={text}
        onChange={(event) => setState({ text: event.target.value, vault, suspects })}
      />
      {problems.message('content')}
      <div className="hai-pick">
        <span id="hai-pick-help">Kaçan bilgiyi metinde seçin:</span>
        <select aria-label="Seçilen bilginin türü" value={kind} onChange={(event) => setKind(event.target.value as Kind | '')}>
          <option value="">Türü otomatik belirle</option>
          {kinds.map((item) => (
            <option key={item} value={item}>{names[item]}</option>
          ))}
        </select>
        <button type="button" aria-describedby="hai-pick-help" onMouseDown={(event) => event.preventDefault()} onClick={maskChosen}>Maskele</button>
      </div>
      <p role={said.error ? 'alert' : 'status'} className={said.error ? 'hai-alert hai-count' : 'hai-count'}>{said.text}</p>
      {entities.length > 0 && (
        <details className="hai-entities">
          <summary>Etiketlerin karşılıkları ({entities.length})</summary>
          <ul>
            {entities.map((entity) => (
              <li key={entity.tag}>
                <button type="button" title="Metinde göster" onClick={() => show(text.indexOf(entity.tag), text.indexOf(entity.tag) + entity.tag.length)}>{entity.tag}</button>
                <span>{entity.value}</span>
                <button
                  type="button"
                  onClick={() => {
                    const result = openTag(text, vault, entity.tag);
                    if ('reason' in result) say({ text: result.reason, error: true });
                    else change(result, '“' + entity.value + '” geri açıldı.');
                  }}
                >
                  Geri aç<span className="sr-only">: {entity.value}</span>
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
      <p className="hai-count">Karşılıklar yalnızca bu sekmenin belleğinde durur, sunucuya gitmez. Sayfa yenilenince silinir ve geri yerleştirilemez.</p>
      <p>{note}</p>
      <footer>
        <button type="button" onClick={close}>Vazgeç</button>
        <button
          type="button"
          className="hai-main"
          onClick={() => {
            if (conflicts.length) return say({ text: 'Önce yukarıdaki “Aynı kişi mi?” sorusunu yanıtlayın: ' + valueOf(conflicts[0].tag) + '.', error: true });
            if (!problems.check({ content: approvalProblem(text, limit) })) approve({ text: text.trim(), vault });
          }}
        >
          {action}
        </button>
      </footer>
    </Sheet>
  );
}

/** Aktarma ve indirmeden önce sorulur. */
export function ExportChoice({ text, vault, close, choose }: { text: string; vault: Vault; close: () => void; choose: (real: boolean) => void }) {
  const { unknown, unsure } = restoreReport(text, vault);
  return (
    <Sheet title="Hangi bilgilerle aktarılsın?" close={close}>
      <p>“Gerçek bilgilerle” seçerseniz adlar ve diğer bilgiler bu cihazda metne yazılır. Oluşan belge kaydedildiği yerde bu bilgilerle saklanır.</p>
      {unknown.length > 0 && <p>Karşılığı bilinmediği için doldurulmayacak: {unknown.join(', ')}</p>}
      {unsure > 0 && <p>{unsure} yerde ekin uyumundan emin olunamadı. Bu yerler “[eki kontrol edin]” ile işaretlenir.</p>}
      <footer>
        <button type="button" onClick={close}>Vazgeç</button>
        <button type="button" onClick={() => choose(false)}>Maskeli</button>
        <button type="button" className="hai-main" onClick={() => choose(true)}>Gerçek bilgilerle</button>
      </footer>
    </Sheet>
  );
}
