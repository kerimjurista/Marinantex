import { generateText } from 'ai';
import { z } from 'zod';
import { resolveLegalModelWithFallback } from '@/lib/ai/model-provider';
import { getEditRatio } from '@/lib/ai/levenshtein';
import { getRedFlagKeywords, hasRedFlag } from '@/lib/ai/red-flag';
import { extractRequestIp, writePortalAuditEvent } from '@/lib/portal/audit';
import { requirePortalClientAccess, resolvePortalCaseAccess } from '@/lib/portal/access';

const summarySchema = z.object({
  caseId: z.string().uuid(),
  legalText: z.string().trim().min(1).max(30_000),
  originalSummary: z.string().trim().max(4_000).optional(),
  editedSummary: z.string().trim().max(4_000).optional(),
});

function sanitizeInput(raw: string): string {
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 12_000);
}

export async function POST(request: Request) {
  const parsed = summarySchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return Response.json({ error: 'Geçersiz özet isteği.' }, { status: 400 });
  }

  const access = await requirePortalClientAccess({ requireTwoFactor: true });
  if (!access.ok) {
    return Response.json({ error: access.message }, { status: access.status });
  }

  const context = access.context;
  const allowedCase = await resolvePortalCaseAccess({
    caseId: parsed.data.caseId,
    clientId: context.clientId,
    profileUserId: context.userId,
    bureauId: context.bureauId,
  });

  if (!allowedCase) {
    return Response.json({ error: 'Bu dosya için özet yetkiniz yok.' }, { status: 403 });
  }

  const legalText = sanitizeInput(parsed.data.legalText);
  if (!legalText) {
    return Response.json({ error: 'Özetlenecek metin boş olamaz.' }, { status: 400 });
  }

  if (hasRedFlag(legalText)) {
    return Response.json(
      {
        blocked: true,
        reason: 'Kritik içerik tespit edildi. Avukat onayı olmadan otomatik özet üretilemez.',
        keywords: getRedFlagKeywords().filter((item) => legalText.toLocaleLowerCase('tr-TR').includes(item)),
      },
      { status: 409 },
    );
  }

  try {
    const modelSelection = await resolveLegalModelWithFallback('summary');
    const result = await generateText({
      model: modelSelection.model,
      system: [
        'Müvekkile bilgilendirme metni üretiyorsun.',
        'Hukuki tavsiye verme.',
        'Kesin yargı cümlesi kurma.',
        'Kısa, sade ve anlaşılır cümleler kullan.',
      ].join('\n'),
      prompt: legalText,
      temperature: 0.2,
    });

    const editRatio =
      parsed.data.originalSummary && parsed.data.editedSummary
        ? getEditRatio(parsed.data.originalSummary, parsed.data.editedSummary)
        : null;

    await writePortalAuditEvent({
      tenantId: context.bureauId,
      actorUserId: context.userId,
      eventType: 'portal_ai_summary_requested',
      objectType: 'case',
      objectId: parsed.data.caseId,
      ipAddress: extractRequestIp(request),
      userAgent: request.headers.get('user-agent'),
      result: 'success',
      metadata: {
        source: 'legacy_client_summary_endpoint',
        editRatio,
      },
    }).catch(() => undefined);

    return Response.json({
      blocked: false,
      summary: result.text,
      disclaimer: 'This summary is for informational purposes only.',
      feedbackFlag: editRatio !== null ? editRatio > 0.3 : false,
      editRatio,
    });
  } catch {
    await writePortalAuditEvent({
      tenantId: context.bureauId,
      actorUserId: context.userId,
      eventType: 'portal_ai_summary_requested',
      objectType: 'case',
      objectId: parsed.data.caseId,
      ipAddress: extractRequestIp(request),
      userAgent: request.headers.get('user-agent'),
      result: 'error',
      reasonCode: 'LEGACY_SUMMARY_FAILED',
      metadata: {
        source: 'legacy_client_summary_endpoint',
      },
    }).catch(() => undefined);

    return Response.json({ error: 'Özet servisi şu anda kullanılamıyor.' }, { status: 500 });
  }
}
