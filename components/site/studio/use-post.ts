'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { newPost, type PostDraft, type PostRow } from '@/lib/site/post';
import { EMPTY_BODY, type Body } from '@/lib/site/post-body';
import type { SaveState } from './use-draft';

export const postImage = (id: string) => `/api/site/posts/image?id=${id}`;

export function useSitePosts(owner: string | null) {
  const [rows, setRows] = useState<PostRow[] | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'off' | 'error'>('loading');
  const load = useCallback(async () => {
    if (!owner) return;
    try {
      const response = await fetch('/api/site/posts?owner=' + owner, { cache: 'no-store' });
      if (!response.ok) throw new Error('posts');
      const body = (await response.json()) as { storage: boolean; posts: PostRow[] };
      setRows(body.posts);
      setStatus(body.storage ? 'ready' : 'off');
    } catch {
      setStatus('error');
    }
  }, [owner]);
  return { rows, setRows, status, load };
}

type State = { post: PostDraft; body: Body; slug: string | null; live: PostDraft | null; changed: boolean };
/** Tarayıcı, sayfa kapanırken en çok bu kadarını gönderir. */
const KEEPALIVE_LIMIT = 60_000;

/** Tek yazının taslağı. Metin yazma alanında durur; kaydedilirken `readBody` ile okunur. */
export function usePost({ owner, wanted, author, readBody, created }: { owner: string; wanted: string | null; author: string; readBody: () => Body | null; created: (id: string) => void }) {
  const [state, setState] = useState<State | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading');
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [message, setMessage] = useState('');
  const id = useRef(wanted ?? '');
  const editor = useRef('');
  const revision = useRef(0);
  const post = useRef<PostDraft | null>(null);
  const body = useRef<Body>(EMPTY_BODY);
  const dirty = useRef(false);
  const stale = useRef(false);
  const running = useRef<Promise<void> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const latest = useRef({ readBody, created, author });
  latest.current = { readBody, created, author };

  useEffect(() => {
    let gone = false;
    editor.current ||= crypto.randomUUID();
    async function load() {
      let next: State = { post: newPost(latest.current.author), body: EMPTY_BODY, slug: null, live: null, changed: true };
      if (wanted) {
        const response = await fetch(`/api/site/posts?owner=${owner}&id=${wanted}`, { cache: 'no-store' });
        if (gone) return;
        if (response.status === 404 || response.status === 400) return setStatus('missing');
        if (!response.ok) throw new Error('post');
        const read = (await response.json()) as { post: PostRow; body: Body; revision: number };
        revision.current = read.revision;
        next = { post: read.post.draft, body: read.body, slug: read.post.slug, live: read.post.live, changed: read.post.changed };
      } else {
        id.current ||= crypto.randomUUID();
      }
      if (gone) return;
      post.current = next.post;
      body.current = next.body;
      setState(next);
      setStatus('ready');
    }
    load().catch(() => !gone && setStatus('error'));
    return () => { gone = true; };
  }, [owner, wanted]);

  const flush = useCallback(async (leaving = false): Promise<boolean> => {
    clearTimeout(timer.current);
    if (running.current && !leaving) await running.current;
    if (stale.current || !post.current) return false;
    if (!dirty.current) return true;
    dirty.current = false;
    body.current = latest.current.readBody() ?? body.current;
    let ok = false;
    const send = async () => {
      const text = JSON.stringify({ id: id.current, post: post.current, body: body.current, revision: revision.current, editor: editor.current });
      try {
        const response = await fetch('/api/site/posts?owner=' + owner, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: text, keepalive: leaving && text.length < KEEPALIVE_LIMIT });
        const answer = (await response.json().catch(() => ({}))) as { revision?: number; error?: string; code?: string };
        if (answer.code === 'STALE' || answer.code === 'OWNER_CHANGED') {
          stale.current = true;
          return setSaveState('stale');
        }
        if (!response.ok || !answer.revision) throw new Error(answer.error);
        const first = revision.current === 0;
        revision.current = answer.revision;
        ok = true;
        if (first && !leaving) latest.current.created(id.current);
        if (!dirty.current) setSaveState('saved');
      } catch (reason) {
        dirty.current = true;
        setMessage(reason instanceof TypeError || !(reason instanceof Error) ? '' : reason.message);
        setSaveState('error');
      }
    };
    running.current = send();
    await running.current;
    running.current = null;
    return ok;
  }, [owner]);

  /** Metin değiştiyse yamasız çağrılır. */
  const change = useCallback((patch: Partial<PostDraft> = {}) => {
    if (stale.current || !post.current) return;
    const next = { ...post.current, ...patch };
    post.current = next;
    dirty.current = true;
    setState((current) => current && (Object.keys(patch).length || !current.changed ? { ...current, post: next, changed: true } : current));
    setSaveState('saving');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 900);
  }, [flush]);

  useEffect(() => {
    const leave = () => void flush(true);
    // Son değişiklik kaydedilmeden sekme kapanırsa tarayıcı sorar.
    const ask = (event: BeforeUnloadEvent) => {
      if ((dirty.current || running.current) && !stale.current) event.preventDefault();
    };
    window.addEventListener('pagehide', leave);
    window.addEventListener('beforeunload', ask);
    return () => {
      window.removeEventListener('pagehide', leave);
      window.removeEventListener('beforeunload', ask);
      void flush(true);
    };
  }, [flush]);

  /** Görsel yalnız kayıtlı yazıya eklenebilir; hiç kaydedilmemiş yazı önce kaydedilir. */
  const upload = useCallback(async (image: Blob, cover = false): Promise<string> => {
    if (revision.current === 0) {
      dirty.current = true;
      if (!(await flush())) throw new Error('Yazı kaydedilemediği için görsel eklenemedi.');
    }
    const response = await fetch(`/api/site/posts/image?owner=${owner}&yazi=${id.current}${cover ? '&tur=kapak' : ''}`, { method: 'PUT', body: image });
    const answer = (await response.json().catch(() => ({}))) as { id?: string; error?: string };
    if (!response.ok || !answer.id) throw new Error(answer.error ?? 'Görsel kaydedilemedi. Tekrar deneyin.');
    return answer.id;
  }, [flush, owner]);

  const act = useCallback(async (kind: 'publish' | 'close'): Promise<string | null> => {
    const failure = kind === 'publish' ? 'Yazı yayınlanamadı.' : 'Yazı yayından kaldırılamadı.';
    if (kind === 'publish' && !(await flush())) return 'Yazı kaydedilemedi. Bağlantınızı kontrol edip yeniden deneyin.';
    try {
      const query = `?owner=${owner}&id=${id.current}`;
      const response = await fetch('/api/site/posts/publish' + query, kind === 'close' ? { method: 'DELETE' } : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: id.current, revision: revision.current }) });
      const answer = (await response.json()) as { error?: string; code?: string; slug?: string; live?: PostDraft };
      if (answer.code === 'STALE') {
        stale.current = true;
        setSaveState('stale');
      }
      if (!response.ok) return answer.error ?? failure;
      setState((current) => current && { ...current, live: answer.live ?? null, slug: answer.slug ?? current.slug, changed: dirty.current });
      return null;
    } catch {
      return `${failure} Bağlantınızı kontrol edip yeniden deneyin.`;
    }
  }, [flush, owner]);

  return { state, status, saveState, message, change, flush, upload, act };
}
