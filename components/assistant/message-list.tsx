'use client';

import { useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';
import type {
  AssistantMessageItem,
  AssistantPendingAction,
  AssistantResultCard,
  AssistantSourceAttributionItem,
} from '@/types/assistant';

interface MessageListProps {
  messages: AssistantMessageItem[];
  isTyping: boolean;
  assistantName: string;
  userName: string;
  feedbackMap?: Record<string, 'up' | 'down'>;
  onFeedback?: (messageId: string, useful: boolean) => void;
  onSuggestionRun?: (suggestion: string) => void;
  onPendingConfirm?: () => void;
  onPendingCancel?: () => void;
  pendingAction?: AssistantPendingAction | null;
  pendingActionLoading?: boolean;
}

function extractSuggestions(message: AssistantMessageItem) {
  const metadata = message.metadata;
  if (!metadata || typeof metadata !== 'object') {
    return [] as string[];
  }
  const raw = (metadata as Record<string, unknown>).suggestions;
  if (!Array.isArray(raw)) {
    return [] as string[];
  }
  return raw.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).slice(0, 4);
}

function extractSourceAttribution(message: AssistantMessageItem) {
  const metadata = message.metadata;
  if (!metadata || typeof metadata !== 'object') {
    return [] as AssistantSourceAttributionItem[];
  }
  const raw = (metadata as Record<string, unknown>).sourceAttribution;
  if (!Array.isArray(raw)) {
    return [] as AssistantSourceAttributionItem[];
  }

  return raw
    .filter((item): item is AssistantSourceAttributionItem => {
      if (typeof item !== 'object' || item === null) {
        return false;
      }
      const candidate = item as Record<string, unknown>;
      return (
        (candidate.source === 'tool' ||
          candidate.source === 'model' ||
          candidate.source === 'route_context' ||
          candidate.source === 'memory') &&
        typeof candidate.label === 'string'
      );
    })
    .slice(0, 3);
}

function hasPendingActions(message: AssistantMessageItem) {
  const metadata = message.metadata;
  if (!metadata || typeof metadata !== 'object') {
    return false;
  }
  const raw = (metadata as Record<string, unknown>).pendingActions;
  return Array.isArray(raw) && raw.length > 0;
}

function extractResultCards(message: AssistantMessageItem) {
  const metadata = message.metadata;
  if (!metadata || typeof metadata !== 'object') {
    return [] as AssistantResultCard[];
  }
  const raw = (metadata as Record<string, unknown>).resultCards;
  if (!Array.isArray(raw)) {
    return [] as AssistantResultCard[];
  }

  return raw
    .filter((item): item is AssistantResultCard => {
      if (typeof item !== 'object' || item === null) {
        return false;
      }
      const candidate = item as Record<string, unknown>;
      return candidate.type === 'task_list' && typeof candidate.title === 'string' && Array.isArray(candidate.tasks);
    })
    .slice(0, 3);
}

