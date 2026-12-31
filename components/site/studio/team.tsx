'use client';

import { useState } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { usePersonalization } from '@/components/personalization/provider';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { cardName, checkCard, type TeamCard, type TeamInvite, type TeamRow } from '@/lib/site/team';
import { ProNote } from './pro-note';
import { SiteTabs } from './tabs';
import { TeamCardForm } from './team-card';
import { useTeam } from './use-team';

const box = 'space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5';
type Asking = { title: string; text: string; action: string; run: () => Promise<string | null>; done: string };

const stateOf = (row: TeamRow) =>
  !row.inOffice ? 'Bürodan ayrıldığı için sitede görünmüyor.'
  : row.shown ? (row.changed ? 'Sitede. Yeni bilgi onayladı, sitede eski hâli duruyor.' : 'Sitede görünüyor.')
  : row.card ? 'Bilgilerini onayladı, siteye eklemenizi bekliyor.'
  : row.declined ? 'Sitede yer almak istemedi.'
  : row.invited ? 'Davet edildi. Web sitem, Ekip bölümünden bilgilerini onaylaması gerekiyor.'
  : row.self ? 'Kartınızı doldurursanız kendi sayfanız olur.' : 'Davet edilmedi.';

/** Üyenin onayladığı bilgiler; site sahibi eklemeden önce aynen bunu görür. */
function Card({ card, photo }: { card: TeamCard; photo: string | null }) {
  const lines = ([['Görev', card.role], ['Baro', [card.bar, card.registry].filter(Boolean).join(', ')], ['Başlangıç', card.start], ['Üniversite', card.school], ['Yabancı dil', card.languages], ['E-posta', card.email], ['LinkedIn', card.linkedin], ['İngilizce görev', card.enRole]] as const).filter(([, value]) => value);
  const findings = checkCard(card);
  return (
    <div className="flex flex-wrap gap-4 text-sm">
      {photo && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photo} alt={card.name} className="h-28 w-[90px] rounded-lg object-cover" />
      )}
      <div className="min-w-0 flex-1 basis-60 space-y-2 [overflow-wrap:anywhere]">
        <p className="font-semibold">{cardName(card)}</p>
        <dl className="space-y-1">{lines.map(([label, value]) => <div key={label} className="flex flex-wrap gap-x-2"><dt className="text-[var(--secondary)]">{label}:</dt><dd>{value}</dd></div>)}</dl>
        {card.about && <p className="whitespace-pre-line">{card.about}</p>}
        {card.enAbout && <p lang="en" className="whitespace-pre-line">{card.enAbout}</p>}
        {findings.map((item, at) => <p key={at} className="rounded-lg border-l-4 border-[var(--warning,#b45309)] px-3 py-2"><strong>“{item.found}”</strong> {item.kind.toLocaleLowerCase('tr')} sayılabilir. {item.advice}</p>)}
      </div>
    </div>
  );
}

