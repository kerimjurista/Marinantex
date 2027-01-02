'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { usePersonalization } from '@/components/personalization/provider';
import type { SiteStatus } from '@/lib/site/address';
import { profileDraft, readDraft, type LiveCopy, type ProfileSource, type SiteDraft } from '@/lib/site/draft';

export type Version = { id: string; at: string };
type Loaded = { storage: boolean; source: ProfileSource; draft: unknown; revision: number; published: string | null; live: LiveCopy | null; versions: Version[]; status: SiteStatus | null };
type State = {
  draft: SiteDraft;
  source: ProfileSource;
  /** Hesapta mı, yalnız bu tarayıcıda mı saklanıyor. */
  remote: boolean;
  /** Henüz hiç kaydedilmemiş, profilden doldurulmuş taslak. */
  fresh: boolean;
  /** Üye olmadan önce bu tarayıcıda başlanan taslak. */
  earlier: SiteDraft | null;
  published: string | null;
  /** Ziyaretçinin gördüğü sürüm. */
  live: LiveCopy | null;
  versions: Version[];
  /** Hesapta saklama yoksa boştur. */
  site: SiteStatus | null;
};
export type SaveState = 'idle' | 'saving' | 'saved' | 'error' | 'stale';

const localKey = (owner: string) => 'lexlieu.site.v1.' + owner;
const readLocal = (owner: string): SiteDraft | null => {
  try {
    return readDraft(JSON.parse(localStorage.getItem(localKey(owner)) ?? 'null'));
  } catch {
    return null;
  }
};

