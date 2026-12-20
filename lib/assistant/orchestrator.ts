import { buildAssistantSystemPrompt } from '@/lib/assistant/system-prompt';
import { createMemoryItem, getAssistantPreference } from '@/lib/assistant/repository';
import { generateAssistantPlan } from '@/lib/gemini/assistant-chat';
import { assistantStructuredOutputSchema } from '@/lib/validators/assistant';
import { mapQuickActionToTool } from '@/lib/tools/registry';
import { resolveDeterministicAssistantCommand } from '@/lib/assistant/command-router';
import type { SessionUser } from '@/lib/auth/session';
import type { AssistantActionPlan, AssistantPreferencePayload } from '@/types/assistant';

interface BuildPlanInput {
  user: SessionUser;
  message: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  quickActionKey?: string;
  preferences?: AssistantPreferencePayload;
  routeContext?: {
    pathname?: string;
    section?: string;
    focus?: string;
    entityType?: string;
    entityId?: string;
    focusType?: 'case' | 'task' | 'client' | 'general';
    focusId?: string;
    relatedEntityIds?: string[];
    queryHints?: string[];
    preferredTone?: 'professional' | 'warm' | 'short' | 'detailed';
    preferredLength?: 'short' | 'detailed';
    autonomyMode?: 'assist' | 'autopilot';
    topCommands?: string[];
    pageTitle?: string;
    focusHint?: string;
  };
}

const MODEL_PLAN_TIMEOUT_MS = 1800;

function normalizeForMatch(value: string) {
  return value
    .toLocaleLowerCase('tr-TR')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ı/g, 'i')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function inferIntentFromText(message: string) {
  const normalized = message.toLocaleLowerCase('tr-TR');
  if (normalized.includes('bugünü özet')) return 'office.summary';
  if (normalized.includes('mail')) return 'mail.summary';
  if (normalized.includes('toplant')) return 'calendar.show';
  if (normalized.includes('görev oluştur') || normalized.includes('yeni görev')) return 'tasks.create';
  if (normalized.includes('geciken') || normalized.includes('geçiken')) return 'tasks.overdue';
  if (normalized.includes('dosya bul') || normalized.includes('ara')) return 'files.search';
  return 'chat';
}

function buildFallbackPlan(input: BuildPlanInput): AssistantActionPlan {
  const mapped = input.quickActionKey ? mapQuickActionToTool(input.quickActionKey) : null;
  const intent = mapped?.toolName ?? inferIntentFromText(input.message);

  const action =
    intent !== 'chat'
      ? [{ toolName: intent, params: mapped?.params ?? (intent === 'files.search' ? { query: input.message } : {}) }]
      : [];

  const needsConfirmation = action.some((item) => item.toolName === 'calendar.extract_tasks');

  return {
    intent,
    reply:
      intent === 'chat'
        ? 'Hazırım. İstersen bu mesajı bir göreve dönüştürebilir veya hızlı aksiyonlardan birini başlatabilirim.'
        : 'İsteğini aldım. Uygun aracı hazırlayıp sonucu hemen getiriyorum.',
    actions: action,
    needsConfirmation,
    suggestions: ['Bugünü özetle', 'Yeni görev oluştur', 'Dosya bul'],
    memoryWrites: [],
  };
}

function resolveContextualPlan(input: BuildPlanInput): AssistantActionPlan | null {
  const section = input.routeContext?.section;
  const pathname = input.routeContext?.pathname;
  if (!section || !pathname) {
    return null;
  }

  const normalized = normalizeForMatch(input.message);
  const wantsPageSummary =
    normalized.includes('bu sayfayi ozetle') ||
    normalized.includes('burayi ozetle') ||
    normalized.includes('ekrani ozetle');
  if (wantsPageSummary) {
    return {
      intent: 'office.summary',
      reply: 'Bulunduğun ekran bağlamına göre kısa bir çalışma özeti çıkarıyorum.',
      actions: [
        {
          toolName: 'office.summary',
          params: {
            focus: 'current_page',
            section,
            pathname,
          },
        },
      ],
      needsConfirmation: false,
      suggestions: ['Öncelikli görevleri göster', 'Yaklaşan görevleri göster', 'Dosya bul'],
      memoryWrites: [],
    };
  }

  const wantsResetFilters =
    normalized.includes('filtreleri sifirla') || normalized.includes('filtreleri temizle') || normalized.includes('tum filtreleri kaldir');
  if (wantsResetFilters) {
    return {
      intent: 'app.navigate',
      reply: 'Filtreleri sıfırlamak için sayfayı temiz görünümde açıyorum.',
      actions: [
        {
          toolName: 'app.navigate',
          params: {
            route: pathname.split('?')[0],
            reason: 'Filtre sıfırlama komutu',
          },
        },
      ],
      needsConfirmation: false,
      suggestions: ['Bu sayfayı özetle', 'Bugünü özetle', 'Görevlerimi aç'],
      memoryWrites: [],
    };
  }

  const wantsOverdueOnly =
    normalized.includes('gecikenleri goster') || normalized.includes('sadece geciken') || normalized.includes('gecikmisleri goster');
  if (wantsOverdueOnly && section === 'tasks') {
    return {
      intent: 'app.navigate',
      reply: 'Görev ekranını geciken işleri odaklayacak şekilde açıyorum.',
      actions: [
        {
          toolName: 'app.navigate',
          params: {
            route: '/dashboard/tasks?overdue=1',
            reason: 'Geciken görev filtresi',
          },
        },
      ],
      needsConfirmation: false,
      suggestions: ['Geciken işleri listele', 'Öncelikli görevleri göster', 'Görevi özetle'],
      memoryWrites: [],
    };
  }

  return null;
}

