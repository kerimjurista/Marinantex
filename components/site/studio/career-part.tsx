'use client';

import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { todayKey } from '@/lib/date';
import type { DraftFinding } from '@/lib/site/ad-check';
import { MAX_CAREER, shows, type DraftProblem, type SiteDraft } from '@/lib/site/draft';
import { JOB_TYPES, MAX_JOBS } from '@/lib/site/extras';
import { card, Findings, hint, labelClass, moved, PartHead, RichField, RowTools, Shown } from './fields';

const READY = [
  ['Yasal staj', 'Büromuzda yasal stajını yapmak isteyen stajyer avukatlar, kısa bir özgeçmişle e-posta gönderebilir.'],
  ['Genel başvuru', 'Büromuzda çalışmak isteyen avukatlar özgeçmişlerini e-postayla iletebilir. Başvurular gizli tutulur.'],
] as const;

export function CareerPart({ draft, proHint, problems, findings, change, toggle }: {
  draft: SiteDraft; proHint: string; problems: DraftProblem[]; findings: DraftFinding[]; change: (patch: Partial<SiteDraft>) => void; toggle: () => void;
}) {
  const set = (at: number, patch: Partial<SiteDraft['jobs'][number]>) => change({ jobs: draft.jobs.map((job, index) => (index === at ? { ...job, ...patch } : job)) });
  const filled = Boolean(draft.career.trim()) || draft.jobs.length > 0;
  const today = todayKey();
  const wrong = problems.find(({ field }) => field === 'careerMail');
  return (
    <>
      <section className={card}>
        <PartHead title="Kariyer sayfası" htmlFor="site-career" action={filled && <Shown on={shows(draft, 'career')} name="Kariyer sayfası" onChange={toggle} />}
          note={`Bir metin yazar veya pozisyon eklerseniz sitenizde ayrı bir Kariyer sayfası açılır ve menüye eklenir.${proHint}`} />
        {!draft.career.trim() && (
          <div className="flex flex-wrap items-center gap-2">
            <span className={hint}>Hazır metinle başlayın:</span>
            {READY.map(([name, text]) => <Button key={name} size="sm" variant="outline" onClick={() => change({ career: text })}>{name}</Button>)}
          </div>
        )}
        <Textarea id="site-career" value={draft.career} maxLength={MAX_CAREER} rows={4} className="resize-y" placeholder="Büronuzda çalışmak veya staj yapmak isteyenlere kısa bir tanıtım yazın."
          onChange={(event) => change({ career: event.target.value })} />
        <div className="space-y-1.5">
          <label htmlFor="site-careerMail" className={labelClass}>Başvuruların gideceği e-posta</label>
          <Input id="site-careerMail" value={draft.careerMail} maxLength={120} inputMode="email" autoComplete="off" placeholder={draft.email || 'ornek@buronuz.av.tr'} aria-describedby="site-careerMail-not" onChange={(event) => change({ careerMail: event.target.value })} />
          <p id="site-careerMail-not" className={wrong ? 'text-sm text-[var(--error)]' : hint}>{wrong?.text ?? 'Boş bırakırsanız İletişim bölümündeki e-postanız yazılır.'}</p>
        </div>
        <Findings items={findings.filter(({ field }) => field === 'career')} />
      </section>

      <section className={card}>
        <PartHead title="Açık pozisyonlar" note="İsteğe bağlı. Son başvuru günü geçen ilan siteden kendiliğinden kalkar, burada durur." />
        {draft.jobs.map((job, at) => (
          <fieldset key={at} className="space-y-3 rounded-xl border border-[var(--border)] p-4">
            <legend className="sr-only">{job.title || `${at + 1}. pozisyon`}</legend>
            <div className="flex items-center gap-2">
              <Input id={`site-is-${at}`} aria-label={`${at + 1}. pozisyonun adı`} value={job.title} maxLength={90} placeholder="Örnek: Stajyer avukat" className="font-medium" onChange={(event) => set(at, { title: event.target.value })} />
              <RowTools name={job.title || 'Pozisyon'} at={at} count={draft.jobs.length} move={(by) => change({ jobs: moved(draft.jobs, at, by) })} remove={() => change({ jobs: draft.jobs.filter((_, index) => index !== at) })} />
            </div>
            <div className="grid gap-3 sm:max-lg:grid-cols-2">
              <label className="space-y-1.5"><span className={labelClass}>Çalışma şekli</span>
                <Select value={job.type} onChange={(event) => set(at, { type: event.target.value as typeof job.type })}><option value="">Yazılmasın</option>{JOB_TYPES.map((type) => <option key={type}>{type}</option>)}</Select>
              </label>
              <label className="space-y-1.5"><span className={labelClass}>Yer</span>
                <Input value={job.place} maxLength={60} placeholder={draft.city || 'Örnek: Çankaya, Ankara'} onChange={(event) => set(at, { place: event.target.value })} />
              </label>
              <label className="space-y-1.5"><span className={labelClass}>Son başvuru günü</span>
                <Input type="date" value={job.until} onChange={(event) => set(at, { until: event.target.value })} />
              </label>
              {draft.en.on && (
                <label className="space-y-1.5"><span className={labelClass}>Hangi sürümde</span>
                  <Select value={job.lang} onChange={(event) => set(at, { lang: event.target.value as typeof job.lang })}><option value="tr">Türkçe</option><option value="en">İngilizce</option></Select>
                </label>
              )}
            </div>
            <RichField id={`site-is-metin-${at}`} label="Açıklama" value={job.text} max={1500} rows={4} placeholder="Aranan nitelikler, çalışma düzeni, başvuruda istenen belgeler" onChange={(text) => set(at, { text })} />
            {job.until && job.until < today && <p role="status" className="text-sm font-medium">Son başvuru günü geçti, bu ilan sitede görünmüyor.</p>}
          </fieldset>
        ))}
        {draft.jobs.length < MAX_JOBS ? (
          <Button variant="outline" onClick={() => {
            const at = draft.jobs.length;
            change({ jobs: [...draft.jobs, { title: '', type: '', place: '', text: '', until: '', lang: 'tr' }] });
            requestAnimationFrame(() => document.getElementById(`site-is-${at}`)?.focus());
          }}><Plus size={16} aria-hidden />Pozisyon ekle</Button>
        ) : <p className={hint}>En çok {MAX_JOBS} pozisyon eklenebilir.</p>}
      </section>
    </>
  );
}
