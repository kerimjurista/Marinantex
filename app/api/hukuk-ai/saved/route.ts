import { createHash } from 'node:crypto';
import { createClient } from '@/utils/supabase/server';
import { createAdminClient } from '@/utils/supabase/admin';
import { z } from 'zod';

const schema = z.object({
  id: z.string().min(1).max(180),
  title: z.string().trim().min(1).max(500),
  text: z.string().trim().min(1).max(90000),
});
const reply = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: { 'Cache-Control': 'private, no-store' } });
async function handle(req: Request) {
  const {
    data: { user },
  } = await (await createClient()).auth.getUser();
  if (!user || user.id !== req.headers.get('x-document-owner')) return reply({}, 403);
  const bucket = createAdminClient().storage.from('noblerai-private-v1');
  const prefix = user.id;
  if (req.method === 'POST') {
    if (Number(req.headers.get('content-length')) > 300000) return reply({}, 413);
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return reply({}, 400);
    const bytes = Buffer.from(JSON.stringify(parsed.data));
    if (bytes.length > 300000) return reply({}, 413);
    const filename = createHash('sha256').update(bytes).digest('hex') + '.json';
    const { error } = await bucket.upload(prefix + '/' + filename, bytes, {
      contentType: 'application/json',
      upsert: true,
      cacheControl: '0',
    });
    return error ? reply({}, 503) : reply({ saved: true });
  }
  const offset = Number(new URL(req.url).searchParams.get('offset'));
  if (!Number.isSafeInteger(offset) || offset < 0) return reply({}, 400);
  const { data, error } = await bucket.list(prefix, {
    offset,
    limit: 9,
    sortBy: { column: 'created_at', order: 'desc' },
  });
  if (error) return reply({}, 503);
  const rows = await Promise.all(
    data.slice(0, 8).map(async (file) => {
      if (!/^[a-f0-9]{64}\.json$/.test(file.name)) throw Error();
      const result = await bucket.download(prefix + '/' + file.name);
      if (result.error) throw Error();
      return { ...schema.parse(JSON.parse(await result.data.text())), id: file.name };
    }),
  );
  return reply({ rows, more: data.length > 8 });
}
export async function GET(req: Request) {
  return handle(req).catch(() => reply({}, 503));
}
export async function POST(req: Request) {
  return GET(req);
}
