'use client';

import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Camera, Trash2 } from 'lucide-react';
import { PhotoDialog } from '@/components/personalization/photo-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { SITE_TITLES } from '@/lib/site/draft';
import { cardProblems, checkCard, type TeamCard } from '@/lib/site/team';

/** Kişinin kendi kartı. Kaydetmek, bu bilgilerin sitede görünmesini onaylamaktır. */
export function TeamCardForm({ id, start, photo, office, own, lawyer, save, done }: {
  id: string;
  start: TeamCard;
  photo: string | null;
  office: string;
  /** Site sahibinin kendi sitesindeki kartı. */
  own: boolean;
  lawyer: boolean;
  save: (card: TeamCard, photo: Blob | null) => Promise<string | null>;
  done: (message: string) => void;
}) {
  const [card, setCard] = useState(start);
  const [file, setFile] = useState<File | null>(null);
  const [blob, setBlob] = useState<{ data: Blob; url: string } | null>(null);
  const [tried, setTried] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const picker = useRef<HTMLInputElement>(null);
  const url = blob?.url;
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  const problems = useMemo(() => cardProblems(card), [card]);
  const findings = useMemo(() => checkCard(card), [card]);
  const set = (patch: Partial<TeamCard>) => setCard((current) => ({ ...current, ...patch }));
  const shown = blob?.url ?? (card.photo ? photo : null);

  const problem = (field: keyof TeamCard) => (tried ? problems.find((item) => item.field === field) : undefined);
  const note = (field: keyof TeamCard) => problem(field) && <p id={`${id}-${field}-hata`} className="text-sm text-[var(--error)]">{problem(field)!.text}</p>;
  const wrong = (field: keyof TeamCard) => (problem(field) ? { 'aria-invalid': true, 'aria-describedby': `${id}-${field}-hata` } : {});
  type Line = Exclude<keyof TeamCard, 'title' | 'about' | 'enAbout' | 'photo'>;
  const line = (field: Line, label: string, max: number, extra: { placeholder?: string; type?: string; inputMode?: 'numeric' | 'email'; lang?: string } = {}) => (
    <div className="space-y-1.5">
      <label htmlFor={`${id}-${field}`} className="text-sm font-medium">{label}</label>
      <Input id={`${id}-${field}`} value={card[field]} maxLength={max} {...extra} {...wrong(field)} onChange={(event) => set({ [field]: event.target.value })} />
      {note(field)}
    </div>
  );
  function choose(event: ChangeEvent<HTMLInputElement>) {
    setFile(event.target.files?.[0] ?? null);
    event.target.value = '';
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    setTried(true);
    setError('');
    if (problems.length) {
      document.getElementById(`${id}-${problems[0].field}`)?.focus();
      return;
    }
    if (!agreed) return setError('Kaydetmek için bilgilerin sitede görünmesini onaylayın.');
    setBusy(true);
    const failed = await save({ ...card, photo: Boolean(shown) }, blob?.data ?? null);
    setBusy(false);
    if (failed) return setError(failed);
    done(own ? 'Kartınız kaydedildi.' : 'Bilgileriniz onaylandı. Site sahibi sizi ekleyince sitede görünürsünüz.');
  }

  return (
    <form noValidate onSubmit={submit} className="space-y-4">
      <div className="flex flex-wrap items-center gap-4">
        {shown && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={shown} alt="Karttaki fotoğrafınız" className="h-28 w-[90px] rounded-lg border border-[var(--border)] object-cover" />
        )}
        <div className="flex flex-wrap gap-2">
          <input ref={picker} type="file" accept="image/*" hidden data-kind="ekip-foto" onChange={choose} />
          <Button size="sm" variant="outline" onClick={() => picker.current?.click()}><Camera size={16} aria-hidden />{shown ? 'Fotoğrafı değiştir' : 'Fotoğraf ekle'}</Button>
          {shown && <Button size="sm" variant="ghost" onClick={() => { setBlob(null); set({ photo: false }); }}><Trash2 size={16} aria-hidden />Kaldır</Button>}
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor={`${id}-title`} className="text-sm font-medium">Unvan</label>
          <Select id={`${id}-title`} value={card.title} disabled={!lawyer} onChange={(event) => set({ title: event.target.value as TeamCard['title'] })}>
            <option value="">Avukat değil</option>{lawyer && SITE_TITLES.map((title) => <option key={title}>{title}</option>)}
          </Select>
        </div>
        {line('name', 'Ad ve soyad', 90)}
        {line('role', 'Bürodaki görev', 90, { placeholder: 'Örnek: Ortak, stajyer avukat, büro yöneticisi' })}
        {card.title && line('bar', 'Baro', 60, { placeholder: 'Örnek: Ankara Barosu' })}
        {card.title && line('registry', 'Baro sicil no', 20, { inputMode: 'numeric' })}
        {card.title && line('start', 'Mesleğe başlama yılı', 4, { inputMode: 'numeric' })}
        {line('school', 'Üniversite', 90)}
        {line('languages', 'Yabancı dil', 90)}
        {line('email', 'E-posta', 120, { inputMode: 'email' })}
        {line('linkedin', 'LinkedIn', 200, { placeholder: 'linkedin.com/in/adsoyad' })}
      </div>
      <div className="space-y-1.5">
        <label htmlFor={`${id}-about`} className="text-sm font-medium">Hakkımda</label>
        <Textarea id={`${id}-about`} value={card.about} maxLength={3000} rows={5} className="resize-y" onChange={(event) => set({ about: event.target.value })} />
      </div>
      <details className="rounded-xl border border-[var(--border)] p-3">
        <summary className="cursor-pointer text-sm font-medium">İngilizce bilgiler, isteğe bağlı</summary>
        <div className="mt-3 space-y-4">
          {line('enRole', 'Bürodaki görev, İngilizce', 90, { lang: 'en', placeholder: 'Örnek: Partner' })}
          <div className="space-y-1.5">
            <label htmlFor={`${id}-enAbout`} className="text-sm font-medium">Hakkımda, İngilizce</label>
            <Textarea id={`${id}-enAbout`} lang="en" value={card.enAbout} maxLength={3000} rows={4} className="resize-y" onChange={(event) => set({ enAbout: event.target.value })} />
          </div>
        </div>
      </details>
      {findings.length > 0 && (
        <ul className="space-y-1.5 text-sm">
          {findings.map((item, at) => <li key={at} className="rounded-lg border-l-4 border-[var(--warning,#b45309)] px-3 py-2"><strong>“{item.found}”</strong> {item.kind.toLocaleLowerCase('tr')} sayılabilir. {item.advice}</li>)}
        </ul>
      )}
      <p className="text-sm text-[var(--secondary)]">Boş bıraktığınız bilgi sitede görünmez.</p>
      <label className="flex cursor-pointer items-start gap-3 text-sm">
        <input type="checkbox" checked={agreed} onChange={(event) => { setAgreed(event.target.checked); setError(''); }} className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--primary)]" />
        <span>Buradaki bilgilerimin {own ? 'sitemde' : `${office} sitesinde`} herkese açık görünmesini onaylıyorum. Onayımı istediğim an geri çekebilirim.</span>
      </label>
      {error && <p role="alert" className="text-sm text-[var(--error)]">{error}</p>}
      <Button type="submit" disabled={busy}>{busy ? 'Kaydediliyor…' : 'Onayla ve kaydet'}</Button>
      {file && <PhotoDialog file={file} kind="site" close={() => setFile(null)} upload={async (data) => { setBlob({ data, url: URL.createObjectURL(data) }); set({ photo: true }); }} />}
    </form>
  );
}
