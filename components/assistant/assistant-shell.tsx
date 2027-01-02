'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Route } from 'next';
import dynamic from 'next/dynamic';
import { usePathname, useRouter } from 'next/navigation';
import { AssistantBubble } from '@/components/assistant/assistant-bubble';
import { AssistantCommandWheel } from '@/components/assistant/assistant-command-wheel';
import { useGuest } from '@/components/guest/context';
import { useAssistantShortcut } from '@/hooks/use-assistant-shortcut';
import {
  BUBBLE_SIZES, clampBubble, keepCorner, loadPosition, loadSettings, loadWide, savePosition, saveSettings, saveWide, snapBubble,
  type AssistantSettings,
} from '@/lib/assistant/bubble';
import { leavePage } from '@/lib/navigation-guard';
import { useAssistantStore } from '@/store/assistant-store';
import type { AssistantProactiveSignal } from '@/types/assistant';

// Panel ilk açılışta iner; her sayfa sohbeti ve büro işlemlerini beklemez.
const AssistantPanel = dynamic(() => import('@/components/assistant/assistant-panel').then((part) => part.AssistantPanel), { ssr: false });

const screenSize = () => ({ width: window.innerWidth, height: window.innerHeight });

export function AssistantShell() {
  const router = useRouter();
  const site = /^\/dashboard\/site(\/|$)/.test(usePathname() ?? '');
  // Uyarılar büro görevlerinden üretilir; misafirin ve bürosuz üyenin sunucuda görevi yoktur.
  const alerts = !useGuest();
  const {
    isOpen, tab, action, wide, settings, position,
    setOpen, toggleOpen, setTab, setAction, setWide, setSettings, setPosition, setLastSignalId,
  } = useAssistantStore();
  // Ekrandan çıkınca yardım bölümü de kapanır, asistan her zamanki sohbetle açılır.
  useEffect(() => {
    if (site) setTab('site');
    else if (useAssistantStore.getState().tab === 'site') setTab('chat');
  }, [site, setTab]);
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const [signal, setSignal] = useState<AssistantProactiveSignal | null>(null);
  const bubble = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const [panelSeen, setPanelSeen] = useState(false);
  if (isOpen && !panelSeen) setPanelSeen(true);
  const size = BUBBLE_SIZES[settings.size];

  useEffect(() => {
    const saved = loadSettings();
    setSettings(saved);
    setWide(loadWide());
    setPosition(loadPosition(BUBBLE_SIZES[saved.size], screenSize()));
  }, [setPosition, setSettings, setWide]);

  // Pencere küçülünce veya boyut değişince ahtapot köşesinde ve ekranda kalır.
  useEffect(() => {
    let last = screenSize();
    const settle = () => {
      const current = useAssistantStore.getState().position;
      const next = screenSize();
      if (current) setPosition(keepCorner(current, last, size, next));
      last = next;
    };
    settle();
    window.addEventListener('resize', settle);
    return () => window.removeEventListener('resize', settle);
  }, [setPosition, size]);

  useEffect(() => {
    if (wasOpen.current && !isOpen) {
      const active = document.activeElement;
      // Gizlenen panelin içindeki alan bir süre daha odakta görünür.
      if (!active || active === document.body || active.closest('.lex-assistant')) bubble.current?.focus({ preventScroll: true });
    }
    wasOpen.current = isOpen;
  }, [isOpen]);

  useEffect(() => {
    if (!alerts || !settings.alerts) {
      setSignal(null);
      return;
    }
    let stopped = false;
    const poll = async () => {
      if (document.hidden) return;
      try {
        const response = await fetch('/api/assistant/proactive', { cache: 'no-store' });
        if (!response.ok) return;
        const next = ((await response.json()) as { signal?: AssistantProactiveSignal | null }).signal;
        if (stopped || !next || next.id === useAssistantStore.getState().lastSignalId) return;
        setLastSignalId(next.id);
        setSignal(next);
      } catch {
        // Uyarı alınamazsa sayfa etkilenmez.
      }
    };
    const first = window.setTimeout(poll, 35_000);
    const interval = window.setInterval(poll, 300_000);
    return () => {
      stopped = true;
      window.clearTimeout(first);
      window.clearInterval(interval);
    };
  }, [alerts, setLastSignalId, settings.alerts]);

  useAssistantShortcut('Mod+J', toggleOpen);

  const closeMenu = useCallback(() => {
    setAnchor(null);
    bubble.current?.focus({ preventScroll: true });
  }, []);

  if (!position) return null;

  return (
    <>
      <AssistantBubble
        x={position.x}
        y={position.y}
        size={size}
        motion={settings.motion}
        isOpen={isOpen}
        buttonRef={bubble}
        onMove={(x, y) => setPosition(clampBubble({ x, y }, size, screenSize()))}
        onDrop={() => {
          const next = snapBubble(useAssistantStore.getState().position ?? position, size, screenSize());
          setPosition(next);
          savePosition(next, screenSize());
        }}
        onToggle={toggleOpen}
        onHold={setAnchor}
      />

      {anchor && (
        <AssistantCommandWheel
          anchor={anchor}
          onClose={closeMenu}
          onSelect={(key) => {
            setAnchor(null);
            if (key === 'chat') setTab('chat');
            else {
              setAction(key);
              setTab('office');
            }
            setOpen(true);
          }}
        />
      )}

      {panelSeen && <AssistantPanel
        site={site}
        open={isOpen}
        tab={tab}
        action={action}
        wide={wide}
        settings={settings}
        onClose={() => setOpen(false)}
        onTab={setTab}
        onAction={setAction}
        onWide={(next) => {
          setWide(next);
          saveWide(next);
        }}
        onSettings={(next: AssistantSettings) => {
          setSettings(next);
          saveSettings(next);
        }}
      />}

      {signal && !isOpen && (
        <div role="status" className="fixed bottom-36 right-4 z-40 max-w-[min(340px,calc(100vw-32px))] rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-sm text-[var(--text)] shadow-lg print:hidden">
          <p>{signal.message}</p>
          <div className="mt-2 flex justify-end gap-2">
            {signal.route && (
              <button
                type="button"
                className="min-h-9 rounded-lg bg-[var(--ink-accent,#1a4447)] px-3 font-medium text-white"
                onClick={() => {
                  setSignal(null);
                  const { route } = signal;
                  leavePage(() => router.push(route as Route));
                }}
              >
                Aç
              </button>
            )}
            <button type="button" className="min-h-9 rounded-lg border border-[var(--border)] px-3" onClick={() => setSignal(null)}>
              Kapat
            </button>
          </div>
        </div>
      )}
    </>
  );
}
