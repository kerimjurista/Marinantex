import mammoth from "mammoth";

const MAX_DOCX_BYTES = 12 * 1024 * 1024;

function sanitizeImportedHtml(input: string): string {
  if (!input) return "";

  let html = input;
  html = html.replace(/<\/?(script|style|iframe|object|embed|form|meta|link)\b[^>]*>/giu, "");
  html = html.replace(/\son[a-z]+\s*=\s*"[^"]*"/giu, "");
  html = html.replace(/\son[a-z]+\s*=\s*'[^']*'/giu, "");
  html = html.replace(/\son[a-z]+\s*=\s*[^\s>]+/giu, "");
  html = html.replace(/<!--([\s\S]*?)-->/gu, "");

  return html.trim();
}

function normalizeWarnings(messages: Array<{ message?: unknown }>): string[] {
  if (!Array.isArray(messages)) return [];
  return messages
    .map((item) => (typeof item?.message === "string" ? item.message.trim() : ""))
    .filter(Boolean)
    .slice(0, 24);
}

function isLikelyDocx(file: File): boolean {
  const name = file.name?.toLocaleLowerCase("tr") || "";
  if (name.endsWith(".docx")) return true;
  const type = (file.type || "").toLocaleLowerCase("tr");
  return (
    type.includes("officedocument.wordprocessingml.document") ||
    type === "application/zip"
  );
}

export const runtime = "nodejs";
export const maxDuration = 45;

export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const fileRaw = form?.get("file");
  if (!(fileRaw instanceof File)) {
    return Response.json(
      { error: "DOCX dosyası bulunamadı." },
      { status: 400 },
    );
  }

  if (!isLikelyDocx(fileRaw)) {
    return Response.json(
      { error: "Sadece .docx dosyası desteklenir." },
      { status: 400 },
    );
  }

  if (fileRaw.size <= 0) {
    return Response.json(
      { error: "DOCX dosyası boş." },
      { status: 400 },
    );
  }

  if (fileRaw.size > MAX_DOCX_BYTES) {
    return Response.json(
      { error: "DOCX dosyası çok büyük (maksimum 12MB)." },
      { status: 413 },
    );
  }

  try {
    const buffer = Buffer.from(await fileRaw.arrayBuffer());
    const result = await mammoth.convertToHtml(
      { buffer },
      {
        includeDefaultStyleMap: true,
      },
    );

    const html = sanitizeImportedHtml(result.value || "");
    if (!html) {
      return Response.json(
        { error: "DOCX içeriği okunamadı." },
        { status: 422 },
      );
    }

    return Response.json({
      html,
      warnings: normalizeWarnings(result.messages as Array<{ message?: unknown }>),
    });
  } catch {
    return Response.json(
      { error: "DOCX işlenemedi." },
      { status: 500 },
    );
  }
}
