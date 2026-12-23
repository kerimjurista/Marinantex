'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { useThemeSettings, type UiAppearanceSettings } from '@/components/theme/theme-settings-provider';
import { DEFAULT_APPEARANCE_SETTINGS } from '@/lib/theme/theme-presets';
import {
  DEFAULT_PERSONALIZATION,
  readPersonalization,
  type Personalization,
  type PersonalizationPatch,
  type SavedAppearance,
} from '@/lib/personalization/settings';

type Account = {
  id: string;
  name: string;
  email: string | null;
  role: 'lawyer' | 'assistant' | 'client' | null;
  avatarVersion: string | null;
  /** Hesap tabloları kurulu değilse tercihler bu tarayıcıda kalır. */
  storage: boolean;
};
type SaveState = 'idle' | 'saving' | 'saved' | 'error';
type Value = {
  status: 'loading' | 'ready' | 'error';
  account: Account | null;
  settings: Personalization;
  saveState: SaveState;
  save: (patch: PersonalizationPatch) => void;
  setName: (name: string) => void;
  setAvatarVersion: (version: string | null) => void;
  retry: () => void;
};

const Context = createContext<Value | null>(null);
const OWNER_KEY = 'lexlieu.personal.owner';
const GUEST = 'guest';
const cacheKey = (owner: string) => 'lexlieu.personal.v1.' + owner;
const WORKSPACE = /^\/(dashboard|tools|office|cases|portal)(\/|$)/;

function readCache(owner: string): Personalization {
  try {
    return readPersonalization(JSON.parse(localStorage.getItem(cacheKey(owner)) ?? 'null'));
  } catch {
    return DEFAULT_PERSONALIZATION;
  }
}

/** Hesapta saklanan tercihlerin yalnız yerleşimi önbelleğe alınır; ad ve tanıtım yazısı tarayıcıda kalmaz. */
function writeCache(owner: string, settings: Personalization, full: boolean) {
  const { pinned, hidden, hiddenWidgets, cover, avatarColor } = settings;
  try {
    localStorage.setItem(cacheKey(owner), JSON.stringify(full ? settings : { pinned, hidden, hiddenWidgets, cover, avatarColor }));
    localStorage.setItem(OWNER_KEY, owner);
  } catch {}
}

function pickAppearance(value: SavedAppearance | UiAppearanceSettings): SavedAppearance {
  const { theme, followSystem, accent, fontFamily, fontSize, lineHeight, sidebarDensity, contrastLevel, reduceMotion } = value;
  return { theme, followSystem, accent, fontFamily, fontSize, lineHeight, sidebarDensity, contrastLevel, reduceMotion };
}

