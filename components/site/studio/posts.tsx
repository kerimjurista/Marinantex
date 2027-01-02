'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import type { Route } from 'next';
import { useSearchParams } from 'next/navigation';
import { FileText, Pencil, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { formatDateTR } from '@/lib/date';
import { draftContent } from '@/lib/site/draft';
import { MAX_POSTS, postState, type PostRow } from '@/lib/site/post';
import { cardName } from '@/lib/site/team';
import { ProNote } from './pro-note';
import { SiteTabs } from './tabs';
import { useTeam } from './use-team';
import { useSiteDraft } from './use-draft';
import { postImage, useSitePosts } from './use-post';

const loading = () => <div role="status" aria-label="Yazma ekranı yükleniyor" className="h-80 animate-pulse rounded-2xl bg-[var(--border)]" />;
const PostEditor = dynamic(() => import('./post-editor').then((module) => module.PostEditor), { ssr: false, loading });
const box = 'space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5';
const NEW = 'yeni';

export function SitePosts() {
  const { status, account, state } = useSiteDraft();
  const owner = state?.remote ? (account?.id ?? null) : null;
  const wanted = useSearchParams()?.get('yazi') ?? null;
  const { data: team } = useTeam(owner);
  const authors = useMemo(() => [...new Set((team?.people ?? []).map(({ card }) => cardName(card)))], [team]);
  const { rows, setRows, status: listStatus, load } = useSitePosts(owner);
  /** Bu sekmede açılan yeni yazı; ilk kayıtta adrese kimliği yazılır, yazma ekranı yeniden kurulmaz. */
  const created = useRef<string | null>(null);
  const [round, setRound] = useState(0);
  const [start, setStart] = useState<'belge' | undefined>();
  const [removing, setRemoving] = useState<PostRow | null>(null);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const siteContent = useMemo(() => state && { tr: draftContent(state.draft), en: draftContent(state.draft, null, undefined, 'en') }, [state]);

  // Tarayıcının geri düğmesiyle listeye dönülünce de liste yenilenir, o yazı yeniden açılırsa kayıtlı hâli gelir.
  useEffect(() => {
    if (wanted) return;
    created.current = null;
    void load();
  }, [wanted, load]);

  const go = useCallback((id: string | null, replace = false) => {
    const url = new URL(location.href);
    if (id) url.searchParams.set('yazi', id);
    else url.searchParams.delete('yazi');
    window.history[replace ? 'replaceState' : 'pushState'](null, '', url);
  }, []);
  const begin = (from?: 'belge') => {
    created.current = null;
    setRound((value) => value + 1);
    setStart(from);
    setMessage(null);
    go(NEW);
  };
  const leave = () => {
    created.current = null;
    setStart(undefined);
    go(null);
  };
  async function remove(row: PostRow) {
    setRemoving(null);
    try {
      const response = await fetch(`/api/site/posts?owner=${owner}&id=${row.id}`, { method: 'DELETE' });
      if (!response.ok) throw new Error();
      setRows((current) => current?.filter(({ id }) => id !== row.id) ?? null);
      setMessage({ text: 'Yazı silindi.' });
    } catch {
      setMessage({ text: 'Yazı silinemedi. Tekrar deneyin.', error: true });
    }
  }

  if (status === 'blocked') return <p className={box}>Web sitesini avukat kendi hesabından hazırlar. Asistan hesabında bu ekran açılmaz.</p>;
  if (status === 'error' || listStatus === 'error')
    return <section className={box}><p role="alert">Yazılarınız alınamadı. Bağlantınızı kontrol edin.</p><Button variant="outline" size="sm" onClick={() => location.reload()}>Yeniden dene</Button></section>;
  if (!state || !siteContent) return loading();
  if (!owner || listStatus === 'off')
    return (
      <div className="space-y-5"><SiteTabs />
        <section className={box}>
          <h2 className="text-lg font-semibold">Yayınlar</h2>
          {account ? <p>Yazılar hesapta saklanır. Hesapta saklama henüz açık değil.</p> : <p>Makale ve duyuru yazmak için <a className="font-semibold underline" href="/signup?switch=1">ücretsiz üye olun</a>. Yazılar hesabınızda saklanır.</p>}
        </section>
      </div>
    );

  if (wanted) {
    const fresh = wanted === NEW || wanted === created.current;
    return <PostEditor key={fresh ? `${NEW}-${round}` : wanted} owner={owner} id={fresh ? null : wanted} start={fresh ? start : undefined} site={state.draft} siteContent={siteContent} authors={authors} status={state.site} created={(id) => { created.current = id; go(id, true); }} leave={leave} />;
  }
  if (!rows) return loading();
  const full = rows.length >= MAX_POSTS;
  return (
    <div className="space-y-5">
      <SiteTabs />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-[var(--secondary)]">Makale, hukuki gelişme, bülten, video ve etkinlik ekleyin. Bir yazı yalnız siz yayınlayınca görünür.</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={full} onClick={() => begin('belge')}><FileText size={17} aria-hidden />Belgeden oluştur</Button>
          <Button disabled={full} onClick={() => begin()}><Plus size={17} aria-hidden />Yeni yazı</Button>
        </div>
      </div>
      {state.site && !state.site.pro && <ProNote><p>Yazılarınızı şimdiden hazırlayabilirsiniz. Ziyaretçiler onları Pro üyelik açılınca görür.</p></ProNote>}
      {!state.site?.online && rows.some((row) => row.live) && <p className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-sm">Siteniz henüz yayında değil. Yayınladığınız yazılar site açılınca görünür. <Link className="font-semibold underline" href={'/dashboard/site?adim=onizleme' as Route}>Siteyi yayınla</Link></p>}
      {full && <p className="text-sm">En çok {MAX_POSTS} yazı saklanabilir. Yeni yazı için eski birini silin.</p>}
      {message && <p role={message.error ? 'alert' : 'status'} className="text-sm">{message.text}</p>}
      {rows.length === 0 ? (
        <section className={box}><h2 className="text-lg font-semibold">Henüz yazı yok</h2><p className="text-sm">Baştan yazabilir ya da UDF Editörü’ndeki bir belgeyi, bir UDF veya Word dosyasını yazıya çevirebilirsiniz.</p></section>
      ) : (
        <ul className="divide-y divide-[var(--border)] rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
          {rows.map((row) => {
            const title = row.draft.title.trim() || 'Başlıksız yazı';
            return (
              <li key={row.id} className="flex flex-wrap items-center gap-4 p-4">
                {row.draft.cover && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={postImage(row.draft.cover)} alt="" className="h-14 w-[90px] rounded-lg object-cover" />
                )}
                <div className="min-w-0 flex-1 basis-60">
                  <button type="button" className="text-left font-semibold underline-offset-4 [overflow-wrap:anywhere] hover:underline" onClick={() => go(row.id)}>{title}</button>
                  <p className="text-sm text-[var(--secondary)]">{[row.draft.lang === 'en' && 'İngilizce', row.draft.type, row.draft.area, row.draft.author, `son değişiklik ${formatDateTR(row.updatedAt)}`].filter(Boolean).join(', ')}</p>
                  <p className="text-sm font-medium">{postState(row).label}{!row.live && ', sitede görünmüyor'}</p>
                </div>
                <div className="flex gap-1">
                  <Button size="sm" variant="outline" aria-label={`Düzenle: ${title}`} onClick={() => go(row.id)}><Pencil size={16} aria-hidden />Düzenle</Button>
                  <Button size="icon" variant="ghost" aria-label={`Sil: ${title}`} onClick={() => setRemoving(row)}><Trash2 size={17} aria-hidden /></Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {removing && (
        <ConfirmDialog title="Yazı silinsin mi?" action="Yazıyı sil" cancel={() => setRemoving(null)} confirm={() => void remove(removing)}>
          <p>“{removing.draft.title.trim() || 'Başlıksız yazı'}” görselleriyle birlikte silinir{removing.live ? ', sitenizden de kalkar' : ''}. Bu işlem geri alınamaz.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
