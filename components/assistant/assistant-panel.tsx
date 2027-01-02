'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Maximize2, Minimize2, X } from 'lucide-react';
import { HukukAiChat } from '@/components/tools/hukuk-ai-chat';
import { WorkspaceLink } from '@/components/guest/context';
import { SiteHelp } from '@/components/assistant/site-help';
import { OfficeActions } from '@/components/assistant/office-actions';
import type { OfficeActionKind } from '@/lib/assistant/office-actions';
import type { AssistantSettings } from '@/lib/assistant/bubble';
import { useAssistantStore, type AssistantPanelTab } from '@/store/assistant-store';
import { cn } from '@/lib/utils';

interface AssistantPanelProps {
  /** "Web sitem" ekranı açık; o ekranın yardımı ilk bölüm olur. */
  site: boolean;
  open: boolean;
  tab: AssistantPanelTab;
  action: OfficeActionKind;
  wide: boolean;
  settings: AssistantSettings;
  onClose: () => void;
  onTab: (tab: AssistantPanelTab) => void;
  onAction: (action: OfficeActionKind) => void;
  onWide: (wide: boolean) => void;
  onSettings: (settings: AssistantSettings) => void;
}

const TABS: Array<{ id: AssistantPanelTab; label: string }> = [
  { id: 'chat', label: 'Hukuk sohbeti' },
  { id: 'office', label: 'Büro işlemleri' },
];
// Üç bölüm yan yana sığsın diye adlar kısalır.
const SITE_TABS: typeof TABS = [{ id: 'site', label: 'Web sitem' }, { id: 'chat', label: 'Sohbet' }, { id: 'office', label: 'Büro' }];
const iconButton = 'grid h-9 w-9 shrink-0 place-items-center rounded-lg hover:bg-[var(--bg)]';

export function AssistantPanel({
  site, open, tab, action, wide, settings, onClose, onTab, onAction, onWide, onSettings,
}: AssistantPanelProps) {
  const setQuestion = useAssistantStore((store) => store.setQuestion);
  const root = useRef<HTMLDivElement>(null);
  // Sohbet ilk kez görünür olunca kurulur. Gizliyken kurulursa izin penceresi görünmeden açılır ve sayfanın tamamı tıklanmaz olur.
  const [chatSeen, setChatSeen] = useState(false);
  if (open && tab === 'chat' && !chatSeen) setChatSeen(true);

  useEffect(() => {
    if (open && !document.querySelector('dialog[open]')) root.current?.focus({ preventScroll: true });
  }, [open]);

  return (
    <div
      ref={root}
      tabIndex={-1}
      role="dialog"
      aria-modal="false"
      aria-label="Asistan"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector('dialog[open]')) return;
        event.stopPropagation();
        onClose();
      }}
      className={cn(
        'lex-assistant fixed inset-x-3 bottom-[4.5rem] z-50 h-[calc(100dvh-9rem)] flex-col overflow-hidden border border-[var(--border)] text-[var(--text)] !outline-none print:hidden',
        'md:left-auto md:right-4 md:bottom-12 md:h-[min(calc(100dvh-7rem),680px)]',
        wide ? 'md:w-[600px]' : 'md:w-[420px]',
        open ? 'flex' : 'hidden',
      )}
    >
      <div className="flex shrink-0 items-center border-b border-[var(--border)]">
        <div role="group" aria-label="Asistan bölümleri" className="flex min-w-0 flex-1 gap-1">
          {(site ? SITE_TABS : TABS).map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={tab === item.id}
              onClick={() => onTab(item.id)}
              className={cn(
                'min-h-9 whitespace-nowrap rounded-lg px-2.5 text-[13px] font-medium',
                tab === item.id ? 'bg-[var(--ink-accent,#1a4447)] text-white' : 'hover:bg-[var(--bg)]',
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="flex shrink-0 items-center">
          {tab === 'chat' && (
            <WorkspaceLink href="/tools/hukuk-ai" className={iconButton} title="Noblerai’yi tam sayfada aç" aria-label="Noblerai’yi tam sayfada aç" onClick={onClose}>
              <ArrowUpRight size={16} aria-hidden="true" />
            </WorkspaceLink>
          )}
          <button
            type="button"
            className={cn(iconButton, 'hidden md:grid')}
            title={wide ? 'Daralt' : 'Genişlet'}
            aria-label={wide ? 'Pencereyi daralt' : 'Pencereyi genişlet'}
            onClick={() => onWide(!wide)}
          >
            {wide ? <Minimize2 size={16} aria-hidden="true" /> : <Maximize2 size={16} aria-hidden="true" />}
          </button>
          <button type="button" className={iconButton} title="Kapat" aria-label="Asistanı kapat" onClick={onClose}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
      </div>
      {site && <div className={tab === 'site' ? 'flex min-h-0 flex-1 flex-col' : 'hidden'}><SiteHelp active={open && tab === 'site'} onLeave={onClose} onAsk={(question) => { setQuestion(question); onTab('chat'); }} /></div>}
      <div className={tab === 'chat' ? 'flex min-h-0 flex-1 flex-col' : 'hidden'}>{chatSeen && <HukukAiChat compact />}</div>
      {/* Gizliyken de kurulu kalır: sekme değişince yarım kalan kayıt silinmez. */}
      <div className={cn('min-h-0 flex-1 overflow-y-auto overscroll-contain [overflow-wrap:anywhere]', tab !== 'office' && 'hidden')}>
        <OfficeActions
          active={open && tab === 'office'}
          action={action}
          settings={settings}
          onAction={onAction}
          onSettings={onSettings}
          onLeave={onClose}
        />
      </div>
    </div>
  );
}