export function MessageList({
  messages,
  isTyping,
  assistantName,
  userName,
  feedbackMap = {},
  onFeedback,
  onSuggestionRun,
  onPendingConfirm,
  onPendingCancel,
  pendingAction = null,
  pendingActionLoading = false,
}: MessageListProps) {
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [isTyping, messages]);

  return (
    <div className="flex h-full flex-col gap-3 overflow-y-auto bg-[linear-gradient(180deg,color-mix(in_srgb,var(--main-surface-1,var(--surface)),white_12%)_0%,color-mix(in_srgb,var(--main-surface-1,var(--surface)),var(--primary)_6%)_100%)] px-3 py-3">
      {messages.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[color-mix(in_srgb,var(--main-border,var(--border)),var(--primary)_22%)] bg-[color-mix(in_srgb,var(--main-surface-1,var(--surface)),white_18%)] p-4 text-sm text-[var(--main-muted,var(--secondary))]">
          Merhaba. Buradan görev oluşturabilir, dosya aratabilir ve ofis aksiyonlarını güvenli onayla çalıştırabilirsin.
        </div>
      ) : null}

      {messages.map((message) => {
        const isUser = message.role === 'user';
        const suggestions = extractSuggestions(message);
        const sourceAttribution = extractSourceAttribution(message);
        const resultCards = extractResultCards(message);
        const showPendingButtons = !isUser && hasPendingActions(message) && Boolean(pendingAction);
        return (
          <div
            key={message.id}
            className={cn('flex', isUser ? 'justify-end' : 'justify-start')}
            aria-label={isUser ? userName : assistantName}
          >
            <div className="min-w-0 max-w-[86%]">
              <div
                className={cn(
                  'rounded-2xl px-3 py-2 text-sm leading-relaxed whitespace-pre-wrap break-words [overflow-wrap:anywhere]',
                  isUser
                    ? 'border border-[color-mix(in_srgb,var(--primary),white_40%)] bg-[linear-gradient(160deg,color-mix(in_srgb,var(--primary),white_84%)_0%,color-mix(in_srgb,var(--primary),white_74%)_100%)] text-[var(--main-text,var(--text))]'
                    : 'border border-[color-mix(in_srgb,var(--main-border,var(--border)),var(--primary)_18%)] bg-[color-mix(in_srgb,var(--main-surface-2,var(--surface)),white_10%)] text-[var(--main-text,var(--text))]',
                )}
              >
                {message.content}
              </div>
              {!isUser && onFeedback ? (
                <div className="mt-1 flex items-center gap-2 text-[10px]">
                  <button
                    type="button"
                    onClick={() => onFeedback(message.id, true)}
                    className={cn(
                      'rounded-full border px-2 py-0.5',
                      feedbackMap[message.id] === 'up'
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                        : 'border-[var(--main-border,var(--border))] text-[var(--main-muted,var(--secondary))]',
                    )}
                  >
                    Yararlı
                  </button>
                  <button
                    type="button"
                    onClick={() => onFeedback(message.id, false)}
                    className={cn(
                      'rounded-full border px-2 py-0.5',
                      feedbackMap[message.id] === 'down'
                        ? 'border-rose-300 bg-rose-50 text-rose-700'
                        : 'border-[var(--main-border,var(--border))] text-[var(--main-muted,var(--secondary))]',
                    )}
                  >
                    Yetersiz
                  </button>
                </div>
              ) : null}
              {!isUser && onSuggestionRun && suggestions.length > 0 ? (
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {suggestions.map((suggestion) => (
                    <button
                      key={`${message.id}-${suggestion}`}
                      type="button"
                      onClick={() => onSuggestionRun(suggestion)}
                      className="rounded-full border border-[color-mix(in_srgb,var(--primary),white_40%)] bg-[color-mix(in_srgb,var(--primary),white_88%)] px-2 py-0.5 text-[10px] font-medium text-[var(--primary)]"
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              ) : null}
              {showPendingButtons && onPendingConfirm && onPendingCancel ? (
                <div className="mt-1.5 flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={pendingActionLoading}
                    onClick={onPendingConfirm}
                    className="rounded-full border border-[color-mix(in_srgb,var(--primary),white_35%)] bg-[color-mix(in_srgb,var(--primary),white_84%)] px-2.5 py-0.5 text-[10px] font-semibold text-[var(--primary)] disabled:opacity-60"
                  >
                    {pendingActionLoading ? 'İşleniyor...' : 'Onayla'}
                  </button>
                  <button
                    type="button"
                    disabled={pendingActionLoading}
                    onClick={onPendingCancel}
                    className="rounded-full border border-[var(--main-border,var(--border))] px-2.5 py-0.5 text-[10px] text-[var(--main-muted,var(--secondary))] disabled:opacity-60"
                  >
                    İptal et
                  </button>
                </div>
              ) : null}
              {!isUser && sourceAttribution.length > 0 ? (
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px] text-[var(--main-muted,var(--secondary))]">
                  <span>Kaynak:</span>
                  {sourceAttribution.map((item, index) => (
                    <span
                      key={`${message.id}-source-${item.source}-${index}`}
                      className="rounded-full border border-[var(--main-border,var(--border))] px-2 py-0.5"
                      title={item.detail ?? item.label}
                    >
                      {item.label}
                    </span>
                  ))}
                </div>
              ) : null}
              {!isUser && resultCards.length > 0 ? (
                <div className="mt-2 space-y-1.5">
                  {resultCards.map((card, cardIndex) => (
                    <div
                      key={`${message.id}-card-${cardIndex}`}
                      className="rounded-xl border border-[var(--main-border,var(--border))] bg-[color-mix(in_srgb,var(--main-surface-1,var(--surface)),white_10%)] p-2"
                    >
                      <p className="mb-1 text-[11px] font-semibold text-[var(--main-text,var(--text))]">{card.title}</p>
                      {card.tasks.length === 0 ? (
                        <p className="text-[10px] text-[var(--main-muted,var(--secondary))]">{card.emptyLabel ?? 'Kayıt yok.'}</p>
                      ) : (
                        <div className="space-y-1">
                          {card.tasks.slice(0, 4).map((task) => (
                            <div
                              key={`${message.id}-${task.id}`}
                              className="rounded-lg border border-[color-mix(in_srgb,var(--main-border,var(--border)),var(--primary)_16%)] px-2 py-1"
                            >
                              <p className="text-[10px] font-medium text-[var(--main-text,var(--text))]">{task.title}</p>
                              <p className="text-[10px] text-[var(--main-muted,var(--secondary))]">
                                {[task.status, task.priority, task.dueAt ? new Date(task.dueAt).toLocaleString('tr-TR') : null]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          </div>
        );
      })}

      {isTyping ? (
        <div className="flex justify-start">
          <div className="inline-flex items-center gap-2 rounded-full border border-[color-mix(in_srgb,var(--main-border,var(--border)),var(--primary)_18%)] bg-[color-mix(in_srgb,var(--main-surface-2,var(--surface)),white_14%)] px-3 py-1 text-xs text-[var(--main-muted,var(--secondary))]">
            <span className="inline-flex h-1.5 w-1.5 animate-pulse rounded-full bg-current" />
            <span>Asistan yazıyor</span>
          </div>
        </div>
      ) : null}
      <div ref={endRef} />
    </div>
  );
}
