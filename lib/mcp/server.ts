import { toolList, tools, type ToolResult } from './tools';

// Model Context Protocol, oturumsuz "Streamable HTTP". Kaynaklar: docs/noblerai/MCP-YOL-HARITASI.md
/** El sıkışması olmayan sürüm; sürüm bilgisi her istekte gelir. */
const modern = '2026-07-28';
/** `initialize` ile başlayan sürümler, yeniden eskiye. */
const legacy = ['2025-11-25', '2025-06-18'];
const supported = [modern, ...legacy];
const serverInfo = { name: 'lexlieu-noblerai', title: 'Lexlieu Noblerai', version: '1.0.0' };
const instructions = 'Türk kanunlarının madde metinlerini resmî mevzuat.gov.tr kopyasından verir, maddelerde arar ve kanun maddesi atıflarının varlığını denetler. Hesap, dosya ve müvekkil bilgisine erişmez. Yargı kararı içermez.';
const meta = 'io.modelcontextprotocol/';
const fresh = { ttlMs: 3_600_000, cacheScope: 'public' };
export const maxBody = 64_000;

type Id = string | number | null;
type Body = Record<string, unknown>;
const object = (value: unknown): value is Body => !!value && typeof value === 'object' && !Array.isArray(value);
const headers = { 'Cache-Control': 'private, no-store' };
const error = (id: Id, code: number, message: string, status: number, data?: object) =>
  Response.json({ jsonrpc: '2.0', id, error: { code, message, ...(data && { data }) } }, { status, headers });

/** Tarayıcıdan gelen istek yalnız bilinen adreslerden kabul edilir; uygulamaların kendi sunucuları Origin göndermez. */
const friends = new Set(['https://claude.ai', 'https://claude.com', 'https://chatgpt.com']);
function strange(request: Request) {
  const origin = request.headers.get('origin');
  return origin !== null && origin !== new URL(request.url).origin && !friends.has(origin);
}
/** ASCII dışı ad "=?base64?…?=" biçiminde gelir. */
function headerText(value: string | null) {
  const packed = value && /^=\?base64\?([A-Za-z0-9+/]*={0,2})\?=$/.exec(value);
  return packed ? Buffer.from(packed[1], 'base64').toString('utf8') : value;
}

/** Gövdeyi sınırı aşınca okumayı bırakarak alır. */
async function read(request: Request): Promise<string | null> {
  if (Number(request.headers.get('content-length')) > maxBody) return null;
  const reader = request.body?.getReader();
  if (!reader) return '';
  const parts: Uint8Array[] = [];
  for (let size = 0, part = await reader.read(); !part.done; part = await reader.read()) {
    size += part.value.length;
    if (size > maxBody) {
      await reader.cancel();
      return null;
    }
    parts.push(part.value);
  }
  return Buffer.concat(parts).toString('utf8');
}

export async function handle(request: Request, allowed: () => Promise<boolean>): Promise<Response> {
  if (strange(request)) return error(null, -32600, 'Bu adresten gelen istek kabul edilmiyor.', 403);
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: { ...headers, Allow: 'POST' } });
  const raw = await read(request);
  if (raw === null) return error(null, -32600, 'İstek çok büyük.', 413);
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return error(null, -32700, 'İstek JSON olarak okunamadı.', 400);
  }
  if (!object(body) || body.jsonrpc !== '2.0' || typeof body.method !== 'string') return error(null, -32600, 'İstek tek bir JSON-RPC iletisi olmalıdır.', 400);
  // Kimliği olmayan ileti bildirimdir; yanıt beklemez.
  if (!('id' in body)) return new Response(null, { status: 202, headers });
  const { id, method } = body;
  if (typeof id !== 'string' && typeof id !== 'number') return error(null, -32600, 'İstek kimliği metin veya sayı olmalıdır.', 400);
  if (body.params !== undefined && !object(body.params)) return error(id, -32602, 'params bir nesne olmalıdır.', 400);
  const params = (body.params ?? {}) as Body;
  const extra = object(params._meta) ? params._meta : {};
  const asked = extra[meta + 'protocolVersion'];
  const sent = request.headers.get('mcp-protocol-version');
  const isModern = asked !== undefined || sent === modern || method === 'server/discover';
  const unsupported = (requested: unknown) => error(id, -32022, 'Desteklenmeyen protokol sürümü.', 400, { supported, requested });

  if (isModern) {
    if (typeof asked !== 'string') return error(id, -32602, '_meta içinde protokol sürümü yok.', 400);
    if (sent !== asked) return error(id, -32020, 'MCP-Protocol-Version başlığı iletiyle uyuşmuyor.', 400);
    if (asked !== modern) return unsupported(asked);
    if (!object(extra[meta + 'clientCapabilities'])) return error(id, -32602, '_meta içinde istemci yetenekleri yok.', 400);
    if (request.headers.get('mcp-method') !== method || (method === 'tools/call' && headerText(request.headers.get('mcp-name')) !== params.name))
      return error(id, -32020, 'Mcp-Method veya Mcp-Name başlığı iletiyle uyuşmuyor.', 400);
  } else if (method !== 'initialize' && sent && !legacy.includes(sent) && sent !== '2025-03-26') return unsupported(sent);

  const ok = (result: object) =>
    Response.json({ jsonrpc: '2.0', id, result: isModern ? { resultType: 'complete', ...result, _meta: { [meta + 'serverInfo']: serverInfo } } : result }, { headers });

  if (isModern && method === 'server/discover') return ok({ supportedVersions: supported, capabilities: { tools: {} }, instructions, ...fresh });
  if (!isModern && method === 'initialize') {
    if (typeof params.protocolVersion !== 'string') return error(id, -32602, 'protocolVersion gerekli.', 400);
    return ok({ protocolVersion: legacy.includes(params.protocolVersion) ? params.protocolVersion : legacy[0], capabilities: { tools: {} }, serverInfo, instructions });
  }
  if (!isModern && method === 'ping') return ok({});
  if (method === 'tools/list') return ok({ tools: toolList, ...(isModern && fresh) });
  if (method === 'tools/call') {
    const tool = tools.find(({ name }) => name === params.name);
    if (!tool) return error(id, -32602, 'Böyle bir araç yok.', isModern ? 400 : 200);
    if (params.arguments !== undefined && !object(params.arguments)) return error(id, -32602, 'arguments bir nesne olmalıdır.', isModern ? 400 : 200);
    if (!(await allowed())) return ok(problem('Çok sık istek gönderildi. Bir dakika sonra yeniden deneyin.'));
    try {
      return ok(await tool.run((params.arguments ?? {}) as Body));
    } catch {
      return ok(problem('Kanun metni şu an okunamadı. Biraz sonra yeniden deneyin.'));
    }
  }
  return error(id, -32601, 'Bu yöntem desteklenmiyor.', isModern ? 404 : 200);
}
const problem = (text: string): ToolResult => ({ content: [{ type: 'text', text }], isError: true });