export function PersonalizationProvider({ children }: { children: ReactNode }) {
  const active = WORKSPACE.test(usePathname() ?? '');
  const { settings: appearance, isClient, updateSettings } = useThemeSettings();
  const [status, setStatus] = useState<Value['status']>('loading');
  const [account, setAccount] = useState<Account | null>(null);
  const [settings, setSettings] = useState<Personalization>(DEFAULT_PERSONALIZATION);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [attempt, setAttempt] = useState(0);

  const pending = useRef<PersonalizationPatch>({});
  const timer = useRef<number | undefined>(undefined);
  /** Hesapla eşitlenen son görünüm; null iken görünüm hesaba yazılmaz. */
  const synced = useRef<string | null>(null);
  /** Hesaptan gelen görünüm uygulanana kadar eski görünüm hesaba geri yazılmaz. */
  const applying = useRef<string | null>(null);

  useEffect(() => {
    if (!active || !isClient) return;
    const controller = new AbortController();
    let last: string | null = null;
    try {
      last = localStorage.getItem(OWNER_KEY);
    } catch {}
    if (last) setSettings(readCache(last));

    async function load() {
      const response = await fetch('/api/profile/me', { cache: 'no-store', signal: controller.signal });
      if (!response.ok) throw new Error('profile');
      const body = (await response.json()) as { member: boolean; settings?: unknown } & Account;
      if (controller.signal.aborted) return;
      if (!body.member) {
        setSettings(readCache(GUEST));
        setStatus('ready');
        return;
      }
      const { id, name, email, role, avatarVersion, storage } = body;
      const next = storage ? readPersonalization(body.settings) : readCache(id);
      // Bu tarayıcıyı son kullanan başka bir üyeyse onun görünümü yeni üyeye geçmez.
      const target = next.appearance ?? (last && last !== GUEST && last !== id ? DEFAULT_APPEARANCE_SETTINGS : null);
      if (target) {
        const wanted = pickAppearance(target);
        applying.current = JSON.stringify(wanted);
        updateSettings({ ...wanted, highContrast: wanted.contrastLevel === 'high' });
      }
      synced.current = applying.current ?? '';
      setAccount({ id, name, email, role, avatarVersion, storage });
      setSettings(next);
      writeCache(id, next, !storage);
      setStatus('ready');
    }
    load().catch(() => {
      if (!controller.signal.aborted) setStatus('error');
    });
    return () => {
      controller.abort();
      synced.current = null;
      applying.current = null;
      setStatus('loading');
      setAccount(null);
      setSettings(DEFAULT_PERSONALIZATION);
      setSaveState('idle');
    };
  }, [active, isClient, attempt, updateSettings]);

  const accountId = account?.id ?? null;
  const remote = Boolean(account?.storage);

  const flush = useCallback(async () => {
    window.clearTimeout(timer.current);
    const patch = pending.current;
    if (!accountId || !Object.keys(patch).length) return;
    pending.current = {};
    try {
      const response = await fetch('/api/profile/me?owner=' + accountId, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
        keepalive: true,
      });
      if (response.status === 409) {
        setAttempt((value) => value + 1);
        return;
      }
      if (!response.ok) throw new Error('save');
      setSaveState(Object.keys(pending.current).length ? 'saving' : 'saved');
    } catch {
      // Bu arada yapılan yeni seçimler eskilerin üzerine yazılır; sonraki kayıtta ikisi birden gider.
      pending.current = { ...patch, ...pending.current };
      setSaveState('error');
    }
  }, [accountId]);

  // Sayfa kapanırken bekleyen seçim kaybolmasın; hesap değişince eski seçimler atılsın.
  useEffect(() => {
    const leave = () => void flush();
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      void flush();
      pending.current = {};
    };
  }, [flush]);

  const save = useCallback(
    (patch: PersonalizationPatch) => {
      if (status !== 'ready') return;
      setSettings((previous) => {
        const next = { ...previous, ...patch };
        writeCache(accountId ?? GUEST, next, !remote);
        return next;
      });
      if (!remote) {
        setSaveState('saved');
        return;
      }
      pending.current = { ...pending.current, ...patch };
      setSaveState('saving');
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void flush(), 500);
    },
    [status, accountId, remote, flush],
  );

  useEffect(() => {
    if (!accountId || synced.current === null) return;
    const current = JSON.stringify(pickAppearance(appearance));
    if (applying.current !== null) {
      if (applying.current === current) applying.current = null;
      return;
    }
    // Hesapta henüz görünüm yoksa cihazdaki başlangıç kabul edilir.
    if (synced.current === '') {
      synced.current = current;
      return;
    }
    if (synced.current === current) return;
    synced.current = current;
    save({ appearance: pickAppearance(appearance) });
  }, [accountId, appearance, save]);

  const setName = useCallback((name: string) => setAccount((value) => value && { ...value, name }), []);
  const setAvatarVersion = useCallback(
    (avatarVersion: string | null) => setAccount((value) => value && { ...value, avatarVersion }),
    [],
  );
  const retry = useCallback(() => setAttempt((value) => value + 1), []);

  const value = useMemo(
    () => ({ status, account, settings, saveState, save, setName, setAvatarVersion, retry }),
    [status, account, settings, saveState, save, setName, setAvatarVersion, retry],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function usePersonalization(): Value {
  const value = useContext(Context);
  if (!value) throw new Error('usePersonalization must be used inside PersonalizationProvider');
  return value;
}
