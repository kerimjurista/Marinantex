'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { useHydrated } from '@/hooks/use-hydrated';
import { useThemeSettings, type UiAppearanceSettings } from '@/components/theme/theme-settings-provider';
import { DEFAULT_APPEARANCE_SETTINGS } from '@/lib/theme/theme-presets';
import type { ImageKind } from '@/lib/personalization/avatar-image';
import { createSaveQueue } from '@/lib/personalization/save-queue';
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
  coverVersion: string | null;
  /** Hesabın açıldığı an. */
  since: string | null;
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
  setImageVersion: (kind: ImageKind, version: string | null) => void;
  retry: () => void;
};

const Context = createContext<Value | null>(null);
/** Sunucunun çizdiği hâl: hesap ve kayıtlı tercihler henüz bilinmez. */
const SERVER_STATE = { status: 'loading', account: null, settings: DEFAULT_PERSONALIZATION, saveState: 'idle' } as const;
const OWNER_KEY = 'lexlieu.personal.owner';
const GUEST = 'guest';
const cacheKey = (owner: string) => 'lexlieu.personal.v1.' + owner;
const WORKSPACE = /^\/(social|post|profile|dashboard|tools|office|cases|portal)(\/|$)/;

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

  const queue = useRef<ReturnType<typeof createSaveQueue> | null>(null);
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
      const { id, name, email, role, avatarVersion, coverVersion, since, storage } = body;
      const next = storage ? readPersonalization(body.settings) : readCache(id);
      // Bu tarayıcıyı son kullanan başka bir üyeyse onun görünümü yeni üyeye geçmez.
      const target = next.appearance ?? (last && last !== GUEST && last !== id ? DEFAULT_APPEARANCE_SETTINGS : null);
      if (target) {
        const wanted = pickAppearance(target);
        applying.current = JSON.stringify(wanted);
        updateSettings({ ...wanted, highContrast: wanted.contrastLevel === 'high' });
      }
      synced.current = applying.current ?? '';
      setAccount({ id, name, email, role, avatarVersion, coverVersion, since, storage });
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

  // Her hesabın kendi kayıt sırası vardır; hesap değişince eski seçimler yeni hesaba geçmez.
  useEffect(() => {
    if (!accountId || !remote) return;
    const current = createSaveQueue(async (patch) => {
      const response = await fetch('/api/profile/me?owner=' + accountId, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
        keepalive: true,
      });
      if (response.status === 409) {
        if (queue.current === current) setAttempt((value) => value + 1);
        return false;
      }
      if (!response.ok) throw new Error('save');
      return true;
    }, setSaveState);
    queue.current = current;
    const leave = () => void current.flush(true);
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      queue.current = null;
      current.close();
    };
  }, [accountId, remote]);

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
      queue.current?.add(patch);
    },
    [status, accountId, remote],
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
  const setImageVersion = useCallback(
    (kind: ImageKind, version: string | null) =>
      setAccount((value) => value && { ...value, [kind === 'photo' ? 'avatarVersion' : 'coverVersion']: version }),
    [],
  );
  const retry = useCallback(() => setAttempt((value) => value + 1), []);

  const value = useMemo(
    () => ({ status, account, settings, saveState, save, setName, setImageVersion, retry }),
    [status, account, settings, saveState, save, setName, setImageVersion, retry],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function usePersonalization(): Value {
  const value = useContext(Context);
  if (!value) throw new Error('usePersonalization must be used inside PersonalizationProvider');
  const hydrated = useHydrated();
  return useMemo(() => (hydrated ? value : { ...value, ...SERVER_STATE }), [hydrated, value]);
}
