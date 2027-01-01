import { expect, it, vi } from 'vitest';
import { handle, maxBody } from '@/lib/mcp/server';
import { articleId, toolList } from '@/lib/mcp/tools';

const url = 'https://lexlieu.test/api/mcp';
const yes = async () => true;
const post = (body: unknown, headers: Record<string, string> = {}, allowed = yes) =>
  handle(new Request(url, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...headers } }), allowed);
const call = async (name: string, args: unknown) => (await (await post({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).json()).result as { isError: boolean; content: { text: string }[] };
const version = '2026-07-28';
const meta = { 'io.modelcontextprotocol/protocolVersion': version, 'io.modelcontextprotocol/clientCapabilities': {} };
const modern = (method: string, params: object = {}, headers: Record<string, string> = {}) =>
  post({ jsonrpc: '2.0', id: 'a', method, params: { ...params, _meta: meta } }, { 'MCP-Protocol-Version': version, 'Mcp-Method': method, ...headers });

it('eski sürümde el sıkışır, bildirime boş 202 döner', async () => {
  const init = async (protocolVersion: string) => (await (await post({ jsonrpc: '2.0', id: 0, method: 'initialize', params: { protocolVersion, capabilities: {}, clientInfo: { name: 'x', version: '1' } } })).json()).result;
  expect(await init('2025-06-18')).toMatchObject({ protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'lexlieu-noblerai' } });
  expect((await init('1900-01-01')).protocolVersion).toBe('2025-11-25');
  const note = await post({ jsonrpc: '2.0', method: 'notifications/initialized' });
  expect([note.status, await note.text()]).toEqual([202, '']);
  expect((await (await post({ jsonrpc: '2.0', id: 2, method: 'ping' })).json()).result).toEqual({});
  const list = (await (await post({ jsonrpc: '2.0', id: 3, method: 'tools/list' }, { 'MCP-Protocol-Version': '2025-11-25' })).json()).result;
  expect(Object.keys(list)).toEqual(['tools']);
});
it('yeni sürümde el sıkışmadan çalışır ve başlıkları denetler', async () => {
  const found = (await (await modern('server/discover')).json()).result;
  expect(found).toMatchObject({ resultType: 'complete', capabilities: { tools: {} }, cacheScope: 'public' });
  expect(found.supportedVersions[0]).toBe(version);
  expect((await (await modern('tools/list')).json()).result).toMatchObject({ resultType: 'complete', ttlMs: expect.any(Number) });
  const params = { name: 'kanun_maddesi_getir', arguments: { kanun: 'TBK', madde: '344' } };
  expect((await (await modern('tools/call', params, { 'Mcp-Name': params.name })).json()).result.content[0].text).toContain('TBK m. 344');
  expect((await (await modern('tools/call', params, { 'Mcp-Name': `=?base64?${btoa(params.name)}?=` })).json()).result.isError).toBe(false);
  for (const bad of [modern('tools/call', params), modern('tools/list', {}, { 'Mcp-Method': 'ping' }), modern('tools/list', {}, { 'MCP-Protocol-Version': '2025-11-25' })]) {
    const response = await bad;
    expect([response.status, (await response.json()).error.code]).toEqual([400, -32020]);
  }
  const unknown = await modern('resources/list');
  expect([unknown.status, (await unknown.json()).error.code]).toEqual([404, -32601]);
});
it('desteklenmeyen sürümü, yöntemi, adresi ve bozuk isteği reddeder', async () => {
  const list = { jsonrpc: '2.0', id: 1, method: 'tools/list' };
  expect((await post(list, { 'MCP-Protocol-Version': '1900-01-01' })).status).toBe(400);
  for (const method of ['GET', 'DELETE']) expect((await handle(new Request(url, { method }), yes)).status).toBe(405);
  expect((await post(list, { Origin: 'https://kotu.example' })).status).toBe(403);
  expect((await post(list, { Origin: 'null' })).status).toBe(403);
  expect((await post(list, { Origin: 'https://claude.ai' })).status).toBe(200);
  for (const body of ['{', '[]', '[{}]', 'null', { jsonrpc: '1.0', id: 1, method: 'ping' }, { jsonrpc: '2.0', id: null, method: 'ping' }]) expect((await post(body)).status).toBe(400);
  expect((await post(' '.repeat(maxBody + 1))).status).toBe(413);
  expect((await (await post({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'toString' } })).json()).error.code).toBe(-32602);
});
it('sınır dolunca aracı çalıştırmaz; liste sınırdan etkilenmez', async () => {
  const no = vi.fn(async () => false);
  const body = { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'kanun_maddesi_getir', arguments: { kanun: 'TBK', madde: '1' } } };
  expect((await (await post(body, {}, no)).json()).result).toMatchObject({ isError: true, content: [{ text: expect.stringContaining('Çok sık') }] });
  await post({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, {}, no);
  expect(no).toHaveBeenCalledTimes(1);
});
it('bütün araçlar salt okunurdur ve adları sınırı aşmaz', () => {
  for (const tool of toolList) {
    expect(tool.annotations).toMatchObject({ title: tool.title, readOnlyHint: true, destructiveHint: false });
    expect(tool.name).toMatch(/^[a-z_]{1,64}$/);
  }
});
it('madde yazımlarını tanır', () => {
  expect(['344', 'm. 344', '344/1', '18/A', 'ek 1', 'Geçici Madde 2', 'Madde 18 / b'].map(articleId)).toEqual(['344', '344', '344', '18/a', 'ek-1', 'geçici-2', '18/b']);
  for (const bad of ['', 'abc', '../x', '12345', '1; drop']) expect(articleId(bad)).toBeNull();
});
it('maddeyi getirir; olmayanı ve kapsam dışını söyler', async () => {
  const good = await call('kanun_maddesi_getir', { kanun: 'Türk Borçlar Kanunu', madde: '347' });
  expect(good.isError).toBe(false);
  expect(good.content[0].text).toMatch(/TBK m\. 347[\s\S]*Kopya tarihi[\s\S]*mevzuat\.gov\.tr/);
  expect((await call('kanun_maddesi_getir', { kanun: 'TBK', madde: '9999' })).content[0].text).toContain('bulunamadı');
  for (const kanun of ['KVKK', '6698', 'Uydurma Kanun', '__proto__']) expect(await call('kanun_maddesi_getir', { kanun, madde: '5' })).toMatchObject({ isError: true });
  for (const args of [{}, { kanun: 5, madde: '1' }, { kanun: 'x'.repeat(81), madde: '1' }]) expect((await call('kanun_maddesi_getir', args)).isError).toBe(true);
});
it('konuya ve sözcüğe göre arar', async () => {
  const find = async (sorgu: string, adet?: number) => (await call('kanun_maddelerinde_ara', { sorgu, adet })).content[0].text;
  expect(await find('kira tespit davası süresi')).toContain('TBK m. 345');
  expect(await find('ihtiyati tedbir')).toContain('HMK m. 389');
  expect((await find('HMK 119')).startsWith('HMK m. 119')).toBe(true);
  expect((await find('dava', 2)).match(/ · /g)).toHaveLength(2);
  expect(await find('zzz bulunmaz')).toContain('Sonuç bulunamadı');
  expect((await call('kanun_maddelerinde_ara', { sorgu: 'dava', adet: 500 })).isError).toBe(true);
});
it('atıfları denetler; okuyamadığını doğrulanmış göstermez', async () => {
  const { content } = await call('kanun_atiflarini_denetle', { atiflar: ['TBK m. 347', 'TBK m. 9999', 'HMK m. 107', 'KVKK m. 5', 'Yargıtay 3. HD 2020/1'] });
  const lines = content[0].text.split('\n');
  expect(lines[0]).toBe('TBK m. 347: var, yürürlükte.');
  expect(lines[1]).toContain('bulunamadı');
  expect(lines[2]).toContain('Yürürlükte değil');
  expect(lines[3]).toContain('denetlenemedi');
  expect(lines[4]).toContain('denetlenmedi');
  expect((await call('kanun_atiflarini_denetle', { atiflar: Array(31).fill('TBK m. 1') })).isError).toBe(true);
});
