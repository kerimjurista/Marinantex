import { generateObject } from 'ai';
import { z } from 'zod';
import {
  aiSelfCheckSchema,
  aiStructuredPetitionSchema,
  aiVariableBlocksSchema,
  petitionGenerateInputSchema,
} from '@/lib/petition-wizard/types';
import {
  buildDeterministicPetitionDraft,
  normalizePetitionInput,
  maskSensitiveText,
} from '@/lib/petition-wizard/engine';
import { allowOfficeAi } from '@/lib/ai/office-limit.server';
import { resolveLegalModelWithFallback } from '@/lib/ai/model-provider';
import { requireInternalOfficeUser } from '@/lib/office/team-access';

const sourceProjectionSchema = z.object({
  petition_type: z.string(),
  court_name: z.string(),
  parties: z.array(
    z.object({
      role: z.string(),
      name: z.string(),
      representative: z.string().optional().default(''),
    }),
  ),
  event_summary: z.string(),
  chronology: z.array(
    z.object({
      date: z.string().optional().default(''),
      event: z.string().optional().default(''),
      related_evidence: z.string().optional().default(''),
    }),
  ),
  legal_reasons: z.string(),
  requests: z.array(z.string()),
  evidence: z.array(z.string()),
  attachments: z.array(z.string()),
  date: z.string(),
  city: z.string(),
  signer_name: z.string(),
});

const STRUCTURING_SYSTEM_PROMPT = [
  'SENİN ROLÜN:',
  'PetitionStructurer-TR adlı, Türkçe resmî dilekçe yapılandırma asistanısın.',
  '',
  'GÖREV:',
  'Kullanıcı verisini, anlamı değiştirmeden yapıya oturt ve schema alanlarını doğru doldur.',
  '',
  'ZORUNLU KURALLAR:',
  '- Yalnızca verilen veriyi kullan.',
  '- Yeni olgu, tarih, kişi, kurum, dosya no, kanun maddesi, emsal karar veya delil ekleme.',
  '- Bilgi eksikse "belirtilmemiş" yaz ve missing_fields listesine ekle.',
  '- Kesin sonuç/garanti dilinden kaçın.',
  '- Talep ve delil listelerini kısa, somut ve resmî tut.',
  '',
  'ÇIKTI SÖZLEŞMESİ:',
  '- Sadece schema ile uyumlu yapı dön.',
  '- Markdown veya açıklama ekleme.',
].join('\n');

const VARIABLE_BLOCKS_SYSTEM_PROMPT = [
  'SENİN ROLÜN:',
  'PetitionBlocks-TR adlı, kontrollü değişken paragraf yazım asistanısın.',
  '',
  'GÖREV:',
  'Deterministik dilekçe şablonu için yalnızca iki değişken blok üret:',
  '1) facts_paragraph',
  '2) result_paragraph',
  '',
  'ZORUNLU KURALLAR:',
  '- Yalnızca verilen JSON verisini kullan.',
  '- Yeni olgu, kanun maddesi, emsal karar veya kesin sonuç iddiası ekleme.',
  '- Bilgi eksikse "belirtilmemiş" kullan ve missing_fields listesine ekle.',
  '- Ton resmî, ölçülü ve açık olsun.',
  '',
  'ÇIKTI SÖZLEŞMESİ:',
  '- Sadece schema ile uyumlu veri dön.',
  '- Markdown veya açıklama ekleme.',
].join('\n');

const SELF_CHECK_SYSTEM_PROMPT = [
  'SENİN ROLÜN:',
  'PetitionSelfCheck-TR adlı, uydurma-risk denetimi yapan hukuki tutarlılık asistanısın.',
  '',
  'GÖREV:',
  'Kaynak JSON ile taslak metni karşılaştır; uydurma veya aşırı iddia var mı denetle.',
  '',
  'DENETİM KRİTERLERİ:',
  '- Kaynakta olmayan olgu/tarih/kişi/kurum var mı?',
  '- Kaynakta açıkça geçmeyen kanun maddesi veya emsal karar numarası var mı?',
  '- Kesin kazanma/garanti sonuç gibi aşırı iddia var mı?',
  '',
  'ÇIKTI SÖZLEŞMESİ:',
  '- Sadece schema ile uyumlu sonuç dön.',
  '- Sorun listesi kısa, somut ve doğrulanabilir olsun.',
].join('\n');

function buildStructuringPrompt(sourceJson: string): string {
  return [
    'KAYNAK JSON:',
    sourceJson,
  ].join('\n');
}

function buildVariableBlocksPrompt(sourceJson: string): string {
  return [
    'KAYNAK JSON:',
    sourceJson,
  ].join('\n');
}

