import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { getSessionUser } from '@/lib/auth/session';
import { mapQuickActionToTool, getTool, hasToolPermission } from '@/lib/tools/registry';
import { resolveDeterministicAssistantCommand } from '@/lib/assistant/command-router';
import { extractAssistantResultCardsFromOutput } from '@/lib/assistant/result-cards';
import {
  createToolExecutionLog,
  finalizeToolExecution,
  writeAuditLog,
  appendMessage,
  ensureConversationForUser,
  renameConversationIfGeneric,
} from '@/lib/assistant/repository';
import { dedupeClientDirectives, extractClientDirectivesFromToolOutput } from '@/lib/assistant/client-directives';
import { checkAssistantRateLimit } from '@/lib/assistant/rate-limit';

export const runtime = 'nodejs';

const inputSchema = z.object({
  quickActionKey: z.string().min(1).max(80),
  conversationId: z.string().uuid().optional(),
  prompt: z.string().min(1).max(4000).optional(),
});

function normalizeText(value: string) {
  return value
    .toLocaleLowerCase('tr-TR')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ı/g, 'i')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractQuoted(text?: string) {
  if (!text) return '';
  const quoted =
    text.match(/["“']([^"”']{2,220})["”']/)?.[1]?.trim() ??
    text.match(/“([^”]{2,220})”/)?.[1]?.trim() ??
    '';
  return quoted;
}

function extractQueryFromPrompt(prompt?: string) {
  if (!prompt) return '';
  const quoted = extractQuoted(prompt);
  if (quoted) return quoted;

  return normalizeText(prompt)
    .replace(
      /\b(gorevi|gorev|dosya|dosyayi|dosyasini|tamamla|baslat|engelle|yeniden|ac|sil|goster|bul|ara|listele|ertele|planla|lutfen)\b/g,
      ' ',
    )
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 220);
}

function enrichParamsFromPrompt(toolName: string, params: Record<string, unknown>, prompt?: string) {
  const nextParams = { ...params };
  const query = extractQueryFromPrompt(prompt);

  if (toolName === 'files.search') {
    if (typeof nextParams.query !== 'string' || nextParams.query.trim().length === 0) {
      nextParams.query = query || 'dosya';
    }
    return nextParams;
  }

  if (toolName === 'tasks.create') {
    if (typeof nextParams.title !== 'string' || nextParams.title.trim().length === 0) {
      if (query) {
        nextParams.title = query.charAt(0).toUpperCase() + query.slice(1);
      } else if (prompt) {
        nextParams.message = prompt;
      }
    }
    return nextParams;
  }

  if (
    toolName === 'tasks.complete' ||
    toolName === 'tasks.start' ||
    toolName === 'tasks.block' ||
    toolName === 'tasks.reopen' ||
    toolName === 'tasks.delete' ||
    toolName === 'tasks.reschedule'
  ) {
    if (typeof nextParams.query !== 'string' || nextParams.query.trim().length === 0) {
      if (query) {
        nextParams.query = query;
      }
    }
    return nextParams;
  }

  if (toolName === 'calendar.extract_tasks') {
    if (typeof nextParams.notes !== 'string' || nextParams.notes.trim().length === 0) {
      nextParams.notes = prompt ?? '';
    }
    return nextParams;
  }

  return nextParams;
}

