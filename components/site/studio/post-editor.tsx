'use client';

import { useDeferredValue, useEffect, useMemo, useRef, useState, type ChangeEvent, type CSSProperties } from 'react';
import type { JSONContent } from '@tiptap/core';
import { EditorContent, useEditor } from '@tiptap/react';
import { ArrowLeft, Camera, ExternalLink, FileText, Trash2 } from 'lucide-react';
import { OPEN_FOOTNOTE_EVENT } from '@/apps/web/lib/editor/footnotes';
import { PhotoDialog } from '@/components/personalization/photo-dialog';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { PostPage } from '@/components/site/posts-page';
import { todayKey } from '@/lib/date';
import { siteUrl, type SiteStatus } from '@/lib/site/address';
import { sitePage, type Lang } from '@/lib/site/words';
import { longDate, POST_TYPES, type SiteContent } from '@/lib/site/content';
import { colors, designOf, fontStack, PALETTES } from '@/lib/site/designs';
import { COMMON_AREAS, type SiteDraft } from '@/lib/site/draft';
import { checkPost, postProblems, postState, type PostDraft } from '@/lib/site/post';
import { bodyImages, cleanBody, EMPTY_BODY, excerpt, isEmptyBody, MAX_IMAGES, type Body } from '@/lib/site/post-body';
import { ImportDialog } from './import-dialog';
import { postExtensions } from './post-editor-kit';
import { importDocument, toPicture } from './post-import';
import { PostToolbar } from './post-toolbar';
import { DeviceToggle, PreviewFrame, type Device } from './preview';
import { postImage, usePost } from './use-post';
import './post-editor.css';

const card = 'space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5';
const SAVE_TEXT = { idle: '', saving: 'Kaydediliyor…', saved: 'Taslak kaydedildi.', error: '', stale: '' } as const;