function buildSelfCheckPrompt(sourceJson: string, draftText: string): string {
  return [
    'KAYNAK JSON:',
    sourceJson,
    '',
    'TASLAK METİN:',
    draftText,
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

  const parsedBody = petitionGenerateInputSchema.safeParse(rawBody);
  if (!parsedBody.success) {
    return Response.json({ error: 'Dilekçe verisi geçersiz veya eksik.' }, { status: 400 });
  }

  const normalizedInput = normalizePetitionInput(parsedBody.data);
  const deterministicOnlyResult = buildDeterministicPetitionDraft(normalizedInput);

  if (!normalizedInput.use_ai_refinement) {
    return Response.json(deterministicOnlyResult);
  }

  if (!(await allowOfficeAi(access.userId))) {
    return Response.json(
      buildDeterministicPetitionDraft(normalizedInput, {
        extraWarnings: ['Saatlik yapay zekâ sınırına ulaştınız. Taslak yapay zekâsız hazırlandı.'],
      }),
    );
  }

  try {
    const modelSelection = await resolveLegalModelWithFallback('drafting');
    if (modelSelection.providerName !== 'google') {
      return Response.json(
        buildDeterministicPetitionDraft(normalizedInput, {
          extraWarnings: [
            'AI iyileştirme servisi şu an kullanılamıyor. Deterministik taslak oluşturuldu.',
          ],
        }),
      );
    }
    const projectedSource = sourceProjectionSchema.parse({
      petition_type: normalizedInput.petition_type,
      court_name: normalizedInput.court_name,
      parties: normalizedInput.parties,
      event_summary: normalizedInput.event_summary,
      chronology: normalizedInput.chronology,
      legal_reasons: normalizedInput.legal_reasons,
      requests: normalizedInput.requests,
      evidence: normalizedInput.evidence,
      attachments: normalizedInput.attachments,
      date: normalizedInput.date,
      city: normalizedInput.city,
      signer_name: normalizedInput.signer_name,
    });
    const sourceJson = JSON.stringify(projectedSource, (_key, value) => normalizedInput.mask_sensitive_data && typeof value === 'string' ? maskSensitiveText(value) : value, 2);

    const stage1 = await generateObject({
      model: modelSelection.model,
      schema: aiStructuredPetitionSchema,
      system: STRUCTURING_SYSTEM_PROMPT,
      prompt: buildStructuringPrompt(sourceJson),
      temperature: 0,
    });

    const structured = stage1.object;
    const mergedInput = normalizePetitionInput({
      ...normalizedInput,
      event_summary: normalizedInput.event_summary,
      chronology: structured.chronology.length > 0 ? structured.chronology : normalizedInput.chronology,
      requests: structured.requests.length > 0 ? structured.requests : normalizedInput.requests,
      evidence: structured.evidence.length > 0 ? structured.evidence : normalizedInput.evidence,
    });

    const stage2 = await generateObject({
      model: modelSelection.model,
      schema: aiVariableBlocksSchema,
      system: VARIABLE_BLOCKS_SYSTEM_PROMPT,
      prompt: buildVariableBlocksPrompt(sourceJson),
      temperature: 0.1,
    });

    const variableBlocks = stage2.object;
    const hybridDraft = buildDeterministicPetitionDraft(mergedInput, {
      factsParagraph: variableBlocks.facts_paragraph,
      resultParagraph: variableBlocks.result_paragraph,
      extraWarnings: [...structured.warnings, ...variableBlocks.warnings],
      extraMissingFields: [...structured.missing_fields, ...variableBlocks.missing_fields],
      extraConfidenceNotes: [
        ...variableBlocks.confidence_notes,
        'AI destekli iyileştirme uygulandı.',
      ],
    });

    const stage3 = await generateObject({
      model: modelSelection.model,
      schema: aiSelfCheckSchema,
      system: SELF_CHECK_SYSTEM_PROMPT,
      prompt: buildSelfCheckPrompt(sourceJson, hybridDraft.draft_text),
      temperature: 0,
    });

    if (stage3.object.has_fabrication) {
      const fallbackWarnings = stage3.object.issues.map((issue: string) => `AI denetim notu: ${issue}`);

      return Response.json(
        buildDeterministicPetitionDraft(mergedInput, {
          extraWarnings: [
            ...structured.warnings,
            ...variableBlocks.warnings,
            ...fallbackWarnings,
            'AI değişken blokları olası uydurma riski nedeniyle devre dışı bırakıldı.',
          ],
          extraMissingFields: [...structured.missing_fields, ...variableBlocks.missing_fields],
          extraConfidenceNotes: [
            'Kendini denetleme adımı olası uydurma işaretledi. Deterministik çıktı kullanıldı.',
          ],
        }),
      );
    }

    return Response.json(hybridDraft);
  } catch {
    return Response.json(
      buildDeterministicPetitionDraft(normalizedInput, {
        extraWarnings: [
          'AI iyileştirme adımı şu an çalışmıyor. Deterministik taslak oluşturuldu.',
        ],
      }),
    );
  }
}
