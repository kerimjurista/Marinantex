'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useGuest, WorkspaceLink } from '@/components/guest/context';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useFieldErrors } from '@/components/ui/field-errors';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { todayKey } from '@/lib/date';
import { calculateDeadline, isDay, lawRef, longDate, remaining, shortDate, weekday, type DeadlineResult, type LawRef, type Regime, type SeenInRecess, type Unit } from '@/lib/deadlines/engine';
import { findPreset, presets } from '@/lib/deadlines/presets';
import { saveDeadline } from '@/lib/deadlines/save';
import { fetchAllDashboardCases } from '@/lib/queries';
import { cn } from '@/lib/utils';

const groups: [string, Regime[]][] = [
  ['Hukuk yargılaması', ['hmk']],
  ['Ceza yargılaması', ['cmk']],
  ['İcra takibi', ['iik']],
  ['İdare, vergi ve kabahatler', ['iyuk', 'kabahat']],
];
const regimes: [Regime, string][] = [
  ['diger', 'Bilmiyorum veya başka kanun'],
  ['hmk', 'Hukuk Muhakemeleri Kanunu'],
  ['cmk', 'Ceza Muhakemesi Kanunu'],
  ['iyuk', 'İdari Yargılama Usulü Kanunu'],
  ['iik', 'İcra ve İflas Kanunu'],
  ['kabahat', 'Kabahatler Kanunu'],
];
const answers: [SeenInRecess, string][] = [
  ['evet', 'Evet'],
  ['hayır', 'Hayır'],
  ['bilmiyorum', 'Bilmiyorum'],
];
export const deadlineDisclaimer = 'Özel kanunlardaki süreler, usulsüz tebliğ ve öğrenme tarihi sonucu değiştirebilir. Son günü resmî metinden doğrulayın.';
const muted = 'text-sm text-[var(--main-muted,var(--secondary))]';
const notice = 'rounded-[var(--radius-sm)] border-l-4 border-[var(--warning)] bg-[color-mix(in_srgb,var(--warning),var(--surface)_88%)] px-4 py-3 text-sm text-[var(--main-text,var(--text))]';

const LawLink = ({ law }: { law: LawRef }) => (
  <a href={law.url} target="_blank" rel="noopener noreferrer" className="inline-block py-1 font-medium underline underline-offset-4">
    {law.label}
    <span className="sr-only"> (resmî metin, yeni sekmede açılır)</span> <span aria-hidden="true">↗</span>
  </a>
);