export function useSiteDraft() {
  const { status, account, settings } = usePersonalization();
  const [state, setState] = useState<State | null>(null);
  const [failed, setFailed] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [attempt, setAttempt] = useState(0);
  const owner = account?.id ?? null;
  const blocked = account?.role === 'assistant' || account?.role === 'client';
  const guestSettings = useRef(settings);
  guestSettings.current = settings;

  const editor = useRef('');
  const revision = useRef(0);
  /** Ekrandaki son taslak; art arda gelen değişiklikler birbirini ezmez. */
  const latest = useRef<SiteDraft | null>(null);
  const pending = useRef<SiteDraft | null>(null);
  const running = useRef<Promise<void> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const live = useRef<{ owner: string | null; remote: boolean } | null>(null);

  useEffect(() => {
    if (status !== 'ready' || blocked) return;
    let gone = false;
    editor.current ||= crypto.randomUUID();
    setFailed(false);
    async function load() {
      if (!owner) {
        const { title, about, card } = guestSettings.current;
        const source = { name: '', email: null, title, about, card, office: '', hasPhoto: false };
        const saved = readLocal('guest');
        live.current = { owner: null, remote: false };
        latest.current = saved ?? profileDraft(source);
        setState({ draft: latest.current, source, remote: false, fresh: !saved, earlier: null, published: null, live: null, versions: [], site: null });
        return;
      }
      const response = await fetch('/api/site?owner=' + owner, { cache: 'no-store' });
      if (!response.ok) throw new Error('site');
      const body = (await response.json()) as Loaded;
      if (gone) return;
      const saved = body.storage ? readDraft(body.draft) : readLocal(owner);
      revision.current = body.revision;
      live.current = { owner, remote: body.storage };
      latest.current = saved ?? profileDraft(body.source);
      setState({
        draft: latest.current, source: body.source, remote: body.storage, fresh: !saved,
        earlier: saved ? null : readLocal('guest'), published: body.published, live: body.live ?? null, versions: body.versions, site: body.status,
      });
      setSaveState('idle');
    }
    load().catch(() => !gone && setFailed(true));
    return () => {
      gone = true;
      setState(null);
      setSaveState('idle');
    };
  }, [status, owner, blocked, attempt]);

  /** Bekleyen değişikliği gönderir. `leaving`: sayfa kapanıyor, önceki kaydın bitmesi beklenmez. */
  const flush = useCallback(async (leaving = false): Promise<boolean> => {
    clearTimeout(timer.current);
    if (running.current && !leaving) await running.current;
    const target = live.current;
    const draft = pending.current;
    if (!draft || !target) return true;
    pending.current = null;
    let ok = false;
    const send = async () => {
      const body = JSON.stringify({ draft, revision: revision.current, editor: editor.current });
      try {
        const response = await fetch('/api/site?owner=' + target.owner, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body,
          // Tarayıcı, sayfa kapanırken 64 KB'tan uzun isteği hiç göndermez; uzun taslak sıradan istekle gider.
          keepalive: leaving && new Blob([body]).size < 60_000,
        });
        if (live.current !== target) return;
        if (response.status === 409) return setSaveState('stale');
        if (!response.ok) throw new Error('save');
        revision.current = ((await response.json()) as { revision: number }).revision;
        ok = true;
        if (!pending.current) setSaveState('saved');
      } catch {
        // Bu arada yazılan yeni hâl varsa o gönderilir.
        pending.current ??= draft;
        setSaveState('error');
      }
    };
    running.current = send();
    await running.current;
    running.current = null;
    return ok;
  }, []);

  const stale = saveState === 'stale';
  const change = useCallback((patch: Partial<SiteDraft>) => {
    const target = live.current;
    if (!target || !latest.current || stale) return;
    const draft = { ...latest.current, ...patch };
    latest.current = draft;
    setState((current) => current && { ...current, draft, fresh: false, earlier: null });
    if (target.remote) {
      pending.current = draft;
    } else {
      try {
        localStorage.setItem(localKey(target.owner ?? 'guest'), JSON.stringify(draft));
      } catch {
        return setSaveState('error');
      }
    }
    if (!target.remote) return setSaveState('saved');
    setSaveState('saving');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 700);
  }, [flush, stale]);

  useEffect(() => {
    const leave = () => void flush(true);
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      void flush(true);
      live.current = null;
    };
  }, [flush]);

  /** Taslağa dayanan işlemler: önce bekleyen kayıt biter, sonra sunucu ekrandaki sürüm numarasıyla çalışır. Hata metni ya da null döner. */
  const act = useCallback(async (kind: 'publish' | 'check' | 'close', address?: string): Promise<string | null> => {
    const failure = { publish: 'Sürüm kaydedilemedi.', check: 'Onaya gönderilemedi.', close: 'Site yayından kaldırılamadı.' }[kind];
    const target = live.current;
    if (!target?.remote) return 'Bunun için hesabınızla giriş yapın.';
    if (kind !== 'close' && !(await flush())) return 'Taslak kaydedilemedi. Bağlantınızı kontrol edip yeniden deneyin.';
    const sent = latest.current;
    try {
      const response = await fetch(`/api/site/${kind === 'check' ? 'check' : 'publish'}?owner=${target.owner}`, {
        method: kind === 'close' ? 'DELETE' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: kind === 'close' ? undefined : JSON.stringify({ revision: revision.current, address }),
      });
      const body = (await response.json()) as { error?: string; code?: string; published?: string; versions?: Version[]; status?: SiteStatus };
      if (body.code === 'STALE') setSaveState('stale');
      if (body.code === 'ADDRESS' || body.code === 'BLOCKED' || body.code === 'CHECK') {
        // Seçenekler veya onay bu arada değişti; ekran güncel durumu göstersin.
        const fresh = (await (await fetch('/api/site?owner=' + target.owner, { cache: 'no-store' })).json()) as Loaded;
        if (fresh.status) setState((current) => current && { ...current, site: fresh.status });
      }
      if (!response.ok) return body.error ?? failure;
      setState((current) => current && { ...current, published: body.published ?? current.published, live: kind === 'publish' && sent ? { site: sent, fromProfile: sent.photo === 'profil' } : current.live, versions: body.versions ?? current.versions, site: body.status ?? current.site });
      return null;
    } catch {
      return `${failure} Bağlantınızı kontrol edip yeniden deneyin.`;
    }
  }, [flush]);

  /** Yalnız yayın durumunu yeniler; yazılmakta olan taslağa dokunmaz. */
  const refresh = useCallback(async () => {
    const target = live.current;
    if (!target?.remote) return;
    try {
      const response = await fetch('/api/site?owner=' + target.owner, { cache: 'no-store' });
      const fresh = (await response.json()) as Loaded;
      if (response.ok && fresh.status && live.current === target) setState((current) => current && { ...current, site: fresh.status });
    } catch {
      // Eski durum ekranda kalır; sonraki açılışta düzelir.
    }
  }, []);

  const reload = useCallback(() => {
    pending.current = null;
    clearTimeout(timer.current);
    setAttempt((value) => value + 1);
  }, []);

  return { status: blocked ? 'blocked' : status === 'error' || failed ? 'error' : state ? 'ready' : 'loading', account, state, saveState, change, flush, act, refresh, reload } as const;
}
