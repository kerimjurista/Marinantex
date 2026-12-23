'use client';

import { HukukAiChat } from '@/components/tools/hukuk-ai-chat';
import { useState } from 'react';
import { Plus, X, PenTool, ArrowUpRight, Activity, Brain, MessageCircle, Settings2 } from 'lucide-react';
import { Logo } from '@/components/brand/Logo';
import { ActivityTimeline } from '@/components/assistant/activity-timeline';
import { AssistantInlineTaskForm } from '@/components/assistant/assistant-inline-task-form';
import { ConfirmationDialog } from '@/components/assistant/confirmation-dialog';
import { MemoryPanel } from '@/components/assistant/memory-panel';
import { MessageInput } from '@/components/assistant/message-input';
import { MessageList } from '@/components/assistant/message-list';
import { QuickActions } from '@/components/assistant/quick-actions';
import { SettingsPanel } from '@/components/assistant/settings-panel';
import { LiveOperationTimeline } from '@/components/assistant/live-operation-timeline';
import { cn } from '@/lib/utils';
import type {
  AssistantAuditLogItem,
  AssistantLiveTimelineItem,
  AssistantConversationSummary,
  AssistantMemoryItem,
  AssistantMessageItem,
  AssistantPendingAction,
  AssistantPreferencePayload,
  AssistantQuickActionItem,
  AssistantCommandHistoryItem,
  AssistantAnalyticsPayload,
  AssistantTaskFormPayload,
} from '@/types/assistant';
import type { AssistantPanelTab } from '@/store/assistant-store';
import type { AssistantPanelMode } from '@/store/assistant-store';

interface AssistantPanelProps {
  open: boolean;
  assistantName: string;
  statusLabel: string;
  interactionMode: 'chat' | 'action';
  isTyping: boolean;
  userName: string;
  conversations: AssistantConversationSummary[];
  activeConversationId: string | null;
  messages: AssistantMessageItem[];
  quickActions: AssistantQuickActionItem[];
  pinnedActionKeys: string[];
  recentCommands: AssistantCommandHistoryItem[];
  liveTimeline: AssistantLiveTimelineItem[];
  memoryItems: AssistantMemoryItem[];
  auditLogs: AssistantAuditLogItem[];
  analytics: AssistantAnalyticsPayload | null;
  analyticsLoading: boolean;
  preference: AssistantPreferencePayload | null;
  pendingAction: AssistantPendingAction | null;
  pendingCriticalPrompt?: string | null;
  confirmingAction: boolean;
  savingPreferences: boolean;
  loadingMemory: boolean;
  tab: AssistantPanelTab;
  panelMode: AssistantPanelMode;
  autonomyMode: 'assist' | 'autopilot';
  onClose: () => void;
  onToggleAutonomyMode: () => void;
  onSetPanelMode: (mode: AssistantPanelMode) => void;
  onSetTab: (tab: AssistantPanelTab) => void;
  onNewConversation: () => void;
  onConversationSelect: (id: string) => void;
  onQuickAction: (item: AssistantQuickActionItem) => void;
  onQuickActionPinToggle: (key: string) => void;
  onCommandHistoryRun: (item: AssistantCommandHistoryItem) => void;
  feedbackMap: Record<string, 'up' | 'down'>;
  onMessageFeedback: (messageId: string, useful: boolean) => void;
  onSuggestionRun: (suggestion: string) => void;
  onTaskFormSubmit: (payload: AssistantTaskFormPayload) => void;
  onSendMessage: (message: string) => void;
  onVoiceClick: () => void;
  onPreferenceSave: (next: AssistantPreferencePayload) => void;
  onMemoryCreate: (payload: { content: string; kind: 'NOTE' | 'PREFERENCE' | 'FACT'; tags: string[] }) => void;
  onMemoryDelete: (id: string) => void;
  onPendingCancel: () => void;
  onPendingConfirm: () => void;
  onGoTasks: () => void;
  onGoHukukAi: () => void;
}

const tabs: Array<{ id: AssistantPanelTab; label: string; icon: typeof MessageCircle }> = [
  { id: 'chat', label: 'Sohbet', icon: MessageCircle },
  { id: 'memory', label: 'Hafıza', icon: Brain },
  { id: 'activity', label: 'İşlemler', icon: Activity },
  { id: 'settings', label: 'Ayarlar', icon: Settings2 },
];

