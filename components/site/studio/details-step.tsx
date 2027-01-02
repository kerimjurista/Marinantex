'use client';

import { useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { Camera, Plus, Trash2 } from 'lucide-react';
import { PhotoDialog } from '@/components/personalization/photo-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import type { DraftFinding } from '@/lib/site/ad-check';
import type { SiteContent } from '@/lib/site/content';
import {
  AREAS_EN, COMMON_AREAS, MAX_ABOUT, MAX_AREAS, MAX_CAREER, SITE_FIELDS, SITE_TITLES, profileChanges, profileFieldLabel, shows,
  type DraftProblem, type LiveCopy, type ProfileSource, type SiteDraft, type SiteField,
} from '@/lib/site/draft';
import { cn } from '@/lib/utils';
import { CareerPart } from './career-part';
import { ExtrasPart } from './extras-part';
import { card, Check, Findings, hint, labelClass, moved, PartHead, RowTools, Shown } from './fields';
import { MenuPart } from './menu-part';
import type { Part } from './sections';

type Props = {
  /** Ekranda duran bölüm. */
  part: Part;
  pro: boolean;
  live: LiveCopy | null;
  /** Menü listesi için Türkçe içerik. */
  content: SiteContent;
  /** Açık duran kendi sayfası veya bölümü. */
  extra: string | null;
  openExtra: (id: string | null) => void;
  draft: SiteDraft;
  source: ProfileSource;
  problems: DraftProblem[];
  findings: DraftFinding[];
  change: (patch: Partial<SiteDraft>) => void;
  /** Fotoğraf yalnız hesapta saklanır. */
  owner: string | null;
  profilePhoto: string | null;
  /** Geniş fotoğrafın seçili tasarımdaki yeri; yoksa null. */
  scenePlace: 'hero' | 'about' | null;
};

export function DetailsStep({ part, live, content, extra, openExtra, draft, pro, source, problems, findings, change, owner, profilePhoto, scenePlace }: Props) {
  const proHint = pro ? '' : ' Ziyaretçiler bunu Pro üyelikle görür.';
  const [touched, setTouched] = useState<ReadonlySet<string>>(new Set());
  const [file, setFile] = useState<{ file: File; kind: 'site' | 'scene' } | null>(null);
  const [sceneNote, setSceneNote] = useState('');
  const [photoNote, setPhotoNote] = useState('');
  const picker = useRef<HTMLInputElement>(null);
  const scenePicker = useRef<HTMLInputElement>(null);
  const changes = profileChanges(draft, source);
  const changed = Object.keys(changes);

  const touch = (field: string) => setTouched((current) => (current.has(field) ? current : new Set(current).add(field)));
  const toggle = (field: SiteField) =>
    change({ hidden: shows(draft, field) ? [...draft.hidden, field] : draft.hidden.filter((item) => item !== field) });

  const visible = (field: SiteField, filled = true) => filled && <Shown small={field in draft && field !== 'photo' && field !== 'about' && field !== 'areas'} on={shows(draft, field)} name={SITE_FIELDS[field]} onChange={() => toggle(field)} />;
  const notes = (field: string, id: string): ReactNode => {
    const problem = touched.has(field) && problems.find((item) => item.field === field);
    return (
      <>
        {problem && <p id={id + '-hata'} className="text-sm text-[var(--error)]">{problem.text}</p>}
        <Findings items={findings.filter((item) => item.field === field)} />
      </>
    );
  };
  type TextKey = 'name' | 'office' | Exclude<SiteField, 'photo' | 'about' | 'areas' | 'career'>;
  function field(key: TextKey, options: { label?: string; max: number; placeholder?: string; type?: string; mode?: 'numeric' | 'tel' | 'email'; wide?: boolean; digits?: boolean; need?: boolean }) {
    const id = 'site-' + key;
    const label = options.label ?? SITE_FIELDS[key as SiteField];
    const wrong = touched.has(key) && problems.some((item) => item.field === key);
    return (
      <div className={cn('space-y-1.5', options.wide && 'sm:max-lg:col-span-2')}>
        <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-3">
          <label htmlFor={id} className={labelClass}>{label}{options.need && <span className="ml-1.5 font-normal text-[var(--secondary)]">gerekli</span>}</label>
          {key !== 'name' && key !== 'office' && visible(key, Boolean(draft[key].trim()))}
        </div>
        <Input id={id} value={draft[key]} maxLength={options.max} placeholder={options.placeholder} type={options.type ?? 'text'} inputMode={options.mode} autoComplete="off"
          aria-invalid={wrong || undefined} aria-describedby={wrong ? id + '-hata' : undefined}
          onChange={(event) => change({ [key]: options.digits ? event.target.value.replace(/\D/g, '') : event.target.value })} onBlur={() => touch(key)} />
        {notes(key, id)}
      </div>
    );
  }

  const setEn = (patch: Partial<SiteDraft['en']>) => change({ en: { ...draft.en, ...patch } });
  const setArea = (at: number, patch: Partial<SiteDraft['areas'][number]>) => change({ areas: draft.areas.map((area, index) => (index === at ? { ...area, ...patch } : area)) });
  const has = (name: string) => draft.areas.some((area) => area.name.trim().toLocaleLowerCase('tr') === name.toLocaleLowerCase('tr'));
  const choose = (kind: 'site' | 'scene') => (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0];
    event.target.value = '';
    const note = kind === 'scene' ? setSceneNote : setPhotoNote;
    note('');
    if (chosen && chosen.size > 25 * 1024 * 1024) note('Fotoğraf 25 MB’tan küçük olmalı.');
    else if (chosen) setFile({ file: chosen, kind });
  };
  async function upload(blob: Blob) {
    const kind = file!.kind;
    const response = await fetch(`/api/site/photo?owner=${owner}${kind === 'scene' ? '&tur=giris' : ''}`, { method: 'PUT', body: blob });
    const body = (await response.json().catch(() => ({}))) as { id?: string; error?: string };
    if (!response.ok || !body.id) throw new Error(body.error ?? 'Fotoğraf kaydedilemedi. Tekrar deneyin.');
    if (kind === 'scene') {
      change({ scene: body.id });
      setSceneNote('Giriş fotoğrafınız eklendi.');
      return;
    }
    change({ photo: body.id, hidden: draft.hidden.filter((item) => item !== 'photo') });
    setPhotoNote('Fotoğraf sitenize eklendi.');
  }
  const picture = draft.photo === 'profil' ? profilePhoto : draft.photo && `/api/site/photo?id=${draft.photo}`;

  return (
    <div className="space-y-4">
      {changed.length > 0 && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-sm">
          <p>Profilinizde farklı yazıyor: {changed.map(profileFieldLabel).join(', ')}.</p>
          <Button size="sm" variant="outline" onClick={() => change(changes)}>Profildekini kullan</Button>
        </div>
      )}
      {part === 'kimlik' && (
        <>
      <fieldset className={card}>
        <legend className="float-left w-full pb-4 text-lg font-semibold">Site kimin adına?</legend>
        <div className="clear-both grid gap-3 sm:max-lg:grid-cols-2">
          {([['avukat', 'Kendi adıma', 'Girişte adınız ve unvanınız durur.'], ['buro', 'Büromun adına', 'Girişte büronun adı, ekipte siz görünürsünüz.']] as const).map(([kind, label, note]) => (
            <label key={kind} className={cn('flex cursor-pointer gap-3 rounded-xl border p-4', draft.kind === kind ? 'border-[var(--primary)] ring-1 ring-[var(--primary)]' : 'border-[var(--border)]')}>
              <input type="radio" name="site-turu" checked={draft.kind === kind} onChange={() => change({ kind })} className="mt-1 h-4 w-4 accent-[var(--primary)]" />
              <span><span className="block font-medium">{label}</span><span className="block text-sm text-[var(--secondary)]">{note}</span></span>
            </label>
          ))}
        </div>
        <div className="grid gap-4 sm:max-lg:grid-cols-2">
          {draft.kind === 'buro' && field('office', { label: 'Büro adı', max: 90, wide: true, need: true })}
          <div className="space-y-1.5">
            <div className="flex min-h-8 items-center"><label htmlFor="site-title" className={labelClass}>Unvan</label></div>
            <Select id="site-title" value={draft.title} onChange={(event) => change({ title: event.target.value as SiteDraft['title'] })}>
              {SITE_TITLES.map((title) => <option key={title}>{title}</option>)}
            </Select>
          </div>
          {field('name', { label: 'Ad soyad', max: 90, need: true })}
        </div>
      </fieldset>

      <section className={card} aria-labelledby="site-meslek-baslik">
        <h2 id="site-meslek-baslik" className="text-lg font-semibold">Mesleki bilgiler</h2>
        <div className="grid gap-4 sm:max-lg:grid-cols-2">
          {field('bar', { max: 60, need: true, placeholder: 'Örnek: İstanbul Barosu' })}
          {field('registry', { max: 8, need: true, mode: 'numeric', digits: true })}
          {field('start', { label: 'Başlama yılı', max: 4, mode: 'numeric', digits: true, placeholder: 'Örnek: 2012' })}
          {field('languages', { max: 90, placeholder: 'Örnek: İngilizce, Almanca' })}
          {field('school', { max: 90, wide: true })}
        </div>
      </section>

        </>
      )}
      {part === 'fotograf' && (
        <>
      <section className={card} aria-labelledby="site-foto-baslik">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="site-foto-baslik" className="text-lg font-semibold">Fotoğraf</h2>
          {visible('photo', Boolean(picture))}
        </div>
        {owner ? (
          <div className="flex flex-wrap items-center gap-4">
            {picture && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={picture} alt="Sitedeki fotoğrafınız" className="h-28 w-[90px] rounded-lg border border-[var(--border)] object-cover" />
            )}
            <div className="min-w-0 flex-1 basis-56 space-y-2">
              <div className="flex flex-wrap gap-2">
                <input ref={picker} type="file" accept="image/*" hidden data-kind="site" onChange={choose('site')} />
                <Button variant="outline" size="sm" onClick={() => picker.current?.click()}><Camera size={16} aria-hidden />{picture ? 'Başka fotoğraf yükle' : 'Fotoğraf yükle'}</Button>
                {profilePhoto && draft.photo !== 'profil' && <Button variant="outline" size="sm" onClick={() => change({ photo: 'profil' })}>Profil fotoğrafımı kullan</Button>}
                {picture && <Button variant="ghost" size="sm" onClick={() => change({ photo: null })}><Trash2 size={16} aria-hidden />Kaldır</Button>}
              </div>
              <p className="text-sm text-[var(--secondary)]">
                {draft.photo === 'profil' && picture ? 'Profil fotoğrafınız küçüktür, büyük açılan tasarımlarda bulanık görünebilir. Daha net olması için bir fotoğraf yükleyin.' : 'Fotoğraf eklemezseniz yerine tasarımın kendi görseli veya baş harfleriniz gelir.'}
              </p>
            </div>
          </div>
        ) : (
          <p className="text-sm text-[var(--secondary)]">Fotoğraf eklemek için <a className="font-semibold underline" href="/signup?switch=1">ücretsiz üye olun</a>. Şimdilik yerine tasarımın kendi görseli veya baş harfleriniz gelir.</p>
        )}
        {photoNote && <p role="status" className="text-sm">{photoNote}</p>}
        {owner && (
          <div className="space-y-2 border-t border-[var(--border)] pt-4">
            <h3 className="font-semibold">Giriş fotoğrafı</h3>
            <div className="flex flex-wrap items-center gap-4">
              {draft.scene && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/api/site/photo?id=${draft.scene}`} alt="Giriş fotoğrafınız" className="aspect-[16/10] w-40 rounded-lg border border-[var(--border)] object-cover" />
              )}
              <div className="min-w-0 flex-1 basis-56 space-y-2">
                <div className="flex flex-wrap gap-2">
                  <input ref={scenePicker} type="file" accept="image/*" hidden data-kind="scene" onChange={choose('scene')} />
                  <Button variant="outline" size="sm" onClick={() => scenePicker.current?.click()}><Camera size={16} aria-hidden />{draft.scene ? 'Başka giriş fotoğrafı yükle' : 'Giriş fotoğrafı yükle'}</Button>
                  {draft.scene && <Button variant="ghost" size="sm" onClick={() => change({ scene: null })}><Trash2 size={16} aria-hidden />Tasarımın görseline dön</Button>}
                </div>
                <p className="text-sm text-[var(--secondary)]">Büronuzun veya şehrinizin yatay bir fotoğrafı, tasarımın hazır görselinin yerine geçer. Kullanım hakkı sizde olan bir fotoğraf seçin.</p>
                {draft.scene && scenePlace !== 'hero' && <p className="text-sm">{scenePlace === 'about' ? 'Seçtiğiniz tasarımda bu fotoğraf hakkımda bölümünde durur.' : 'Seçtiğiniz tasarımda bu fotoğrafa yer yok, başka bir tasarımda görünür.'}</p>}
              </div>
            </div>
            {sceneNote && <p role="status" className="text-sm">{sceneNote}</p>}
          </div>
        )}
      </section>

        </>
      )}
      {part === 'iletisim' && (
        <>
      <section className={card} aria-labelledby="site-iletisim-baslik">
        <div className="space-y-1">
          <h2 id="site-iletisim-baslik" className="text-lg font-semibold">İletişim</h2>
          <p className={hint}>Telefon, e-posta veya adresten en az biri görünmeli. Boş bıraktığınız bilgi sitede yer almaz.</p>
        </div>
        <div className="grid gap-4 sm:max-lg:grid-cols-2">
          {field('phone', { max: 30, type: 'tel', mode: 'tel' })}
          {field('email', { max: 120, mode: 'email' })}
          {field('kep', { max: 120, mode: 'email' })}
          {field('city', { max: 60, placeholder: 'Örnek: Şişli, İstanbul' })}
          {field('address', { max: 240, wide: true })}
          {field('whatsapp', { max: 30, type: 'tel', mode: 'tel', placeholder: '0532 000 00 00' })}
          {field('linkedin', { max: 200, wide: true, placeholder: 'linkedin.com/in/adsoyad' })}
        </div>
        <label className="flex cursor-pointer items-start gap-3 border-t border-[var(--border)] pt-4">
          <input id="site-form" type="checkbox" checked={draft.form} onChange={(event) => change({ form: event.target.checked })} className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--primary)]" />
          <span><span className="block font-medium">Ziyaretçiler formla mesaj yazabilsin</span><span className="block text-sm text-[var(--secondary)]">Mesajlar bu hesaptaki Mesajlar bölümüne düşer, bildirim gelir. Ziyaretçiden kişisel veri aldığınız için gizlilik sayfasına gerekli bilgi kendiliğinden eklenir.</span></span>
        </label>
      </section>

        </>
      )}
      {part === 'hakkimda' && (
        <>
      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold"><label htmlFor="site-about">{draft.kind === 'buro' ? 'Hakkımızda' : 'Hakkımda'}</label></h2>
          {visible('about', Boolean(draft.about.trim()))}
        </div>
        <Textarea id="site-about" value={draft.about} maxLength={MAX_ABOUT} rows={12} className="resize-y" aria-describedby="site-about-not"
          placeholder="Örnek: 2012 yılından bu yana İstanbul’da serbest avukat olarak çalışıyorum."
          onChange={(event) => change({ about: event.target.value })} />
        <p id="site-about-not" className="text-sm text-[var(--secondary)]">Her satır başı yeni paragraf olur.</p>
        {notes('about', 'site-about')}
      </section>

        </>
      )}
      {part === 'alanlar' && (
        <>
      <section className={card} aria-labelledby="site-alan-baslik">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="site-alan-baslik" className="text-lg font-semibold">Faaliyet alanları</h2>
          {visible('areas', draft.areas.length > 0)}
        </div>
        {draft.areas.length > 0 && (
          <ol className="space-y-3">
            {draft.areas.map((area, at) => (
              <li key={at} className="grid gap-2 rounded-xl border border-[var(--border)] p-3 sm:max-lg:grid-cols-[minmax(0,1fr)_auto]">
                <div className="space-y-2">
                  <Input id={`site-alan-${at}`} aria-label={`${at + 1}. alanın adı`} value={area.name} maxLength={60} placeholder="Alanın adı" onChange={(event) => setArea(at, { name: event.target.value })} />
                  <Input aria-label={`${area.name || at + 1 + '. alan'} açıklaması`} value={area.text} maxLength={220} placeholder="Kısa açıklama, isteğe bağlı" onChange={(event) => setArea(at, { text: event.target.value })} />
                </div>
                <RowTools name={area.name || 'Alan'} at={at} count={draft.areas.length} move={(by) => change({ areas: moved(draft.areas, at, by) })} remove={() => change({ areas: draft.areas.filter((_, index) => index !== at) })} />
              </li>
            ))}
          </ol>
        )}
        {notes('areas', 'site-alan')}
        {draft.areas.length < MAX_AREAS ? (
          <div className="space-y-2">
            <p className="text-sm text-[var(--secondary)]">Eklemek için dokunun:</p>
            <div className="flex flex-wrap gap-2">
              {COMMON_AREAS.filter((name) => !has(name)).map((name) => (
                <button key={name} type="button" onClick={() => change({ areas: [...draft.areas, { name, text: '', enName: '', enText: '' }] })}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[var(--border)] px-3 text-sm hover:border-[var(--primary)]">
                  <Plus size={14} aria-hidden />{name}
                </button>
              ))}
              <button type="button" className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-dashed border-[var(--secondary)] px-3 text-sm font-medium"
                onClick={() => {
                  const at = draft.areas.length;
                  change({ areas: [...draft.areas, { name: '', text: '', enName: '', enText: '' }] });
                  requestAnimationFrame(() => document.getElementById(`site-alan-${at}`)?.focus());
                }}>
                <Plus size={14} aria-hidden />Başka alan
              </button>
            </div>
          </div>
        ) : <p className="text-sm text-[var(--secondary)]">En çok {MAX_AREAS} alan eklenebilir.</p>}
      </section>
        </>
      )}
      {part === 'kariyer' && <CareerPart draft={draft} proHint={proHint} problems={problems} findings={findings} change={change} toggle={() => toggle('career')} />}
      {part === 'sayfalar' && <ExtrasPart draft={draft} pro={pro} live={live} owner={owner} problems={problems} findings={findings} change={change} open={extra} setOpen={openExtra} />}
      {part === 'menu' && <MenuPart draft={draft} content={content} findings={findings} change={change} openExtra={openExtra} />}
      {part === 'bulten' && (
        <>
      <section className={card}>
        <PartHead title="E-bülten" note={`Yayınlarınızı abonelere e-postayla gönderirsiniz. Gönderme ekranı üstteki E-bülten sekmesindedir.${proHint}`} />
        <Check checked={draft.newsletter} onChange={(newsletter) => change({ newsletter })} title="Ziyaretçiler e-bültene abone olabilsin" note="Abonelik, kişinin e-postasına gelen bağlantıyı onaylamasıyla başlar." />
      </section>
        </>
      )}
      {part === 'ingilizce' && (
        <>
      <section className={card} aria-labelledby="site-en-baslik">
        <h2 id="site-en-baslik" className="text-lg font-semibold">İngilizce sürüm</h2>
        <label className="flex cursor-pointer items-start gap-3">
          <input id="site-en" type="checkbox" checked={draft.en.on} onChange={(event) => setEn({ on: event.target.checked })} className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--primary)]" />
          <span><span className="block font-medium">Sitemin İngilizcesi de olsun</span><span className="block text-sm text-[var(--secondary)]">Metinleri siz yazarsınız. Boş bıraktığınız bölüm İngilizce sürümde görünmez.{proHint}</span></span>
        </label>
        {draft.en.on && (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="site-en-about" className={labelClass}>{draft.kind === 'buro' ? 'Hakkımızda' : 'Hakkımda'}, İngilizce</label>
              <Textarea id="site-en-about" lang="en" value={draft.en.about} maxLength={MAX_ABOUT} rows={5} className="resize-y" onChange={(event) => setEn({ about: event.target.value })} />
            </div>
            <div className="grid gap-4 sm:max-lg:grid-cols-2">
              {([['school', 'Üniversite, İngilizce', 'Örnek: Ankara University'], ['languages', 'Yabancı dil, İngilizce', 'Örnek: English, German']] as const).map(([key, label, placeholder]) => (
                <div key={key} className="space-y-1.5">
                  <label htmlFor={`site-en-${key}`} className={labelClass}>{label}</label>
                  <Input id={`site-en-${key}`} lang="en" value={draft.en[key]} maxLength={90} placeholder={placeholder} onChange={(event) => setEn({ [key]: event.target.value })} />
                </div>
              ))}
            </div>
            {draft.areas.length > 0 && (
              <fieldset className="space-y-2">
                <legend className={labelClass}>Faaliyet alanları, İngilizce</legend>
                {draft.areas.some((area) => !area.enName.trim() && AREAS_EN[area.name.trim()]) && (
                  <Button size="sm" variant="outline" onClick={() => change({ areas: draft.areas.map((area) => ({ ...area, enName: area.enName.trim() || AREAS_EN[area.name.trim()] || '' })) })}>Hazır karşılıkları yaz</Button>
                )}
                {draft.areas.map((area, at) => (
                  <div key={at} className="space-y-2 rounded-xl border border-[var(--border)] p-3">
                    <p className="text-sm text-[var(--secondary)]">{area.name || `${at + 1}. alan`}</p>
                    <Input lang="en" aria-label={`${area.name || at + 1 + '. alan'}: İngilizce adı`} value={area.enName} maxLength={60} placeholder="İngilizce adı" onChange={(event) => setArea(at, { enName: event.target.value })} />
                    <Input lang="en" aria-label={`${area.name || at + 1 + '. alan'}: İngilizce açıklaması`} value={area.enText} maxLength={220} placeholder="İngilizce kısa açıklama, isteğe bağlı" onChange={(event) => setArea(at, { enText: event.target.value })} />
                  </div>
                ))}
              </fieldset>
            )}
            {draft.career.trim() && (
              <div className="space-y-1.5">
                <label htmlFor="site-en-career" className={labelClass}>Kariyer, İngilizce</label>
                <Textarea id="site-en-career" lang="en" value={draft.en.career} maxLength={MAX_CAREER} rows={3} className="resize-y" onChange={(event) => setEn({ career: event.target.value })} />
              </div>
            )}
            <p className="text-sm text-[var(--secondary)]">Unvan, baro adı ve menüler kendiliğinden İngilizce yazılır. İngilizce yazılarınızı Yayınlar bölümünde dilini seçerek eklersiniz.</p>
          </div>
        )}
        {problems.filter((item) => item.field === 'en').map((item) => <p key={item.text} className="text-sm text-[var(--error)]">{item.text}</p>)}
        <Findings items={findings.filter((item) => item.field === 'en')} />
      </section>
        </>
      )}
      {file && <PhotoDialog file={file.file} kind={file.kind} close={() => setFile(null)} upload={upload} />}
    </div>
  );
}