export function DeadlineCalculator({ today: initialToday }: { today: string }) {
  const params = useSearchParams();
  const id = useId();
  const given = params?.get('tarih') ?? '';
  const [today, setToday] = useState(initialToday);
  const [type, setType] = useState(() => findPreset(params?.get('tur'))?.id ?? '');
  const [date, setDate] = useState(() => (isDay(given) ? given : ''));
  const [electronic, setElectronic] = useState(false);
  const [amount, setAmount] = useState('');
  const [unit, setUnit] = useState<Unit>('gün');
  const [regime, setRegime] = useState<Regime>('diger');
  const [seen, setSeen] = useState<SeenInRecess>('bilmiyorum');
  const [picked, setPicked] = useState<string>();

  // Sayfa gece yarısını açık geçirirse kalan gün eskimez.
  useEffect(() => {
    const update = () => setToday(todayKey());
    update();
    const timer = setInterval(update, 60000);
    return () => clearInterval(timer);
  }, []);

  const preset = findPreset(type);
  const custom = type === 'ozel';
  // Yıl yazılırken oluşan "0002" gibi ara değerler hesaplanmaz.
  const ready = isDay(date) && date >= '2000' && (preset || (custom && amount.trim()));
  const result = ready
    ? calculateDeadline({ date, amount: preset?.amount ?? Number(amount), unit: preset?.unit ?? unit, regime: preset?.regime ?? regime, electronic, seenInRecess: seen })
    : undefined;
  const label = preset?.label ?? `Özel süre (${amount} ${unit})`;

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <Card>
        <CardHeader>
          <CardTitle>Süre bilgileri</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <Field label="Süre türü" id={id + 'tur'} help={preset ? <>{preset.amount} {preset.unit} · <LawLink law={lawRef(preset.law)} /></> : undefined}>
            <Select id={id + 'tur'} aria-describedby={preset ? id + 'tur-yardim' : undefined} value={type} onChange={(event) => setType(event.target.value)}>
              <option value="">Seçin</option>
              {groups.map(([name, list]) => (
                <optgroup key={name} label={name}>
                  {presets.filter((item) => list.includes(item.regime)).map((item) => (
                    <option key={item.id} value={item.id}>{item.label} ({item.amount} {item.unit})</option>
                  ))}
                </optgroup>
              ))}
              <option value="ozel">Özel süre</option>
            </Select>
          </Field>

          {custom && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Süre" id={id + 'miktar'}>
                  <Input id={id + 'miktar'} type="number" inputMode="numeric" min={1} max={999} step={1} value={amount} onChange={(event) => setAmount(event.target.value)} />
                </Field>
                <Field label="Birim" id={id + 'birim'}>
                  <Select id={id + 'birim'} value={unit} onChange={(event) => setUnit(event.target.value as Unit)}>
                    <option value="gün">Gün</option>
                    <option value="hafta">Hafta</option>
                    <option value="ay">Ay</option>
                  </Select>
                </Field>
              </div>
              <Field label="Süreyi düzenleyen kanun" id={id + 'kanun'} help="Adli tatil kuralı kanuna göre değişir.">
                <Select id={id + 'kanun'} aria-describedby={id + 'kanun-yardim'} value={regime} onChange={(event) => setRegime(event.target.value as Regime)}>
                  {regimes.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
                </Select>
              </Field>
            </>
          )}

          <Field
            label={electronic ? 'E-tebligatın ulaştığı gün' : 'Başlangıç tarihi'}
            id={id + 'tarih'}
            help={<>{isDay(date) && date >= '2000' && <strong className="text-[var(--main-text,var(--text))]">{longDate(date)}. </strong>}{preset ? `Başlangıç olayı: ${preset.start}.` : 'Tebliğ günü veya sürenin başladığı gün.'}{isDay(given) && date === given && ' Tarih Noblerai’deki sorunuzdan veya belgenizden alındı; tebliğ belgesinden doğrulayın.'}</>}
          >
            <Input id={id + 'tarih'} type="date" lang="tr" className="[html[data-theme='dark-mode']_&]:[color-scheme:dark]" min="2000-01-01" max="2099-12-31" aria-describedby={id + 'tarih-yardim'} value={date} onChange={(event) => setDate(event.target.value)} />
          </Field>

          <label className="flex min-h-[44px] items-start gap-3 text-sm">
            <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--primary)]" checked={electronic} onChange={(event) => setElectronic(event.target.checked)} />
            <span>
              <span className="font-medium">E-tebligat</span>
              <span className={cn('block', muted)}>Girdiğiniz tarih, iletinin adrese ulaştığı günse işaretleyin. Tebliğ edilmiş sayıldığı günü girdiyseniz işaretlemeyin.</span>
            </span>
          </label>

          {result?.ok && result.asksRecess && (
            <fieldset>
              <legend className="text-sm font-medium">Bu iş adli tatilde görülüyor mu?</legend>
              <p className={muted}>
                Nafaka, işçi davaları ve ihtiyati tedbir gibi işlerde süre uzamaz. <LawLink law={lawRef('HMK m. 103')} />
              </p>
              <div className="mt-1 flex flex-wrap gap-x-6">
                {answers.map(([value, name]) => (
                  <label key={value} className="flex min-h-[44px] items-center gap-2 text-sm">
                    <input type="radio" name={id + 'adli'} className="h-5 w-5 accent-[var(--primary)]" value={value} checked={seen === value} onChange={() => setSeen(value)} />
                    {name}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Sonuç</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <div role="status">
            {result?.ok ? <Due result={result} today={today} /> : <p className={result ? notice : muted}>{result ? result.reason : 'Süre türünü ve tarihi girin; son gün burada görünür.'}</p>}
          </div>
          {result?.ok && (
            <>
              {result.warnings.map((text) => <p key={text} className={notice}>{text}</p>)}
              {result.alternatives.map((item) => (
                <div key={item.date} className={notice}>
                  <p className="font-semibold">Diğer olasılık: {longDate(item.date)}</p>
                  <p>{item.text} {remaining(item.date, today).text}</p>
                </div>
              ))}
              {result.notes.map((text) => <p key={text} className={notice}>{text}</p>)}
            </>
          )}
          {!!result?.steps.length && (
            <section aria-labelledby={id + 'adim'}>
              <h3 id={id + 'adim'} className="font-semibold">Hesap adımları</h3>
              <ol className="mt-2 divide-y divide-[var(--border)]">
                {result.steps.map((step, at) => (
                  <li key={step.title} className="py-3 text-sm">
                    <p className="flex flex-wrap justify-between gap-x-4 font-medium">
                      <span>{at + 1}. {step.title}</span>
                      {step.date && <span>{longDate(step.date)}</span>}
                    </p>
                    <p className={muted}>{step.text}</p>
                    {step.law && <LawLink law={step.law} />}
                  </li>
                ))}
              </ol>
            </section>
          )}
          <p className={notice}>{deadlineDisclaimer}</p>
          {result?.ok && (
            <AddToCase
              key={[type, result.due, label].join()}
              label={label}
              law={preset?.law}
              deadlineType={preset?.deadlineType ?? 'due_date'}
              result={result}
              past={remaining(result.due, today).past}
              wanted={params?.get('caseId') ?? ''}
              picked={picked}
              pick={setPicked}
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function Field({ label, id, help, children }: { label: string; id: string; help?: ReactNode; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium">{label}</label>
      {children}
      {help && <p id={id + '-yardim'} className={cn('mt-1', muted)}>{help}</p>}
    </div>
  );
}

function Due({ result, today }: { result: Extract<DeadlineResult, { ok: true }>; today: string }) {
  const { past, text } = remaining(result.due, today);
  const open = past && result.alternatives.find((item) => !remaining(item.date, today).past);
  return (
    <>
      <p className={muted}>Son gün</p>
      <p className={cn('text-4xl font-semibold leading-tight tracking-tight sm:text-5xl', past && 'text-[var(--error)]')}>{shortDate(result.due)}</p>
      <p className="text-2xl">{weekday(result.due)}</p>
      <p className={cn('mt-2 text-lg font-semibold', past && 'text-[var(--error)]')}>{past ? 'Süre geçti. ' : ''}{text}</p>
      {open && <p className="text-sm">Aşağıdaki diğer olasılıkta süre {shortDate(open.date)} tarihine kadar sürer.</p>}
    </>
  );
}

type AddProps = { label: string; law?: string; deadlineType: 'due_date' | 'objection_deadline' | 'response_deadline'; result: Extract<DeadlineResult, { ok: true }>; past: boolean; wanted: string; picked?: string; pick: (id: string) => void };
function AddToCase({ label, law, deadlineType, result, past, wanted, picked, pick }: AddProps) {
  const guest = useGuest();
  const id = useId();
  const client = useQueryClient();
  const problems = useFieldErrors();
  const [state, setState] = useState<{ busy?: boolean; done?: 'saved' | 'exists'; error?: string }>({});
  // Çift tıklamada ikinci istek, ekran yenilenmeden önce de durdurulur.
  const working = useRef(false);
  const cases = useQuery({
    queryKey: ['dashboard', 'deadline', 'cases'],
    queryFn: async () => {
      const query = { quickView: 'active', statusFilter: 'all', sortBy: 'updated_desc' } as const;
      return guest ? (await guest.list({ ...query, page: 1, pageSize: 100 })).items : fetchAllDashboardCases(query);
    },
    staleTime: 120000,
  });
  const options = cases.data ?? [];
  const match = options.find((item) => item.id === wanted || item.caseCode === wanted)?.id;
  // Açık dosyalar arasında olmayan dosyada yetkiyi sunucu denetler.
  const unlisted = !guest && !!cases.data && !!wanted && !match;
  const caseId = picked ?? match ?? (unlisted ? wanted : '');

  const dosya = problems.field('dosya');

  async function save() {
    if (working.current || state.done) return;
    if (problems.check({ dosya: !caseId && 'Dosya seçin.' })) return;
    working.current = true;
    setState({ busy: true });
    try {
      const done = await saveDeadline(guest?.request ?? fetch, { caseId, label, law, deadlineType, result });
      setState({ done });
      void client.invalidateQueries({ queryKey: ['dashboard'] });
    } catch (error) {
      setState({ error: error instanceof Error ? error.message : 'Kayıt oluşturulamadı.' });
    } finally {
      working.current = false;
    }
  }

  return (
    <section aria-labelledby={id + 'baslik'} className="border-t border-[var(--border)] pt-5">
      <h3 id={id + 'baslik'} className="font-semibold">Takvime ve görevlere ekle</h3>
      {past ? (
        <p className={cn('mt-1', muted)}>Son gün geçtiği için kayıt eklenmez.</p>
      ) : (
        <div className="mt-3 space-y-3">
          <Field
            label="Dosya"
            id={id + 'dosya'}
            help={guest ? 'Kayıt yalnız bu tarayıcı sekmesinde tutulur; Görevler ve Takvim’de görünür.' : 'Son gün takvime işlenir; 7, 3 ve 1 gün öncesine hatırlatma eklenir.'}
          >
            <Select
              {...dosya}
              aria-describedby={[dosya['aria-describedby'], id + 'dosya-yardim'].filter(Boolean).join(' ')}
              id={id + 'dosya'}
              value={caseId}
              disabled={cases.isLoading || state.busy}
              onChange={(event) => {
                pick(event.target.value);
                setState({});
              }}
            >
              <option value="">{cases.isLoading ? 'Dosyalar yükleniyor…' : 'Dosya seçin'}</option>
              {unlisted && <option value={wanted}>Açtığınız dosya</option>}
              {options.map((item) => <option key={item.id} value={item.id}>{[item.caseCode, item.title].filter(Boolean).join(' · ')}</option>)}
            </Select>
            {problems.message('dosya')}
          </Field>
          {cases.isError && (
            <p role="alert" className="text-sm">
              Dosyalar yüklenemedi. <button type="button" className="min-h-[44px] underline" onClick={() => void cases.refetch()}>Tekrar dene</button>
            </p>
          )}
          {cases.data && !options.length && !unlisted && (
            <p className={muted}>Açık dosya yok. <WorkspaceLink className="underline" href="/dashboard/cases">Dosya oluşturun</WorkspaceLink></p>
          )}
          <Button className="w-full sm:w-auto" aria-disabled={state.busy || !!state.done} onClick={() => void save()}>
            {state.busy ? 'Ekleniyor…' : state.done ? 'Eklendi' : 'Takvime ve görevlere ekle'}
          </Button>
          <div role="status" className="text-sm">
            {state.done && (
              <p>
                {state.done === 'saved' ? `${label} için ${shortDate(result.due)} tarihi eklendi.` : 'Bu son gün dosyada zaten kayıtlı; ikinci kayıt oluşturulmadı.'}{' '}
                <WorkspaceLink className="inline-block py-1 underline" href="/dashboard/tasks">Görevleri aç</WorkspaceLink>{' · '}
                <WorkspaceLink className="inline-block py-1 underline" href="/dashboard/calendar">Takvimi aç</WorkspaceLink>
              </p>
            )}
          </div>
          {state.error && <p role="alert" className="text-sm font-medium text-[var(--error)]">{state.error}</p>}
        </div>
      )}
    </section>
  );
}