export function AssistantPanel({
  open,
  assistantName,
  statusLabel,
  interactionMode,
  isTyping,
  userName,
  conversations,
  activeConversationId,
  messages,
  quickActions,
  pinnedActionKeys,
  recentCommands,
  liveTimeline,
  memoryItems,
  auditLogs,
  analytics,
  analyticsLoading,
  preference,
  pendingAction,
  pendingCriticalPrompt = null,
  confirmingAction,
  savingPreferences,
  loadingMemory,
  tab,
  panelMode,
  autonomyMode,
  onClose,
  onToggleAutonomyMode,
  onSetPanelMode,
  onSetTab,
  onNewConversation,
  onConversationSelect,
  onQuickAction,
  onQuickActionPinToggle,
  onCommandHistoryRun,
  feedbackMap,
  onMessageFeedback,
  onSuggestionRun,
  onTaskFormSubmit,
  onSendMessage,
  onVoiceClick,
  onPreferenceSave,
  onMemoryCreate,
  onMemoryDelete,
  onPendingCancel,
  onPendingConfirm,
  onGoTasks,
  onGoHukukAi,
}: AssistantPanelProps) {
  const [showTaskForm, setShowTaskForm] = useState(false);

  const [office, setOffice] = useState(false);
  const showOffice = office || !!pendingAction || isTyping || tab !== 'chat';
  // Sohbet ilk kez görünür olunca kurulur. Gizliyken kurulursa izin penceresi görünmeden açılır ve sayfanın tamamı tıklanmaz olur.
  const [chatSeen, setChatSeen] = useState(false);
  if (open && !showOffice && !chatSeen) setChatSeen(true);

  return (
    <div
      className={cn(
        'lex-assistant fixed z-50 flex flex-col overflow-hidden rounded-3xl border border-[var(--main-border,var(--border))] bg-[linear-gradient(168deg,color-mix(in_srgb,var(--main-surface-1,var(--surface)),white_14%)_0%,color-mix(in_srgb,var(--main-surface-1,var(--surface)),var(--primary)_8%)_100%)] shadow-[0_34px_90px_-42px_rgba(15,23,42,0.56)] transition-all duration-200',
        panelMode === 'compact' && 'bottom-24 right-3 h-[min(64vh,540px)] w-[min(92vw,340px)] md:right-4 md:w-[340px]',
        panelMode === 'split' &&
          'bottom-[4.5rem] right-3 h-[min(72vh,640px)] w-[min(94vw,400px)] md:right-4 md:w-[400px]',
        panelMode === 'expanded' && 'bottom-8 right-3 h-[min(82vh,760px)] w-[min(96vw,460px)] md:right-4 md:w-[460px]',
        open ? 'pointer-events-auto opacity-100 translate-y-0' : 'pointer-events-none opacity-0 translate-y-3',
      )}
      style={{ display: open ? undefined : 'none', maxHeight: 'calc(100dvh - 7rem)' }}
      role="dialog"
      aria-modal="false"
      aria-label="Yapay zeka asistanı"
    >
      <div className="flex shrink-0 items-center gap-2 border-b border-[var(--border)] bg-[var(--surface)] text-xs">
        <button
          type="button"
          disabled={!!pendingAction || isTyping}
          className="rounded-lg border px-2 py-2"
          onClick={() => {
            setOffice(!showOffice);
            if (showOffice) onSetTab('chat');
          }}
        >
          {showOffice ? 'Hukuk sohbetine dön' : 'Büro işlemleri'}
        </button>
        <button type="button" onClick={onGoHukukAi} className="ml-auto flex items-center gap-1">
          <PenTool size={14} aria-hidden="true" /> Noblerai <ArrowUpRight size={14} />
        </button>
        <button type="button" aria-label="Asistanı kapat" className="p-2" onClick={onClose}>
          <X size={16} />
        </button>
      </div>
      <div className={showOffice ? 'hidden' : 'flex min-h-0 flex-1 flex-col'}>
        {chatSeen && <HukukAiChat compact />}
      </div>
      {showOffice && open && (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain [overflow-wrap:anywhere] [&>*]:shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[color-mix(in_srgb,var(--main-border,var(--border)),var(--primary)_18%)] bg-[linear-gradient(180deg,color-mix(in_srgb,var(--primary),white_90%)_0%,color-mix(in_srgb,var(--main-surface-1,var(--surface)),white_20%)_100%)] px-3 py-2">
            <div className="flex min-w-[120px] flex-1 items-center gap-2">
              <Logo alt="" iconOnly width={36} height={36} className="h-8 w-8" />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-[var(--main-text,var(--text))]">{assistantName}</p>
                <p className="truncate text-[11px] text-[var(--main-muted,var(--secondary))]">
                  <span className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-[var(--primary)] align-middle" />
                  {statusLabel}
                </p>
                <p className="truncate text-[10px] font-medium text-[var(--primary)]">
                  {interactionMode === 'action' ? 'Aksiyon Modu' : 'Sohbet Modu'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onToggleAutonomyMode}
                className={cn(
                  'inline-flex h-8 items-center rounded-lg border px-2 text-[11px] font-semibold transition-colors',
                  autonomyMode === 'autopilot'
                    ? 'border-[color-mix(in_srgb,var(--primary),white_35%)] bg-[color-mix(in_srgb,var(--primary),white_84%)] text-[var(--primary)]'
                    : 'border-[var(--main-border,var(--border))] bg-[color-mix(in_srgb,var(--main-surface-1,var(--surface)),white_10%)] text-[var(--main-muted,var(--secondary))]',
                )}
                title={autonomyMode === 'autopilot' ? 'Bana bırak modu açık' : 'Asist modu açık'}
              >
                {autonomyMode === 'autopilot' ? 'Bana Bırak' : 'Asist'}
              </button>
              <div className="inline-flex h-8 items-center rounded-lg border border-[var(--main-border,var(--border))] bg-[color-mix(in_srgb,var(--main-surface-1,var(--surface)),white_10%)] p-0.5">
                {(['compact', 'split', 'expanded'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onSetPanelMode(mode)}
                    className={cn(
                      'inline-flex h-6 items-center justify-center rounded-md px-1.5 text-[10px] font-medium transition-colors',
                      panelMode === mode
                        ? 'bg-[color-mix(in_srgb,var(--primary),white_84%)] text-[var(--primary)]'
                        : 'text-[var(--main-muted,var(--secondary))] hover:text-[var(--main-text,var(--text))]',
                    )}
                    aria-label={`Panel modu: ${mode}`}
                    title={mode === 'compact' ? 'Küçük' : mode === 'split' ? 'Yarım' : 'Geniş'}
                  >
                    {mode === 'compact' ? 'K' : mode === 'split' ? 'Y' : 'G'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="border-b border-[color-mix(in_srgb,var(--main-border,var(--border)),var(--primary)_14%)] px-3 py-2">
            <div className="flex items-center gap-2">
              <select
                aria-label="Büro sohbeti"
                value={activeConversationId ?? ''}
                onChange={(event) => onConversationSelect(event.target.value)}
                className="h-8 min-w-0 flex-1 rounded-lg border border-[color-mix(in_srgb,var(--main-border,var(--border)),var(--primary)_20%)] bg-[color-mix(in_srgb,var(--main-surface-2,var(--surface)),white_10%)] px-2 text-xs"
              >
                {conversations.map((conversation) => (
                  <option key={conversation.id} value={conversation.id}>
                    {conversation.title}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={onNewConversation}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-[color-mix(in_srgb,var(--primary),white_45%)] bg-[color-mix(in_srgb,var(--primary),white_88%)] px-2 text-xs text-[var(--primary)] transition-colors hover:bg-[color-mix(in_srgb,var(--primary),white_82%)]"
              >
                <Plus className="h-3.5 w-3.5" />
                Yeni
              </button>
            </div>

            <div className="mt-2 grid grid-cols-4 gap-1">
              {tabs.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSetTab(item.id)}
                    className={cn(
                      'flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl border px-1 py-2 text-[11px] transition-colors',
                      tab === item.id
                        ? 'border-[color-mix(in_srgb,var(--primary),white_35%)] bg-[color-mix(in_srgb,var(--primary),white_84%)] text-[var(--primary)] shadow-[0_8px_20px_-18px_rgba(37,99,235,0.8)]'
                        : 'border-[var(--main-border,var(--border))] bg-[color-mix(in_srgb,var(--main-surface-1,var(--surface)),white_10%)] text-[var(--main-muted,var(--secondary))] hover:text-[var(--main-text,var(--text))]',
                    )}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          {tab === 'chat' ? (
            <div className="flex flex-auto flex-col [&>*]:shrink-0">
              <details className="mx-3 my-2 rounded-xl border border-[var(--border)]">
                <summary className="cursor-pointer px-3 py-2 text-xs font-medium">Hızlı işlemler ve komutlar</summary>
                <QuickActions
                  items={quickActions}
                  onSelect={onQuickAction}
                  disabled={isTyping}
                  compact={panelMode === 'compact'}
                  pinnedKeys={pinnedActionKeys}
                  onTogglePin={onQuickActionPinToggle}
                />
                {panelMode !== 'compact' && pinnedActionKeys.length > 0 ? (
                  <div className="px-3 pb-1">
                    <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--main-muted,var(--secondary))]">
                      Sabit komutlar
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {quickActions
                        .filter((item) => pinnedActionKeys.includes(item.key))
                        .slice(0, 4)
                        .map((item) => (
                          <button
                            key={`pinned-${item.key}`}
                            type="button"
                            onClick={() => onQuickAction(item)}
                            className="inline-flex items-center rounded-full border border-[color-mix(in_srgb,var(--primary),white_46%)] bg-[color-mix(in_srgb,var(--primary),white_90%)] px-2.5 py-1 text-[11px] font-medium text-[var(--primary)]"
                          >
                            {item.label}
                          </button>
                        ))}
                    </div>
                  </div>
                ) : null}
                {panelMode !== 'compact' && recentCommands.length > 0 ? (
                  <div className="px-3 pb-1">
                    <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--main-muted,var(--secondary))]">
                      Komut geçmişi
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {recentCommands.slice(0, 3).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => onCommandHistoryRun(item)}
                          className="inline-flex items-center rounded-full border border-[var(--main-border,var(--border))] bg-[color-mix(in_srgb,var(--main-surface-1,var(--surface)),white_10%)] px-2.5 py-1 text-[11px] text-[var(--main-muted,var(--secondary))] hover:text-[var(--main-text,var(--text))]"
                          title={item.message}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}
              </details>
              {panelMode !== 'compact' && showTaskForm ? (
                <AssistantInlineTaskForm disabled={isTyping} onSubmit={onTaskFormSubmit} />
              ) : null}
              {panelMode !== 'compact' ? <LiveOperationTimeline items={liveTimeline} /> : null}

              <div className="relative min-h-[170px] flex-auto border-y border-[var(--border)]">
                <div className="absolute inset-0">
                  <MessageList
                    messages={messages}
                    isTyping={isTyping}
                    assistantName={assistantName}
                    userName={userName}
                    feedbackMap={feedbackMap}
                    onFeedback={onMessageFeedback}
                    onSuggestionRun={onSuggestionRun}
                    onPendingConfirm={onPendingConfirm}
                    onPendingCancel={onPendingCancel}
                    pendingAction={pendingAction}
                    pendingActionLoading={confirmingAction}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 px-3 pt-2 text-[11px] text-[var(--main-muted,var(--secondary))]">
                <span className={cn(panelMode === 'compact' && 'hidden md:inline')}>
                  Kontrol sende, kritik işlemler onaysız çalışmaz.
                </span>
                <div className="flex items-center gap-2">
                  {panelMode !== 'compact' ? (
                    <button
                      type="button"
                      onClick={() => setShowTaskForm((current) => !current)}
                      className="font-medium text-[var(--primary)] underline-offset-2 hover:underline"
                    >
                      {showTaskForm ? 'Formu gizle' : 'Görev formu'}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={onGoTasks}
                    className="font-medium text-[var(--primary)] underline-offset-2 hover:underline"
                  >
                    Görev ekle
                  </button>
                </div>
              </div>

              <MessageInput onSubmit={onSendMessage} onVoiceClick={onVoiceClick} disabled={isTyping} />
            </div>
          ) : null}

          {tab === 'memory' ? (
            <div className="flex-auto">
              <MemoryPanel
                items={memoryItems}
                onCreate={onMemoryCreate}
                onDelete={onMemoryDelete}
                loading={loadingMemory}
              />
            </div>
          ) : null}

          {tab === 'activity' ? (
            <div className="flex-auto">
              <ActivityTimeline items={auditLogs} analytics={analytics} analyticsLoading={analyticsLoading} />
            </div>
          ) : null}

          {tab === 'settings' ? (
            <div className="flex-auto">
              <SettingsPanel preference={preference} onSave={onPreferenceSave} saving={savingPreferences} />
            </div>
          ) : null}
        </div>
      )}
      <ConfirmationDialog
        open={Boolean(pendingAction)}
        action={pendingAction}
        criticalPrompt={pendingCriticalPrompt}
        loading={confirmingAction}
        onCancel={onPendingCancel}
        onConfirm={onPendingConfirm}
      />
    </div>
  );
}
