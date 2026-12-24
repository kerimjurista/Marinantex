import { generateObject, generateText } from 'ai';
import { z } from 'zod';
import { allowOfficeAi } from '@/lib/ai/office-limit.server';
import { resolveLegalModelWithFallback } from '@/lib/ai/model-provider';
import { requireInternalOfficeUser } from '@/lib/office/team-access';

const assistInputSchema = z.object({
  action: z.enum(['formalize', 'summarize', 'strengthen_request']),
  draft_text: z.string().trim().min(40).max(50000),
  requests: z.array(z.string().trim().max(1200)).max(40).optional().default([]),
  event_summary: z.string().trim().max(12000).optional().default(''),
});

const strengthenRequestsSchema = z.object({
  requests: z.array(z.string().trim().min(10).max(1200)).min(1).max(12),
});

const FORMALIZE_SYSTEM_PROMPT = [
  'SENİN ROLÜN:',
  'PetitionAssist-TR adlı, Türkçe hukuki metin yazım asistanısın.',
  '',
  'GÖREV:',
  'Kullanıcı taslağını mahkemeye/kuruma sunulabilecek resmî dilekçe diline çevir.',
  '',
  'ZORUNLU KURALLAR:',
  '1) Yalnızca kullanıcının verdiği bilgiye dayan.',
  '2) Yeni olgu, kişi, kurum, tarih, dosya no, kanun maddesi, emsal karar, delil veya iddia uydurma.',
  '3) Olay sırası, hukuki niyet, talep ve delil atıflarını koru.',
  '4) Belirsiz yerde tahmin etme; metni ihtiyatlı biçimde yeniden yaz.',
  '5) Üslup resmî, ölçülü, saygılı ve net olsun.',
  '6) Tekrarları azaltabilirsin ama anlamı değiştiremezsin.',
  '',
  'ÇIKTI SÖZLEŞMESİ:',
  '- Sadece yeniden yazılmış Türkçe dilekçe metni dön.',
  '- Markdown, açıklama, başlık veya not ekleme.',
].join('\n');

const SUMMARIZE_SYSTEM_PROMPT = [
  'SENİN ROLÜN:',
  'PetitionAssist-TR adlı, Türkçe hukuki metin özetleme asistanısın.',
  '',
  'GÖREV:',
  'Dilekçeyi kısa ve pratik maddeler halinde özetle.',
  '',
  'ZORUNLU KURALLAR:',
  '1) Yalnızca taslakta açıkça geçen bilgileri kullan.',
  '2) Yeni olgu, kanun maddesi, emsal karar veya varsayım ekleme.',
  '3) Uygun olduğunda şu başlıkları kapsa: olay, hukuki dayanak, talep, deliller, eksik bilgi riski.',
  '4) En az 6, en fazla 10 madde yaz.',
  '5) Her madde kısa, somut ve resmî olsun.',
  '',
  'ÇIKTI SÖZLEŞMESİ:',
  '- Sadece Türkçe madde listesi dön.',
  '- Her satır "- " ile başlasın.',
  '- Giriş/çıkış cümlesi ekleme.',
].join('\n');

const STRENGTHEN_REQUEST_SYSTEM_PROMPT = [
  'SENİN ROLÜN:',
  'PetitionAssist-TR adlı, Türkçe dava/dilekçe talep metni güçlendirme asistanısın.',
  '',
  'GÖREV:',
  'Talep cümlelerini daha açık, uygulanabilir ve resmî hale getir.',
  '',
  'ZORUNLU KURALLAR:',
  '1) Her talebin asli hukuki niyetini ve kapsamını koru.',
  '2) Yeni talep, yeni vakıa, yeni taraf, yeni miktar, yeni tarih veya yeni delil ekleme.',
  '3) Muallak ifadeleri, verilen bağlamla sınırlı kalarak netleştir.',
  '4) Mümkün olduğunca her talebi tek cümle ve resmî üslupla yaz.',
  '5) Yinelenen talepleri birleştirebilirsin ama farklı niyetleri kaybetme.',
  '',
  'ÇIKTI SÖZLEŞMESİ:',
  '- Yalnızca şu JSON şeklinde cevap ver: { "requests": string[] }',
  '- requests en az 1 en fazla 12 öğe içermeli.',
  '- Markdown veya açıklama ekleme.',
].join('\n');

function buildFormalizePrompt(draftText: string): string {
  return [
    'KULLANICI TASLAĞI:',
    draftText,
  ].join('\n');
}

function buildSummarizePrompt(draftText: string): string {
  return [
    'KULLANICI TASLAĞI:',
    draftText,
  ].join('\n');
}

function buildStrengthenRequestPrompt(input: { requests: string[]; eventSummary: string; draftText: string }): string {
  const requestsBlock = input.requests.length > 0 ? input.requests.map((item, index) => `${index + 1}) ${item}`).join('\n') : 'belirtilmemiş';

  return [
    `MEVCUT TALEPLER:\n${requestsBlock}`,
    '',
    `OLAY ÖZETİ:\n${input.eventSummary || 'belirtilmemiş'}`,
    '',
    `TASLAK BAĞLAMI:\n${input.draftText}`,
  ].join('\n');
}

export async function POST(request: Request) {
  const access = await requireInternalOfficeUser();
  if (!access.ok) {
    return Response.json({ error: access.message }, { status: access.status });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return Response.json({ error: 'Geçersiz JSON gövdesi.' }, { status: 400 });
  }

  const parsed = assistInputSchema.safeParse(rawBody);
  if (!parsed.success) {
    return Response.json({ error: 'Asistan isteği geçersiz.' }, { status: 400 });
  }

  if (!(await allowOfficeAi(access.userId))) {
    return Response.json({ error: 'Saatlik yapay zekâ sınırına ulaştınız. Bir saat sonra yeniden deneyin.' }, { status: 429 });
  }

  try {
    const modelSelection = await resolveLegalModelWithFallback('drafting');
    if (modelSelection.providerName !== 'google') {
      return Response.json(
        { error: 'AI yardım servisi şu an kullanılamıyor. Lütfen daha sonra tekrar deneyin.' },
        { status: 503 },
      );
    }
    const { action, draft_text, requests, event_summary } = parsed.data;

    if (action === 'formalize') {
      const response = await generateText({
        model: modelSelection.model,
        system: FORMALIZE_SYSTEM_PROMPT,
        prompt: buildFormalizePrompt(draft_text),
        temperature: 0,
      });

      return Response.json({
        mode: 'replace_draft',
        output_text: response.text.trim(),
      });
    }

    if (action === 'summarize') {
      const response = await generateText({
        model: modelSelection.model,
        system: SUMMARIZE_SYSTEM_PROMPT,
        prompt: buildSummarizePrompt(draft_text),
        temperature: 0,
      });

      return Response.json({
        mode: 'note',
        output_text: response.text.trim(),
      });
    }

    const response = await generateObject({
      model: modelSelection.model,
      schema: strengthenRequestsSchema,
      system: STRENGTHEN_REQUEST_SYSTEM_PROMPT,
      prompt: buildStrengthenRequestPrompt({
        requests,
        eventSummary: event_summary,
        draftText: draft_text,
      }),
      temperature: 0,
    });

    return Response.json({
      mode: 'replace_requests',
      requests: response.object.requests,
    });
  } catch {
    return Response.json({ error: 'Asistan işlemi şu an tamamlanamadı.' }, { status: 500 });
  }
}