function hasGeminiConfiguration() {
  return Boolean(
    process.env.GEMINI_API_KEY?.trim() ||
      process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim() ||
      process.env.GOOGLE_API_KEY?.trim(),
  );
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timeoutHandle: ReturnType<typeof setTimeout> | null = null;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timeoutHandle = setTimeout(() => {
      reject(new Error(`assistant model timeout (${timeoutMs}ms)`));
    }, timeoutMs);
  });

  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timeoutHandle) {
      clearTimeout(timeoutHandle);
    }
  }
}

export async function buildAssistantPlan(input: BuildPlanInput): Promise<{
  plan: AssistantActionPlan;
  preferences: AssistantPreferencePayload;
}> {
  const preferences = input.preferences ?? (await getAssistantPreference(input.user));
  const deterministic = resolveDeterministicAssistantCommand({
    message: input.message,
    userName: input.user.name,
  });
  if (deterministic) {
    return {
      plan: deterministic,
      preferences,
    };
  }

  const contextual = resolveContextualPlan(input);
  if (contextual) {
    return {
      plan: contextual,
      preferences,
    };
  }

  if (!hasGeminiConfiguration()) {
    return {
      plan: buildFallbackPlan(input),
      preferences,
    };
  }

  try {
    const systemPrompt = buildAssistantSystemPrompt({
      language: preferences.language,
      tone: preferences.tone,
      autonomyMode: input.routeContext?.autonomyMode ?? 'assist',
      assistantName: preferences.assistantName,
      userName: input.user.name,
      memoryEnabled: preferences.memoryEnabled,
      requireConfirmationCritical: preferences.requireConfirmationCritical,
    });

    const routeMeta = [
      input.routeContext?.pathname ? `Aktif rota: ${input.routeContext.pathname}` : null,
      input.routeContext?.section ? `Alan: ${input.routeContext.section}` : null,
      input.routeContext?.focus ? `Odak: ${input.routeContext.focus}` : null,
      input.routeContext?.entityType ? `Varlık tipi: ${input.routeContext.entityType}` : null,
      input.routeContext?.entityId ? `Varlık id: ${input.routeContext.entityId}` : null,
      input.routeContext?.focusType ? `Odak türü: ${input.routeContext.focusType}` : null,
      input.routeContext?.focusId ? `Odak id: ${input.routeContext.focusId}` : null,
      input.routeContext?.relatedEntityIds?.length ? `İlişkili varlıklar: ${input.routeContext.relatedEntityIds.join(', ')}` : null,
      input.routeContext?.queryHints?.length ? `Sorgu ipuçları: ${input.routeContext.queryHints.join(', ')}` : null,
      input.routeContext?.preferredTone ? `Kullanıcı tonu tercihi: ${input.routeContext.preferredTone}` : null,
      input.routeContext?.preferredLength ? `Kullanıcı yanıt uzunluğu tercihi: ${input.routeContext.preferredLength}` : null,
      input.routeContext?.autonomyMode ? `Asistan çalışma modu: ${input.routeContext.autonomyMode}` : null,
      input.routeContext?.topCommands?.length ? `Sık komutlar: ${input.routeContext.topCommands.join(', ')}` : null,
      input.routeContext?.pageTitle ? `Ekran başlığı: ${input.routeContext.pageTitle}` : null,
      input.routeContext?.focusHint ? `Aktif alan: ${input.routeContext.focusHint}` : null,
      input.quickActionKey ? `Hızlı aksiyon: ${input.quickActionKey}` : null,
    ]
      .filter(Boolean)
      .join('\n');

    const messageForModel = routeMeta ? `${input.message}\n\nBağlam:\n${routeMeta}` : input.message;

    const modelPlan = await withTimeout(
      generateAssistantPlan({
        systemPrompt,
        message: messageForModel,
        history: input.history,
      }),
      MODEL_PLAN_TIMEOUT_MS,
    );

    const validated = assistantStructuredOutputSchema.parse(modelPlan);

    return {
      plan: validated,
      preferences,
    };
  } catch (error) {
    console.error('assistant plan model fallback', error);
    return {
      plan: buildFallbackPlan(input),
      preferences,
    };
  }
}

export async function persistMemoryWrites(user: SessionUser, memoryWrites: AssistantActionPlan['memoryWrites']) {
  if (!memoryWrites || memoryWrites.length === 0) {
    return;
  }

  for (const write of memoryWrites) {
    await createMemoryItem(user, {
      kind: write.kind,
      content: write.content,
      tags: write.tags ?? [],
    });
  }
}