export function PostEditor({ owner, id, start, site, siteContent, authors, status: siteStatus, created, leave }: {
  owner: string;
  /** Boşsa yeni yazıdır. */
  id: string | null;
  /** Belgeden al penceresi açık gelsin. */
  start?: 'belge';
  site: SiteDraft;
  siteContent: Record<Lang, SiteContent>;
  /** Sitedeki ekip; yazar alanında öneri olarak çıkar. */
  authors: string[];
  status: SiteStatus | null;
  created: (id: string) => void;
  leave: () => void;
}) {
  const content = useRef<Body | null>(null);
  const [body, setBody] = useState<Body>(EMPTY_BODY);
  const [view, setView] = useState<'yaz' | 'gor'>('yaz');
  const [device, setDevice] = useState<Device>('pc');
  const [note, setNote] = useState<{ pos: number | null } | null>(null);
  const [importing, setImporting] = useState(start === 'belge');
  const [cover, setCover] = useState<File | null>(null);
  const [imageBusy, setImageBusy] = useState(false);
  const [imageNote, setImageNote] = useState('');
  const [taken, setTaken] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [asking, setAsking] = useState<'publish' | 'close' | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const author = site.kind === 'buro' && !site.name.trim() ? '' : `${site.title === 'Avukat' ? 'Av.' : site.title} ${site.name.trim()}`.trim();
  const { state, status, saveState, message: saveMessage, change, flush, upload, act } = usePost({
    owner, wanted: id, author, created,
    readBody: () => content.current,
  });

  const addImage = useRef<(file: File) => void>(() => {});
  const editor = useEditor({
    immediatelyRender: false,
    extensions: useMemo(postExtensions, []),
    editorProps: {
      attributes: { class: 'post-text', role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Yazının metni', lang: 'tr' },
      handlePaste: (_view, event) => {
        const file = [...(event.clipboardData?.files ?? [])].find((item) => item.type.startsWith('image/'));
        // Word'den kopyalanan metnin yanında resmi de gelir; metin varsa o yapıştırılır.
        if (!file || event.clipboardData?.getData('text/html')) return false;
        addImage.current(file);
        return true;
      },
      handleDrop: (_view, event) => {
        const file = [...(event.dataTransfer?.files ?? [])].find((item) => item.type.startsWith('image/'));
        if (!file) return false;
        event.preventDefault();
        addImage.current(file);
        return true;
      },
      handleClickOn: (_view, _pos, node, nodePos) => {
        if (node.type.name !== 'footnote') return false;
        setNote({ pos: nodePos });
        return true;
      },
    },
    onUpdate: ({ editor: current }) => {
      content.current = current.getJSON() as Body;
      setMessage(null);
      change();
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setBody(cleanBody(content.current)), 400);
    },
  });
  const show = (next: Body) => {
    editor?.commands.setContent(next, false);
    content.current = next;
    setBody(next);
  };
  const ready = status === 'ready' && Boolean(editor);
  const first = useRef<Body | null>(null);
  first.current = state?.body ?? null;
  useEffect(() => {
    if (!ready || !editor || !first.current || content.current) return;
    editor.commands.setContent(first.current, false);
    content.current = first.current;
    setBody(first.current);
  }, [ready, editor]);
  useEffect(() => {
    const open = (event: Event) => setNote({ pos: (event as CustomEvent<{ pos: number }>).detail.pos });
    window.addEventListener(OPEN_FOOTNOTE_EVENT, open);
    return () => {
      window.removeEventListener(OPEN_FOOTNOTE_EVENT, open);
      clearTimeout(timer.current);
    };
  }, []);

  addImage.current = async (file) => {
    if (imageBusy) return;
    setImageNote('');
    if (content.current && bodyImages(cleanBody(content.current)).length >= MAX_IMAGES) return setImageNote(`Bir yazıya en çok ${MAX_IMAGES} görsel eklenebilir.`);
    setImageBusy(true);
    try {
      const image = await upload(await toPicture(file));
      editor?.chain().focus().insertContent({ type: 'image', attrs: { id: image } }).run();
    } catch (reason) {
      setImageNote(reason instanceof Error ? reason.message : 'Görsel eklenemedi.');
    }
    setImageBusy(false);
  };
  async function take(name: string, source: JSONContent) {
    const imported = await importDocument(source, upload);
    if (isEmptyBody(imported.body)) throw new Error('Bu belgede aktarılacak metin bulunamadı.');
    show(imported.body);
    change(state?.post.title.trim() ? {} : { title: (imported.title || name).slice(0, 180) });
    setTaken(imported.notes);
    setMessage(null);
  }

  const post = state?.post;
  const calm = useDeferredValue(body);
  const problems = useMemo(() => (post ? postProblems(post, calm) : []), [post, calm]);
  const findings = useMemo(() => (post ? checkPost(post, calm) : []), [post, calm]);

  if (status === 'missing' || status === 'error')
    return (
      <section className={card}>
        <p role="alert">{status === 'missing' ? 'Bu yazı bulunamadı. Silinmiş olabilir.' : 'Yazı alınamadı. Bağlantınızı kontrol edin.'}</p>
        <Button variant="outline" size="sm" onClick={status === 'missing' ? leave : () => location.reload()}>{status === 'missing' ? 'Yazılara dön' : 'Yeniden dene'}</Button>
      </section>
    );
  if (!state || !post || !editor) return <div role="status" aria-label="Yazı yükleniyor" className="h-80 animate-pulse rounded-2xl bg-[var(--border)]" />;

  const { live, slug, changed } = state;
  const today = todayKey();
  const later = post.date > today;
  const label = postState({ live, changed: changed && Boolean(live) }).label;
  const areas = [...new Set([...site.areas.map((area) => area.name.trim()), ...COMMON_AREAS, post.area].filter(Boolean))];
  const set = (patch: Partial<PostDraft>) => { setMessage(null); change(patch); };
  const problem = (field: string) => problems.find((item) => item.field === field)?.text;
  async function run(kind: 'publish' | 'close') {
    setAsking(null);
    setBusy(true);
    setMessage(null);
    const error = await act(kind);
    setBusy(false);
    if (error) return setMessage({ text: error, error: true });
    if (kind === 'close') return setMessage({ text: 'Yazı yayından kaldırıldı. Taslağı burada duruyor.' });
    setMessage({
      text: !siteStatus?.online ? `Yazı hazır. ${later ? `${longDate(post!.date)} gününden önce görünmez. ` : ''}Siteniz yayına çıkınca ziyaretçiler görür.`
        : later ? `${longDate(post!.date)} günü kendiliğinden yayınlanacak.` : 'Yazı yayınlandı. Ziyaretçiler en geç bir dakika içinde görür.',
    });
  }
  const choose = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) setCover(file);
  };
  const design = designOf(site.design);
  const tones = colors(PALETTES[design.palettes[site.palette] ?? design.palettes[0]]);
  const style = { ...Object.fromEntries(Object.entries(tones).map(([name, value]) => [`--${name}`, value])), '--head': fontStack(design.head), '--body': fontStack(design.body), '--w': design.weight, '--z': 1 } as CSSProperties;
  const open = live && live.date <= today && slug && siteStatus?.online && siteStatus.address;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" size="sm" onClick={() => void flush().then(leave)}><ArrowLeft size={17} aria-hidden />Yazılar</Button>
        <p role="status" className="min-h-5 flex-1 text-sm text-[var(--secondary)]">{SAVE_TEXT[saveState]}</p>
        <div role="group" aria-label="Görünüm" className="inline-flex rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1">
          {([['yaz', 'Yaz'], ['gor', 'Önizle']] as const).map(([key, text]) => (
            <button key={key} type="button" aria-pressed={view === key} onClick={() => { setBody(cleanBody(content.current)); setView(key); }}
              className={`min-h-10 rounded-lg px-4 text-sm font-medium ${view === key ? 'bg-[var(--primary)] text-[var(--on-primary,#fff)]' : ''}`}>{text}</button>
          ))}
        </div>
      </div>
      {saveState === 'error' && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--error)] bg-[var(--surface)] p-4 text-sm">
          <p>Son değişiklik kaydedilemedi. {saveMessage || 'Bağlantınızı kontrol edin.'}</p>
          <Button size="sm" variant="outline" onClick={() => void flush()}>Yeniden kaydet</Button>
        </div>
      )}
      {saveState === 'stale' && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--error)] bg-[var(--surface)] p-4 text-sm">
          <p>Bu yazı başka bir sekmede değişti veya silindi. Buradaki yeni değişiklikler kaydedilmiyor. Kaybetmek istemediğiniz metni kopyalayın.</p>
          <Button size="sm" onClick={() => location.reload()}>Son hâlini aç</Button>
        </div>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 xl:grid-cols-[minmax(0,1fr)_23rem]">
        <div className="min-w-0 space-y-4">
          {view === 'gor' && (
            <div className="space-y-3">
              <DeviceToggle device={device} onChange={setDevice} />
              <PreviewFrame device={device} page={id ?? 'yeni'} label="Yazının görünümü" className="h-[78vh] min-h-[28rem]">
                <PostPage content={siteContent[post.lang]} design={site.design} palette={site.palette} style={style} slug={slug} post={post} body={calm} imageSrc={postImage} prefix="yazi-" />
              </PreviewFrame>
            </div>
          )}
          {/* Önizlemede de kaldırılmaz; geri alma geçmişi ve imleç yerinde kalır. */}
          <div hidden={view === 'gor'} className="space-y-4">
            <section className={card}>
              <div className="space-y-1.5">
                <label htmlFor="yazi-title" className="text-sm font-medium">Başlık</label>
                <Input id="yazi-title" value={post.title} maxLength={180} className="text-lg font-semibold" onChange={(event) => set({ title: event.target.value })} />
              </div>
              <div className="space-y-1.5">
                <div className="flex min-h-8 flex-wrap items-center justify-between gap-2">
                  <label htmlFor="yazi-summary" className="text-sm font-medium">Kısa özet</label>
                  {!post.summary.trim() && excerpt(body) && <Button size="sm" variant="ghost" onClick={() => set({ summary: excerpt(body) })}>İlk paragraftan al</Button>}
                </div>
                <Textarea id="yazi-summary" value={post.summary} maxLength={400} rows={2} className="resize-y" aria-describedby="yazi-summary-not" onChange={(event) => set({ summary: event.target.value })} />
                <p id="yazi-summary-not" className="text-sm text-[var(--secondary)]">Yazı listesinde başlığın altında durur. Boş bırakabilirsiniz.</p>
              </div>
            </section>
            {taken.length > 0 && (
              <div role="status" className="flex items-start justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-sm">
                <div className="space-y-1"><p className="font-semibold">Belge yazıya alındı</p>{taken.map((text) => <p key={text}>{text}</p>)}</div>
                <Button className="shrink-0" size="sm" variant="ghost" onClick={() => setTaken([])}>Tamam</Button>
              </div>
            )}
            <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
              <PostToolbar editor={editor} addImage={(file) => addImage.current(file)} busy={imageBusy} note={note} openNote={() => setNote({ pos: null })} closeNote={() => setNote(null)} />
              <EditorContent editor={editor} />
              <div className="flex flex-wrap items-center gap-3 border-t border-[var(--border)] p-3">
                <Button size="sm" variant="outline" onClick={() => setImporting(true)}><FileText size={16} aria-hidden />UDF veya Word belgesinden al</Button>
                {imageBusy && <p role="status" className="text-sm">Görsel ekleniyor…</p>}
                {imageNote && <p role="alert" className="text-sm text-[var(--error)]">{imageNote}</p>}
              </div>
            </section>
          </div>
        </div>

        <aside aria-label="Yazı ayarları" className="space-y-4">
          <section className={card}>
            <h2 className="text-lg font-semibold">Yayın</h2>
            <p className="text-sm">{label}</p>
            {open && <a className="inline-flex items-center gap-1.5 break-all text-sm font-medium underline" href={`${siteUrl(siteStatus.address!)}${sitePage('posts', post.lang, slug)}`} target="_blank" rel="noreferrer">Yazıyı sitede aç<ExternalLink size={15} aria-label="yeni sekmede açılır" className="shrink-0" /></a>}
            <div className="space-y-1.5">
              <label htmlFor="yazi-date" className="text-sm font-medium">Yayın tarihi</label>
              <Input id="yazi-date" type="date" min="2000-01-01" max="2099-12-31" value={post.date} aria-describedby="yazi-date-not" onChange={(event) => (!event.target.value || /^20\d{2}-/.test(event.target.value)) && set({ date: event.target.value })} />
              <p id="yazi-date-not" className="text-sm text-[var(--secondary)]">{later ? 'Ziyaretçi yazıyı bu günden önce göremez.' : 'İleri bir gün seçerseniz yazı o gün kendiliğinden yayınlanır.'}</p>
            </div>
            {problems.length > 0 && <ul className="list-disc space-y-1 pl-5 text-sm">{problems.map((item) => <li key={item.field}>{item.text}</li>)}</ul>}
            <div className="flex flex-wrap gap-2">
              <Button disabled={busy || problems.length > 0 || saveState === 'stale' || (Boolean(live) && !changed)} className="disabled:opacity-50" onClick={() => (findings.length ? setAsking('publish') : void run('publish'))}>
                {busy ? 'Bekleyin…' : live ? 'Değişiklikleri yayınla' : later ? 'O gün yayınla' : 'Yayınla'}
              </Button>
              {live && <Button variant="outline" disabled={busy} onClick={() => setAsking('close')}>Yayından kaldır</Button>}
            </div>
            {message && <p role={message.error ? 'alert' : 'status'} className={message.error ? 'text-sm text-[var(--error)]' : 'text-sm font-medium'}>{message.text}</p>}
          </section>

          <section className={card}>
            <h2 className="text-lg font-semibold">Kontrol</h2>
            {findings.length ? (
              <ul className="max-h-96 space-y-1.5 overflow-y-auto text-sm" tabIndex={0} aria-label="Uyarılar">
                {findings.map((item, at) => (
                  <li key={at} className="rounded-lg border-l-4 border-[var(--warning,#b45309)] bg-[color-mix(in_srgb,var(--warning,#b45309)_10%,var(--surface))] px-3 py-2 [overflow-wrap:anywhere]"><strong>“{item.found}”</strong> {item.label}, {item.kind.toLocaleLowerCase('tr')}. {item.advice}</li>
                ))}
              </ul>
            ) : <p className="text-sm">Bilinen bir ifadeye veya kişisel numaraya rastlanmadı.</p>}
            <p className="text-sm text-[var(--secondary)]">Reklam yasağı ve kişisel veri için sık görülenler aranır. Yazıda geçen kişi adlarını tanımaz. Uyarı çıkmaması yazının uygun olduğunu garanti etmez, sorumluluk avukattadır.</p>
          </section>

          <section className={card}>
            <h2 className="text-lg font-semibold">Yazı bilgileri</h2>
            {(site.en.on || post.lang === 'en') && (
              <div className="space-y-1.5">
                <label htmlFor="yazi-lang" className="text-sm font-medium">Dil</label>
                <Select id="yazi-lang" value={post.lang} onChange={(event) => set({ lang: event.target.value as PostDraft['lang'] })}><option value="tr">Türkçe</option><option value="en">İngilizce</option></Select>
                <p className="text-sm text-[var(--secondary)]">{post.lang === 'en' ? (site.en.on ? 'Bu yazı sitenizin yalnız İngilizce sürümünde görünür.' : 'İngilizce sürüm kapalı, bu yazı hiçbir yerde görünmez.') : 'Bu yazı sitenizin yalnız Türkçe sürümünde görünür.'}</p>
              </div>
            )}
            <div className="space-y-1.5">
              <label htmlFor="yazi-type" className="text-sm font-medium">Tür</label>
              <Select id="yazi-type" value={post.type} onChange={(event) => set({ type: event.target.value as PostDraft['type'] })}>{POST_TYPES.map((type) => <option key={type}>{type}</option>)}</Select>
            </div>
            {post.type === 'Video' && (
              <div className="space-y-1.5">
                <label htmlFor="yazi-video" className="text-sm font-medium">Videonun adresi</label>
                <Input id="yazi-video" type="url" inputMode="url" value={post.video} maxLength={300} placeholder="https://" aria-invalid={Boolean(problem('video')) || undefined} onChange={(event) => set({ video: event.target.value })} />
                <p className="text-sm text-[var(--secondary)]">Video kendi sitesinde açılır, sizin sayfanıza çerez veya sayaç getirmez.</p>
              </div>
            )}
            {post.type === 'Etkinlik' && (
              <div className="space-y-1.5">
                <label htmlFor="yazi-event" className="text-sm font-medium">Zaman ve yer</label>
                <Input id="yazi-event" value={post.event} maxLength={160} placeholder="Örnek: 15 Ocak 2027, 14.00, Ankara Barosu" onChange={(event) => set({ event: event.target.value })} />
              </div>
            )}
            <div className="space-y-1.5">
              <label htmlFor="yazi-area" className="text-sm font-medium">Alan</label>
              <Select id="yazi-area" value={post.area} onChange={(event) => set({ area: event.target.value })}><option value="">Seçilmedi</option>{areas.map((area) => <option key={area}>{area}</option>)}</Select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="yazi-author" className="text-sm font-medium">Yazar</label>
              <Input id="yazi-author" list="yazi-ekip" value={post.author} maxLength={90} onChange={(event) => set({ author: event.target.value })} />
              <datalist id="yazi-ekip">{authors.map((name) => <option key={name} value={name} />)}</datalist>
            </div>
            <div className="space-y-2">
              <p className="text-sm font-medium">Kapak</p>
              {post.cover && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={postImage(post.cover)} alt="Yazının kapağı" className="aspect-[16/10] w-full rounded-lg border border-[var(--border)] object-cover" />
              )}
              <div className="flex flex-wrap gap-2">
                <input ref={picker} type="file" accept="image/*" hidden data-kind="yazi-kapagi" onChange={choose} />
                <Button size="sm" variant="outline" onClick={() => picker.current?.click()}><Camera size={16} aria-hidden />{post.cover ? 'Değiştir' : 'Kapak yükle'}</Button>
                {post.cover && <Button size="sm" variant="ghost" onClick={() => set({ cover: null })}><Trash2 size={16} aria-hidden />Kaldır</Button>}
              </div>
              {!post.cover && <p className="text-sm text-[var(--secondary)]">Yüklemezseniz listede tasarımın çizimi durur.</p>}
            </div>
          </section>
        </aside>
      </div>

      {cover && <PhotoDialog file={cover} kind="post" close={() => setCover(null)} upload={async (blob) => set({ cover: await upload(blob, true) })} />}
      {importing && <ImportDialog owner={owner} replaces={!isEmptyBody(body)} close={() => setImporting(false)} take={take} />}
      {asking === 'publish' && (
        <ConfirmDialog title={`${findings.length} uyarı var`} action="Yine de yayınla" destructive={false} cancelLabel="Yazıya dön" cancel={() => setAsking(null)} confirm={() => void run('publish')}>
          <p>Yazıda reklam yasağına aykırı görünebilecek ifadeler veya kişisel veri olabilecek bilgiler duruyor.</p>
        </ConfirmDialog>
      )}
      {asking === 'close' && (
        <ConfirmDialog title="Yazı yayından kaldırılsın mı?" action="Yayından kaldır" cancel={() => setAsking(null)} confirm={() => void run('close')}>
          <p>Yazı en geç bir dakika içinde ziyaretçilere kapanır. Taslağı sizde kalır.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
