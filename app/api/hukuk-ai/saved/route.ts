import { reserveAssistant } from '@/lib/dashboard/document-storage';
import { objectId, storage } from '@/lib/hukuk-ai/documents.server';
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
  const admin = createAdminClient();
  const bucket = admin.storage.from('noblerai-private-v1');
  const prefix = user.id;
  if (req.method === 'POST') {
    if (Number(req.headers.get('content-length')) > 300000) return reply({}, 413);
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return reply({}, 400);
    const bytes = Buffer.from(JSON.stringify(parsed.data));
    if (bytes.length > 300000) return reply({}, 413);
    const hash = createHash('sha256').update(bytes).digest('hex');
    const filename = hash + '-' + bytes.length + '.json';
    const prior = await bucket.list(prefix, { search: hash });
    if (prior.error) return reply({}, 503);
    if (prior.data.some(f => f.name === hash + '.json' || f.name === filename)) return reply({ saved: true });
    const hold = await reserveAssistant(admin,prefix,bytes.length);
    if (hold.error) return reply({error:hold.error},413);
    try {
      const store = storage();
      const key = objectId('answer', prefix, hash);
      try {
        await store.write(key, bytes.length, 0, new Blob([bytes]));
      } catch {
        // Retry a committed object whose index write was interrupted, without overwriting it.
        const existing = await store.read(key, bytes.length);
        if (!bytes.equals(Buffer.from(await existing.arrayBuffer()))) throw Error();
      }
      const { error } = await bucket.upload(prefix + '/' + filename, Buffer.from('{"storage":"aw1"}'), {
        contentType: 'application/json', upsert: false, cacheControl: '0',
      });
      return error ? reply({}, 503) : reply({ saved: true });
    } finally { await hold.release(); }
  }
  const offset = Number(new URL(req.url).searchParams.get('offset'));
  if (!Number.isSafeInteger(offset) || offset < 0) return reply({}, 400);
  const { data, error } = await bucket.list(prefix, {
    offset,
    limit: 9,
    sortBy: { column: 'created_at', order: 'desc' },
  });
  if (error) return reply({}, 503);
  const items = await Promise.allSettled(
    data.slice(0, 8).map(async (file) => {
      const ref = /^([a-f0-9]{64})-([1-9]\d{0,5})\.json$/.exec(file.name);
      if (ref) {
        const blob = await storage().read(objectId('answer', prefix, ref[1]), Number(ref[2]));
        const bytes = Buffer.from(await blob.arrayBuffer());
        if (createHash('sha256').update(bytes).digest('hex') !== ref[1]) throw Error();
        return { ...schema.parse(JSON.parse(bytes.toString())), id: file.name };
      }
      if (!/^[a-f0-9]{64}\.json$/.test(file.name)) throw Error();
      const result = await bucket.download(prefix + '/' + file.name);
      if (result.error) throw Error();
      return { ...schema.parse(JSON.parse(await result.data.text())), id: file.name };
    }),
  );
  const rows = items.flatMap(item => item.status === 'fulfilled' ? [item.value] : []);
  return reply({ rows, partial: rows.length !== items.length, more: data.length > 8 });
}
export async function GET(req: Request) {
  return handle(req).catch(() => reply({}, 503));
}
export async function POST(req: Request) {
  return GET(req);
}