function extractUndoOption(output: unknown) {
  if (typeof output !== 'object' || output === null) {
    return null;
  }
  const candidate = (output as Record<string, unknown>).undo;
  if (typeof candidate !== 'object' || candidate === null) {
    return null;
  }
  const undo = candidate as Record<string, unknown>;
  if (
    typeof undo.toolName !== 'string' ||
    typeof undo.label !== 'string' ||
    typeof undo.expiresInSec !== 'number' ||
    typeof undo.params !== 'object' ||
    undo.params === null
  ) {
    return null;
  }

  return {
    toolName: undo.toolName,
    params: undo.params as Record<string, unknown>,
    label: undo.label,
    expiresInSec: Math.min(30, Math.max(10, Math.floor(undo.expiresInSec))),
  };
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return Response.json({ error: 'Oturum doğrulanamadı.' }, { status: 401 });
  }

  const rate = checkAssistantRateLimit({
    key: `assistant-quick-action:${user.id}`,
    limit: 90,
    windowMs: 60_000,
  });
  if (!rate.ok) {
    return Response.json({ error: 'Çok fazla hızlı komut denemesi yapıldı.' }, { status: 429 });
  }

  const body = await request.json().catch(() => null);
  const parsed = inputSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: 'Geçersiz hızlı komut isteği.' }, { status: 400 });
  }

  let mapped = mapQuickActionToTool(parsed.data.quickActionKey);
  if (!mapped) {
    const deterministic = resolveDeterministicAssistantCommand({
      message: parsed.data.prompt ?? parsed.data.quickActionKey,
      userName: user.name,
    });
    if (deterministic?.actions?.length) {
      const first = deterministic.actions[0];
      mapped = {
        toolName: first.toolName,
        params: first.params,
      };
    }
  }
  if (!mapped) {
    return Response.json({ error: 'Bu hızlı komut için çalıştırılabilir araç bulunamadı.' }, { status: 404 });
  }

  const tool = getTool(mapped.toolName);
  if (!tool) {
    return Response.json({ error: 'Araç bulunamadı.' }, { status: 404 });
  }

  const resolvedParams = enrichParamsFromPrompt(tool.name, mapped.params, parsed.data.prompt);

  const toolContext = {
    user,
    now: new Date(),
  };

  const conversation = await ensureConversationForUser(user, {
    conversationId: parsed.data.conversationId,
    fallbackTitle: (parsed.data.prompt ?? 'Hızlı komut').slice(0, 80),
    isTemporary: false,
  });
  const conversationId = conversation.id;

  if (!hasToolPermission(toolContext, tool.name)) {
    return Response.json({ error: 'Bu araç için yetkiniz yok.' }, { status: 403 });
  }

  try {
    const preview = await tool.preview({
      context: toolContext,
      params: resolvedParams,
    });

    const requiresConfirmation = tool.requiresConfirmation || preview.requiresConfirmation;
    const executionId = await createToolExecutionLog({
      user,
      conversationId,
      toolName: tool.name,
      params: resolvedParams as Prisma.InputJsonValue,
      preview: preview.preview as Prisma.InputJsonValue,
      requiresConfirmation,
    });

    if (parsed.data.prompt) {
      await appendMessage({
        user,
        conversationId,
        role: 'user',
        content: parsed.data.prompt,
        metadata: {
          source: 'assistant_quick_action',
          quickActionKey: parsed.data.quickActionKey,
        },
      });
      await renameConversationIfGeneric(user, conversationId, parsed.data.prompt);
    }

    if (requiresConfirmation) {
      const pendingAction = {
        executionId,
        toolName: tool.name,
        summary: preview.summary,
        preview: preview.preview,
        params: resolvedParams,
        requiresConfirmation: true,
      };

      await appendMessage({
        user,
        conversationId,
        role: 'assistant',
        content: preview.summary,
        metadata: {
          intent: tool.name,
          interactionMode: 'action',
          pendingActions: [pendingAction],
          sourceAttribution: [
            {
              source: 'tool',
              label: tool.label,
              detail: 'Onay bekleniyor',
            },
          ],
        } as unknown as Prisma.InputJsonValue,
      });

      return Response.json({
        status: 'PREVIEW',
        interactionMode: 'action',
        conversationId,
        summary: preview.summary,
        pendingAction,
        requiresConfirmation: true,
        sourceAttribution: [
          {
            source: 'tool',
            label: tool.label,
            detail: 'Onay bekleniyor',
          },
        ],
      });
    }

    const result = await tool.run({
      context: toolContext,
      params: resolvedParams,
    });
    const clientDirectives = dedupeClientDirectives(extractClientDirectivesFromToolOutput(result.output));
    const undoOption = extractUndoOption(result.output);
    const resultCards = extractAssistantResultCardsFromOutput(result.output);

    await finalizeToolExecution({
      executionId,
      userId: user.id,
      success: true,
      confirmed: true,
      output: result.output as Prisma.InputJsonValue,
    });

    await writeAuditLog({
      user,
      category: 'tool_execution',
      action: tool.name,
      summary: result.summary,
      details: {
        output: result.output,
        source: 'quick_action',
      } as unknown as Prisma.InputJsonValue,
    });

    await appendMessage({
      user,
      conversationId,
      role: 'assistant',
      content: result.summary,
      metadata: {
        intent: tool.name,
        interactionMode: 'action',
        clientDirectives,
        undoOption,
        resultCards,
        sourceAttribution: [
          {
            source: 'tool',
            label: tool.label,
            detail: 'Hızlı komut başarıyla çalıştı',
          },
        ],
      } as unknown as Prisma.InputJsonValue,
    });

    return Response.json({
      status: 'EXECUTED',
      interactionMode: 'action',
      conversationId,
      summary: result.summary,
      output: result.output,
      undoOption,
      resultCards,
      clientDirectives,
      requiresConfirmation: false,
      sourceAttribution: [
        {
          source: 'tool',
          label: tool.label,
          detail: 'Hızlı komut başarıyla çalıştı',
        },
      ],
    });
  } catch (error) {
    return Response.json(
      {
        error: error instanceof Error ? error.message : 'Hızlı komut çalıştırılamadı.',
      },
      { status: 500 },
    );
  }
}