export function SiteTeam() {
  const { status: accountStatus, account } = usePersonalization();
  const blocked = account?.role === 'client';
  const assistant = account?.role === 'assistant';
  const { data, status, act, saveCard } = useTeam(blocked ? null : (account?.id ?? null));
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState<Asking | null>(null);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);

  if (accountStatus === 'error') return <p role="alert" className={box}>Hesabınız alınamadı. Bağlantınızı kontrol edip sayfayı yenileyin.</p>;
  if (accountStatus === 'loading') return <div role="status" aria-label="Ekip yükleniyor" className="h-80 animate-pulse rounded-2xl bg-[var(--border)]" />;
  if (!account || blocked || status === 'off')
    return (
      <div className="space-y-5">{!blocked && <SiteTabs />}
        <section className={box}><h2 className="text-lg font-semibold">Ekip</h2>
          {blocked ? <p>Bu ekran büro üyeleri içindir.</p> : account ? <p>Ekip bilgileri hesapta saklanır. Hesapta saklama henüz açık değil.</p> : <p>Ekip kurmak için <a className="font-semibold underline" href="/signup?switch=1">ücretsiz üye olun</a>.</p>}
        </section>
      </div>
    );
  if (status === 'error') return <section className={box}><p role="alert">Ekip alınamadı. Bağlantınızı kontrol edin.</p><Button variant="outline" size="sm" onClick={() => location.reload()}>Yeniden dene</Button></section>;
  if (!data) return <div role="status" aria-label="Ekip yükleniyor" className="h-80 animate-pulse rounded-2xl bg-[var(--border)]" />;

  async function run(work: () => Promise<string | null>, done: string) {
    setAsking(null);
    setBusy(true);
    setMessage(null);
    const error = await work();
    setBusy(false);
    setMessage(error ? { text: error, error: true } : { text: done });
  }
  const saved = (text: string) => { setOpen(null); setMessage({ text }); };
  const form = (id: string, site: string, office: string, own: boolean, card: TeamCard | null, photo: string | null) => (
    <TeamCardForm id={id} start={card ?? data.start} photo={photo} office={office} own={own} lawyer={!assistant} save={(value, blob) => saveCard(site, value, blob)} done={saved} />
  );
  const invite = (item: TeamInvite) => {
    const key = 'davet-' + item.site;
    return (
      <section key={item.site} className={box}>
        <h2 className="text-lg font-semibold">{item.office} sitesindeki kartınız</h2>
        <p className="text-sm">{item.shown ? 'Bilgileriniz sitede görünüyor.' : item.card ? 'Bilgilerinizi onayladınız. Site sahibi ekleyince görünecek.' : 'Büronuz sizi sitesinin ekip bölümüne eklemek istiyor. Hangi bilgilerin görüneceğini siz belirlersiniz.'}</p>
        {open === key ? form(key, item.site, item.office, false, item.card, item.photo) : (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={busy} onClick={() => setOpen(key)}>{item.card ? 'Bilgilerimi düzenle' : 'Bilgilerimi gir'}</Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => setAsking({ title: 'Sitede yer almak istemiyor musunuz?', text: 'Bilgileriniz ve fotoğrafınız silinir. Sitedeyseniz en geç bir dakika içinde kalkar.', action: 'Beni çıkar', done: 'Bilgileriniz kaldırıldı.', run: () => act({ action: 'decline', site: item.site }) })}>{item.card ? 'Onayımı geri çek' : 'İstemiyorum'}</Button>
          </div>
        )}
      </section>
    );
  };
  const listed = data.rows.filter((row) => row.invited);
  const move = (row: TeamRow, by: number) => {
    const members = listed.map(({ member }) => member);
    const at = members.indexOf(row.member);
    [members[at], members[at + by]] = [members[at + by], members[at]];
    void run(() => act({ action: 'order', members }), 'Sıra değişti.');
  };

  return (
    <div className="space-y-5">
      {!assistant && <SiteTabs />}
      {message && <p role={message.error ? 'alert' : 'status'} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-sm">{message.text}</p>}
      {!data.pro && <ProNote><p>Ekibinizi şimdiden hazırlayabilirsiniz. Ziyaretçiler ekip sayfalarını Pro üyelik açılınca görür.</p></ProNote>}
      {data.invites.map(invite)}
      {assistant && !data.invites.length && <section className={box}><h2 className="text-lg font-semibold">Ekip</h2><p>Şu an bir davetiniz yok. Büronuzdaki avukat sizi sitesinin ekibine davet edince burada görürsünüz.</p></section>}
      {!assistant && (
        <section className={box}>
          <h2 className="text-lg font-semibold">Sitenizdeki ekip</h2>
          <p className="max-w-2xl text-sm text-[var(--secondary)]">Ekip yalnız büro sitesinde görünür. Davet ettiğiniz kişi kendi bilgilerini yazıp onaylar, sonra siz siteye eklersiniz. Davetli kişiye haber verin, ayrıca e-posta gitmez.</p>
          {!data.office && <p className="text-sm">Bir büroya bağlı olmadığınız için burada yalnız kendi kartınızı doldurabilirsiniz.</p>}
          <ul className="divide-y divide-[var(--border)]">
            {data.rows.map((row) => {
              const at = listed.indexOf(row);
              const key = 'uye-' + row.member;
              return (
                <li key={row.member} className="space-y-3 py-4" data-uye={row.name}>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0 basis-60 grow">
                      <p className="font-semibold [overflow-wrap:anywhere]">{row.name}{row.self && ' (siz)'}</p>
                      <p className="text-sm text-[var(--secondary)]">{stateOf(row)}</p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {at >= 0 && listed.length > 1 && <>
                        <Button size="icon" variant="ghost" disabled={busy || at === 0} aria-label={`${row.name}: yukarı al`} onClick={() => move(row, -1)}><ArrowUp size={17} aria-hidden /></Button>
                        <Button size="icon" variant="ghost" disabled={busy || at === listed.length - 1} aria-label={`${row.name}: aşağı al`} onClick={() => move(row, 1)}><ArrowDown size={17} aria-hidden /></Button>
                      </>}
                      {row.self && <Button size="sm" variant="outline" aria-expanded={open === key} disabled={busy} onClick={() => setOpen(open === key ? null : key)}>{row.card ? 'Kartımı düzenle' : 'Kartımı doldur'}</Button>}
                      {!row.self && row.inOffice && (!row.invited || row.declined) && <Button size="sm" disabled={busy} onClick={() => void run(() => act({ action: 'invite', member: row.member }), `${row.name} davet edildi. Kendisine haber verin.`)}>{row.declined ? 'Yeniden davet et' : 'Davet et'}</Button>}
                      {!row.self && row.card && <Button size="sm" variant="outline" aria-expanded={open === key} onClick={() => setOpen(open === key ? null : key)}>Bilgilerini gör</Button>}
                      {row.card && row.inOffice && (!row.shown || row.changed) && <Button size="sm" disabled={busy} onClick={() => void run(() => act({ action: 'show', member: row.member, cardId: row.cardId }), `${row.name} siteye eklendi.`)}>{row.shown ? 'Yeni hâlini siteye al' : 'Siteye ekle'}</Button>}
                      {row.shown && <Button size="sm" variant="outline" disabled={busy} onClick={() => void run(() => act({ action: 'hide', member: row.member }), `${row.name} siteden kaldırıldı.`)}>Siteden kaldır</Button>}
                      {row.invited && <Button size="sm" variant="ghost" disabled={busy} onClick={() => setAsking({ title: `${row.name} ekipten çıkarılsın mı?`, text: 'Onayladığı bilgiler ve fotoğraf silinir. Yeniden eklemek için bilgilerini baştan onaylaması gerekir.', action: 'Ekipten çıkar', done: `${row.name} ekipten çıkarıldı.`, run: () => act({ action: 'remove', member: row.member }) })}>Çıkar</Button>}
                    </div>
                  </div>
                  {open === key && (row.self ? form(key, data.me, '', true, row.card, row.photo) : row.card && <Card card={row.card} photo={row.photo} />)}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {asking && <ConfirmDialog title={asking.title} action={asking.action} cancel={() => setAsking(null)} confirm={() => void run(asking.run, asking.done)}><p>{asking.text}</p></ConfirmDialog>}
    </div>
  );
}
