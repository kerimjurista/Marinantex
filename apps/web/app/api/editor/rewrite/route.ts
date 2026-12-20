type RewriteAction = "enhance" | "summarize" | "tone_serious" | "tone_polite" | "tone_angry";

const ACTION_PROMPTS: Record<RewriteAction, string> = {
  enhance:
    "Metni hukuki yazım açısından güçlendir. Anlamı koru, sadece dili daha etkili ve profesyonel hale getir.",
  summarize:
    "Metni kısa, açık ve hukuki bağlamı koruyan bir özet haline getir.",
  tone_serious:
    "Metni ciddi ve resmi bir hukuk diliyle yeniden yaz. İçeriğin anlamını koru.",
  tone_polite:
    "Metni nazik ve profesyonel bir üslupla yeniden yaz. İçeriğin anlamını koru.",
  tone_angry:
    "Metni sert ve vurucu bir üslupla yeniden yaz fakat hukuki doğruluğu ve anlamı koru.",
};

const GEMINI_MODELS = [
  process.env.EDITOR_GEMINI_MODEL?.trim() || "gemini-3.0-flash",
  "gemini-2.5-flash",
  "gemini-2.0-flash",
];

function extractGeneratedText(payload: unknown): string {
  if (!payload || typeof payload !== "object") {
    return "";
  }
  const candidateList = (payload as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> }).candidates;
  if (!Array.isArray(candidateList)) {
    return "";
  }
  const first = candidateList[0];
  const parts = first?.content?.parts;
  if (!Array.isArray(parts)) {
    return "";
  }
  return parts
    .map((part) => (typeof part.text === "string" ? part.text : ""))
    .join("")
    .trim();
}

async function generateWithGemini(input: {
  apiKey: string;
  model: string;
  text: string;
  instruction: string;
}): Promise<string> {
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${input.model}:generateContent?key=${input.apiKey}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [
              {
                text: [
                  "Aşağıdaki metni verilen göreve göre düzenle.",
                  "Sadece nihai metni döndür. Açıklama, başlık veya maddeleme ekleme.",
                  "",
                  `Görev: ${input.instruction}`,
                  "",
                  "Metin:",
                  input.text,
                ].join("\n"),
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: 1200,
        },
      }),
    },
  );

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const errorMessage =
      typeof payload === "object" &&
      payload !== null &&
      typeof (payload as { error?: { message?: unknown } }).error?.message === "string"
        ? ((payload as { error?: { message?: string } }).error?.message ?? "Gemini isteği başarısız.")
        : "Gemini isteği başarısız.";
    throw new Error(errorMessage);
  }
  const output = extractGeneratedText(payload);
  if (!output) {
    throw new Error("Gemini yanıtı boş döndü.");
  }
  return output;
}

export const runtime = "nodejs";
export const maxDuration = 45;

export async function POST(request: Request) {
  const body = await request.json().catch(() => null) as
    | {
        action?: unknown;
        text?: unknown;
        instruction?: unknown;
      }
    | null;

  const action = typeof body?.action === "string" ? body.action as RewriteAction : null;
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (!action || !(action in ACTION_PROMPTS)) {
    return Response.json({ error: "Geçersiz işlem türü." }, { status: 400 });
  }
  if (!text) {
    return Response.json({ error: "Dönüştürülecek metin boş." }, { status: 400 });
  }
  if (text.length > 12000) {
    return Response.json({ error: "Metin çok uzun." }, { status: 400 });
  }

  const instruction =
    typeof body?.instruction === "string" && body.instruction.trim().length > 0
      ? body.instruction.trim()
      : ACTION_PROMPTS[action];

  const apiKey =
    process.env.GEMINI_API_KEY?.trim() ||
    process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim() ||
    process.env.GOOGLE_API_KEY?.trim() ||
    "";

  if (!apiKey) {
    return Response.json({ error: "Gemini API anahtarı bulunamadı." }, { status: 503 });
  }

  let lastError = "Gemini isteği başarısız.";
  for (const model of GEMINI_MODELS) {
    if (!model) continue;
    try {
      const outputText = await generateWithGemini({
        apiKey,
        model,
        text,
        instruction,
      });
      return Response.json({
        outputText,
        model,
      });
    } catch (error) {
      lastError = error instanceof Error ? error.message : "Gemini isteği başarısız.";
    }
  }

  return Response.json({ error: lastError }, { status: 502 });
}
