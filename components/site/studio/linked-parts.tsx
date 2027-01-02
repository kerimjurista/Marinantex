'use client';

import type { Route } from 'next';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { postState, type PostRow } from '@/lib/site/post';
import { card, hint, PartHead } from './fields';
import { ProNote } from './pro-note';

const action = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold';
const main = `${action} bg-[var(--primary)] text-[var(--on-primary,#fff)]`;
const side = `${action} border border-[var(--border)] hover:border-[var(--primary)]`;
const at = (id: string) => `/dashboard/site/yayinlar?yazi=${id}` as Route;

export const postCount = (rows: readonly PostRow[]) => {
  const live = rows.filter((row) => row.live).length;
  return [live && `${live} yayında`, rows.length - live && `${rows.length - live} taslak`].filter(Boolean).join(', ');
};

/** Yazıların sitede görünüp görünmediğini, görünmüyorsa nedenini söyler. Yazma ekranı Yayınlar sekmesindedir. */
export function PostsPart({ rows, pro, owner }: { rows: readonly PostRow[] | null; pro: boolean; owner: string | null }) {
  const drafts = (rows ?? []).filter((row) => !row.live).length;
  return (
    <section className={card}>
      <PartHead title="Yayınlar" note="Makale, duyuru ve videolarınız. Yayınladığınız yazı sitenize kendiliğinden eklenir." />
      {!pro && <ProNote><p>Ücretsiz sitede yayınlar görünmez. Yazdıklarınız saklanır, Pro üyelikle görünür.</p></ProNote>}
      {!owner ? <p className="text-sm">Yazılar hesapta saklanır. Yazmak için <a className="font-semibold underline" href="/signup?switch=1">ücretsiz üye olun</a>.</p>
        : !rows ? <p role="status" className={hint}>Yazılarınız yükleniyor…</p>
        : (
          <>
            {drafts > 0 && <p className="rounded-xl border-l-4 border-[var(--warning,#b45309)] bg-[color-mix(in_srgb,var(--warning,#b45309)_10%,var(--surface))] px-3 py-2 text-sm"><strong>{drafts} yazınız taslak.</strong> Yazıyı açıp “Yayınla” demeden sitede görünmez.</p>}
            {rows.length === 0 && <p className="text-sm">Henüz yazınız yok. İlk yazıyı yayınlayınca sitede Yayınlar bölümü açılır.</p>}
            <div className="flex flex-wrap gap-2">
              <Link className={main} href={at('yeni')}><Plus size={17} aria-hidden />Yeni yazı</Link>
              {rows.length > 0 && <Link className={side} href={'/dashboard/site/yayinlar' as Route}>Bütün yazılar</Link>}
            </div>
            <ul className="divide-y divide-[var(--border)]">
              {[...rows].sort((a, b) => Number(Boolean(a.live)) - Number(Boolean(b.live))).slice(0, 8).map((row) => (
                <li key={row.id} className="py-2.5 text-sm">
                  <Link className="font-medium underline-offset-4 [overflow-wrap:anywhere] hover:underline" href={at(row.id)}>{row.draft.title.trim() || 'Başlıksız yazı'}</Link>
                  <p className={row.live ? hint : 'text-sm font-medium text-[var(--warning,#b45309)]'}>{row.live ? postState(row).label : 'Taslak, sitede görünmüyor'}</p>
                </li>
              ))}
            </ul>
          </>
        )}
    </section>
  );
}

export function TeamPart({ names, pro }: { names: readonly string[]; pro: boolean }) {
  return (
    <section className={card}>
      <PartHead title="Ekip" note="Büronuzdaki avukatların kartları. Her avukat kartını kendi yazar, siz siteye eklersiniz." />
      {!pro && <ProNote><p>Ücretsiz sitede ekip görünmez, Pro üyelikle görünür.</p></ProNote>}
      {names.length > 0 ? <ul className="divide-y divide-[var(--border)] text-sm">{names.map((name) => <li key={name} className="py-2.5 font-medium">{name}</li>)}</ul> : <p className="text-sm">Sitede henüz kart yok.</p>}
      <Link className={main} href={'/dashboard/site/ekip' as Route}>Ekibi düzenle</Link>
    </section>
  );
}
