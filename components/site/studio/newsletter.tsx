'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { formatDateTR, formatDateTimeTR } from '@/lib/date';
import { checkText } from '@/lib/site/ad-check';
import { MAX_MAIL_POSTS, MAX_SUBSCRIBERS, mailingProblem, type Mailing, type NewsletterData } from '@/lib/site/newsletter';
import { shownPosts } from '@/lib/site/post';
import type { Lang } from '@/lib/site/words';
import { ProNote } from './pro-note';
import { SiteTabs } from './tabs';
import { useSiteDraft } from './use-draft';
import { postImage, useSitePosts } from './use-post';

const box = 'space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5';
type Answer = Partial<NewsletterData> & { error?: string; code?: string; progress?: string; data?: NewsletterData };
const line = (mailing: Mailing) =>
  mailing.done ? `${mailing.sent} kişiye gönderildi${mailing.failed ? `, ${mailing.failed} adrese gönderilemedi` : ''}.` : `${mailing.total} kişiden ${mailing.sent + mailing.failed} kişi tamamlandı.`;

export function SiteNewsletter() {
  const { status, account, state } = useSiteDraft();
  const owner = state?.remote ? (account?.id ?? null) : null;
  const { rows, load } = useSitePosts(owner);
  const [data, setData] = useState<NewsletterData | null>(null);
  const [listStatus, setListStatus] = useState<'loading' | 'off' | 'error'>('loading');
  const [lang, setLang] = useState<Lang>('tr');
  const [subject, setSubject] = useState('');
  const [intro, setIntro] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [asking, setAsking] = useState<'send' | { id: string; email: string } | null>(null);
  /** Aynı bülten iki kez başlamasın diye, sonuç gelene kadar aynı kimlikle gönderilir. */
  const key = useRef('');
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => void load(), [load]);
  useEffect(() => {
    if (!owner) return;
    fetch('/api/site/newsletter?owner=' + owner, { cache: 'no-store' }).then(async (response) => {
      const body = (await response.json()) as Answer;
      if (response.ok) setData(body as NewsletterData);
      else setListStatus(body.code === 'STORAGE_OFF' ? 'off' : 'error');
    }).catch(() => setListStatus('error'));
  }, [owner]);

  const posts = useMemo(() => shownPosts(rows ?? [], postImage('')).filter((post) => post.lang === lang), [rows, lang]);
  const findings = useMemo(() => checkText(`${subject}\n${intro}`), [subject, intro]);
  if (status === 'blocked') return <p className={box}>E-bülteni avukat kendi hesabından gönderir. Asistan hesabında bu ekran açılmaz.</p>;
  if (status === 'error' || listStatus === 'error') return <section className={box}><p role="alert">E-bülten bilgileri alınamadı. Bağlantınızı kontrol edin.</p><Button variant="outline" size="sm" onClick={() => location.reload()}>Yeniden dene</Button></section>;
  if (state && (!owner || listStatus === 'off'))
    return (
      <div className="space-y-5"><SiteTabs />
        <section className={box}><h2 className="text-lg font-semibold">E-bülten</h2>
          {account ? <p>Aboneler hesapta saklanır. Hesapta saklama henüz açık değil.</p> : <p>E-bülten göndermek için <a className="font-semibold underline" href="/signup?switch=1">ücretsiz üye olun</a>.</p>}
        </section>
      </div>
    );
  if (!state || !data) return <div role="status" aria-label="E-bülten yükleniyor" className="h-80 animate-pulse rounded-2xl bg-[var(--border)]" />;

  const { draft } = state;
  const readers = data.subscribers.filter((person) => person.lang === lang).length;
  const input = { lang, subject: subject.trim(), intro: intro.trim(), posts: picked };
  const missing = mailingProblem(input);
  const next = data.next[lang];

  async function call(body: object): Promise<Answer | null> {
    try {
      const response = await fetch('/api/site/newsletter?owner=' + owner, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const answer = (await response.json()) as Answer;
      if (answer.data) setData(answer.data);
      if (response.ok) return answer;
      setMessage({ text: answer.error ?? 'Bülten gönderilemedi.', error: true });
    } catch {
      setMessage({ text: 'Bağlantı kesildi. Gönderim başladıysa aşağıda görünür; sayfayı yenileyip bakın.', error: true });
    }
    return null;
  }
  async function test() {
    setBusy(true);
    setMessage(null);
    if (await call({ action: 'test', id: crypto.randomUUID(), mailing: input })) setMessage({ text: `Deneme ${data!.mail} adresine gönderildi. Gelen kutunuza bakın.` });
    setBusy(false);
  }
  /** Gruplar art arda gider; sayfa kapanırsa kalan kısım ertesi gün kendiliğinden tamamlanır. */
  async function send(id: string, first: object) {
    setAsking(null);
    setBusy(true);
    setMessage(null);
    let answer = await call(first);
    const started = Boolean(answer);
    while (answer?.progress === 'more' && alive.current) answer = await call({ action: 'next', id });
    setBusy(false);
    if (started && first && 'mailing' in first) {
      key.current = '';
      setSubject('');
      setIntro('');
      setPicked([]);
    }
    if (answer) setMessage(answer.progress === 'done' ? { text: 'Bülten gönderildi.' } : { text: 'Gönderimin bir bölümü kaldı. Kalan adreslere yarın kendiliğinden gönderilir, isterseniz aşağıdan şimdi sürdürebilirsiniz.' });
  }
  async function remove(id: string) {
    setAsking(null);
    setMessage(null);
    try {
      const response = await fetch(`/api/site/newsletter?owner=${owner}&id=${id}`, { method: 'DELETE' });
      if (!response.ok) throw new Error();
      setData((await response.json()) as NewsletterData);
      setMessage({ text: 'Abone silindi.' });
    } catch {
      setMessage({ text: 'Abone silinemedi. Tekrar deneyin.', error: true });
    }
  }

  return (
    <div className="space-y-5">
      <SiteTabs />
      {message && <p role={message.error ? 'alert' : 'status'} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-sm">{message.text}</p>}
      {state.site && !state.site.pro && <ProNote><p>E-bülten Pro üyelikle çalışır. {data.subscribers.length > 0 ? 'Aboneleriniz saklanır, Pro açılınca gönderime devam edersiniz.' : 'Pro açılınca sitenizde abonelik formu görünür.'}</p></ProNote>}
      {!data.ready && <p className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-sm">E-posta gönderim hizmeti henüz bağlı değil. Bağlanana kadar sitede abonelik formu açılmaz ve bülten gönderilemez.</p>}
      {data.ready && state.site?.pro && !draft.newsletter && <p className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-sm">Sitenizde abonelik kapalı. <Link className="font-semibold underline" href={'/dashboard/site?adim=bilgiler&bolum=bulten' as Route}>İçerik adımında açıp</Link> siteyi yeniden yayınlayın.</p>}
      {data.ready && state.site?.pro && draft.newsletter && !data.open && <p className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-sm">Siteniz yayında değil. Abonelik ve gönderim, site yayınlanınca çalışır.</p>}

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <section className={box}>
          <h2 className="text-lg font-semibold">Yeni bülten</h2>
          {(draft.en.on || lang === 'en') && (
            <div className="space-y-1.5">
              <label htmlFor="bulten-dil" className="text-sm font-medium">Dil</label>
              <Select id="bulten-dil" value={lang} onChange={(event) => { setLang(event.target.value as Lang); setPicked([]); }}><option value="tr">Türkçe</option><option value="en">İngilizce</option></Select>
            </div>
          )}
          <div className="space-y-1.5">
            <label htmlFor="bulten-konu" className="text-sm font-medium">Konu</label>
            <Input id="bulten-konu" value={subject} maxLength={150} lang={lang} placeholder="Örnek: Ocak ayı hukuki gelişmeler" onChange={(event) => setSubject(event.target.value)} />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="bulten-metin" className="text-sm font-medium">Kısa metin</label>
            <Textarea id="bulten-metin" value={intro} maxLength={2000} rows={5} lang={lang} className="resize-y" onChange={(event) => setIntro(event.target.value)} />
          </div>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Bültendeki yazılar</legend>
            {posts.length === 0 && <p className="text-sm text-[var(--secondary)]">Bu dilde yayında yazınız yok.</p>}
            {posts.slice(0, 30).map((post) => (
              <label key={post.id} className="flex cursor-pointer items-start gap-3 rounded-xl border border-[var(--border)] p-3">
                <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--primary)]" checked={picked.includes(post.id)} disabled={!picked.includes(post.id) && picked.length >= MAX_MAIL_POSTS}
                  onChange={(event) => setPicked((current) => (event.target.checked ? [...current, post.id] : current.filter((id) => id !== post.id)))} />
                <span className="min-w-0 [overflow-wrap:anywhere]"><span className="block font-medium">{post.title}</span><span className="block text-sm text-[var(--secondary)]">{post.type}, {formatDateTR(post.date)}</span></span>
              </label>
            ))}
          </fieldset>
          {findings.map((item, at) => <p key={at} className="rounded-lg border-l-4 border-[var(--warning,#b45309)] px-3 py-2 text-sm"><strong>“{item.found}”</strong> {item.kind.toLocaleLowerCase('tr')} sayılabilir. {item.advice}</p>)}
          <p className="text-sm text-[var(--secondary)]">Her bültenin altında adınız, baronuz, iletişim bilgileriniz ve abonelikten çıkma bağlantısı durur. Kimin açtığı veya tıkladığı izlenmez.</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={busy || !data.ready || !data.open || Boolean(missing)} onClick={() => void test()}>Önce kendime gönder</Button>
            <Button disabled={busy || !data.ready || !data.open || Boolean(missing) || Boolean(next) || readers === 0} onClick={() => setAsking('send')}>{busy ? 'Gönderiliyor…' : `${readers} aboneye gönder`}</Button>
          </div>
          {next ? <p className="text-sm">Günde en çok bir bülten gönderilir. Sonraki için: {formatDateTimeTR(next)}</p> : missing && <p className="text-sm text-[var(--secondary)]">{missing}</p>}
        </section>

        <div className="space-y-5">
          <section className={box}>
            <h2 className="text-lg font-semibold">Aboneler ({data.subscribers.length})</h2>
            <p className="text-sm text-[var(--secondary)]">En çok {MAX_SUBSCRIBERS.toLocaleString('tr-TR')} abone olabilir.{data.pending > 0 && ` ${data.pending} kişi e-postasındaki bağlantıyı henüz onaylamadı.`} Listeye elle adres eklenemez, çünkü onay kişinin kendisinden gelmelidir.</p>
            {data.subscribers.length > 0 && (
              <ul tabIndex={0} aria-label="Abone listesi" className="max-h-96 divide-y divide-[var(--border)] overflow-y-auto">
                {data.subscribers.map((person) => (
                  <li key={person.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                    <span className="min-w-0 [overflow-wrap:anywhere]">{person.email}<span className="block text-[var(--secondary)]">{person.lang === 'en' && 'İngilizce, '}{formatDateTR(person.at)}</span></span>
                    <Button size="sm" variant="ghost" aria-label={`Sil: ${person.email}`} onClick={() => setAsking(person)}>Sil</Button>
                  </li>
                ))}
              </ul>
            )}
          </section>
          {data.mailings.length > 0 && (
            <section className={box}>
              <h2 className="text-lg font-semibold">Gönderilenler</h2>
              <ul className="space-y-3">
                {data.mailings.map((mailing) => (
                  <li key={mailing.id} className="text-sm">
                    <p className="font-medium [overflow-wrap:anywhere]">{mailing.subject}</p>
                    <p className="text-[var(--secondary)]">{formatDateTimeTR(mailing.at)}. {line(mailing)}</p>
                    {!mailing.done && data.ready && <Button size="sm" variant="outline" className="mt-2" disabled={busy} onClick={() => void send(mailing.id, { action: 'next', id: mailing.id })}>Gönderimi sürdür</Button>}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>

      {asking === 'send' && (
        <ConfirmDialog title={`${readers} aboneye gönderilsin mi?`} action="Gönder" destructive={false} cancel={() => setAsking(null)} confirm={() => { key.current ||= crypto.randomUUID(); void send(key.current, { action: 'send', id: key.current, mailing: input }); }}>
          <p>“{input.subject}” konulu bülten gönderilir. Gönderilen e-posta geri alınamaz.</p>
          {findings.length > 0 && <p>Metinde reklam yasağına aykırı görünebilecek {findings.length} ifade var.</p>}
        </ConfirmDialog>
      )}
      {asking && asking !== 'send' && (
        <ConfirmDialog title="Abone silinsin mi?" action="Aboneyi sil" cancel={() => setAsking(null)} confirm={() => void remove(asking.id)}>
          <p>{asking.email} ve onay kaydı silinir. Bu işlem geri alınamaz.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
