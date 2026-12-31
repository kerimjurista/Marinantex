import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { packDraft, readDraft, type DraftScope } from './binary-draft.server';

type Draft = { id:string; name:string; content:unknown; revision:number; keepPrevious:boolean };
type Result = { state:'saved'|'conflict'|'missing'|'full'; revision?:number; updatedAt?:string };
type Packed = { body: Buffer; keys: string[] };

// Havuz yalnız sunucudan, kapsam doğrulanmış oturumdan gelir. İstek gövdesinden alınmaz.
export async function scopedUdf<T>(pool:Pool, scope:DraftScope, run:(db:PoolClient)=>Promise<T>) {
  const db=await pool.connect();
  let discard=false;
  try {
    await db.query('begin');
    await db.query("set local role lex_udf_writer");
    await db.query("set local lock_timeout='2s'");
    await db.query("set local statement_timeout='15s'");
    await db.query("select set_config('lex.owner',$1::uuid::text,true),set_config('lex.bureau',$2::uuid::text,true)",[scope.owner,scope.bureau]);
    const result=await run(db);
    await db.query('commit');
    return result;
  } catch (error) {
    try { await db.query('rollback'); } catch { discard=true; }
    throw error;
  } finally { db.release(discard); }
}

async function decode(db:PoolClient, scope:DraftScope, row:Packed) {
  const blobs=new Map<string,Buffer>();
  if(row.keys.length) {
    const images=await db.query('select key,bytes from udf_local.images where key=any($1::text[])',[row.keys]);
    for(const image of images.rows) blobs.set(image.key,image.bytes);
  }
  return readDraft(scope,row.body,key=>blobs.get(key));
}

async function synchronize(db:PoolClient, scope:DraftScope, id:string) {
  const current=await db.query('select content::text raw from public.udf_drafts where id=$1 for update',[id]);
  if(current.rowCount && pointer(JSON.parse(current.rows[0].raw))) throw Error('Paketli kayıt eşitlenemez.');
  if(!current.rowCount) throw Error('Taslak bulunamadı.');
  const versions=await db.query('select id,content::text raw from public.udf_draft_versions where draft=$1 order by id',[id]);
  const known=new Set(versions.rows.map(v=>v.id));
  const existing=await db.query('select id from udf_local.versions where draft=$1',[id]);
  if(existing.rows.some(v=>!known.has(v.id))) throw Error('Kaynakta eksik sürüm var.');
  const stored=new Set<string>();
  async function put(raw:string,version?:string) {
    const {body,images}=packDraft(scope,raw);
    for(const [key,bytes] of images) {
      if(stored.has(key)) continue;
      await db.query('insert into udf_local.images(owner,bureau,key,bytes) values($1,$2,$3,$4) on conflict do nothing',
        [scope.owner,scope.bureau,key,bytes]);
      stored.add(key);
    }
    const result=await db.query<Packed>(version
      ? `insert into udf_local.versions(owner,bureau,draft,id,name,saved,created,body,keys)
         select d.owner,d.bureau,d.id,v.id,v.name,v.saved_at,v.created_at,$2,$3
         from public.udf_draft_versions v join public.udf_drafts d on d.id=v.draft where d.id=$1 and v.id=$4
         on conflict(owner,bureau,draft,id) do nothing returning body,keys`
      : `insert into udf_local.drafts(owner,bureau,id,name,revision,updated,created_at,deleted,body,keys)
         select owner,bureau,id,name,revision,updated_at,created_at,(content->>'trashedAt')::timestamptz,$2,$3
         from public.udf_drafts where id=$1
         on conflict(owner,bureau,id) do update set name=excluded.name,revision=excluded.revision,
         updated=excluded.updated,deleted=excluded.deleted,body=excluded.body,legacy=null,keys=excluded.keys
         returning body,keys`,version?[id,body,[...images.keys()],version]:[id,body,[...images.keys()]]);
    const row=result.rows[0] ?? (await db.query<Packed>(
      'select body,keys from udf_local.versions where draft=$1 and id=$2',[id,version])).rows[0];
    if(!row || await decode(db,scope,row)!==raw) throw Error('İkili içerik doğrulanamadı.');
  }
  await put(current.rows[0].raw);
  for(const version of versions.rows) await put(version.raw,version.id);
  const invalid=await db.query(`select 1 from public.udf_draft_versions v left join udf_local.versions n
    on n.id=v.id and n.draft=v.draft where v.draft=$1 and (n.id is null or
    (n.name,n.saved,n.created) is distinct from (v.name,v.saved_at,v.created_at)) limit 1`,[id]);
  if(invalid.rowCount) throw Error('Sürüm bilgileri uyuşmuyor.');
  await db.query('delete from udf_local.changed where draft=$1',[id]);
}

function checksum(raw:string) {
  return createHash('sha256').update(raw).digest('hex');
}

export function pointer(value:unknown):string | undefined {
  if (!value || typeof value !== 'object' || 'type' in value || !('udfSha256' in value)) return;
  if (typeof value.udfSha256 !== 'string' || !/^[0-9a-f]{64}$/.test(value.udfSha256)) throw Error('Belge adresi bozuk.');
  return value.udfSha256;
}

// Kaynak satırda yalnızca özet bulunur. RPC eski özeti geçmişe taşıdığında
// önce aynı sürümün paketini sakla, ardından güncel paketi değiştir.
async function savePacked(db:PoolClient, scope:DraftScope, input:Draft, previous?:string) {
  const {id}=input;
  if(previous) {
    const prior=(await db.query('select body,keys from udf_local.drafts where id=$1',[id])).rows[0];
    if(!prior || checksum(await decode(db,scope,prior))!==previous) throw Error('Önceki kayıt doğrulanamadı.');
  }
  const raw:string=(await db.query('select $1::jsonb::text raw',[JSON.stringify(input.content)])).rows[0].raw;
  const marker=JSON.stringify({udfSha256:checksum(raw)});
  const {rows:[{result}]}=await db.query<{result:Result}>(
    'select public.udf_save_draft($1,$2,$3,$4,$5,$6,$7) result',
    [id,scope.owner,scope.bureau,input.name,marker,input.revision,input.keepPrevious]);
  if(result.state!=='saved') return result;
  if(previous) {
    await db.query(`insert into udf_local.versions(owner,bureau,draft,id,name,saved,created,body,keys)
      select n.owner,n.bureau,n.id,v.id,v.name,v.saved_at,v.created_at,n.body,n.keys
      from udf_local.drafts n join public.udf_draft_versions v on v.draft=n.id
      where n.id=$1 and v.content->>'udfSha256'=$2 and not exists
        (select 1 from udf_local.versions h where h.draft=v.draft and h.id=v.id)`,[id,previous]);
    if((await db.query(`select 1 from public.udf_draft_versions v where v.draft=$1 and not exists
      (select 1 from udf_local.versions h where h.id=v.id and h.draft=v.draft) limit 1`,[id])).rowCount)
      throw Error('Eksik sürüm.');
  }
  const {body,images}=packDraft(scope,raw);
  for(const [key,bytes] of images) await db.query(
    'insert into udf_local.images(owner,bureau,key,bytes) values($1,$2,$3,$4) on conflict do nothing',
    [scope.owner,scope.bureau,key,bytes]);
  const stored=(await db.query(`insert into udf_local.drafts(owner,bureau,id,name,revision,updated,created_at,body,keys)
    select owner,bureau,id,name,revision,updated_at,created_at,$2,$3 from public.udf_drafts where id=$1
    on conflict(owner,bureau,id) do update set name=excluded.name,revision=excluded.revision,
    updated=excluded.updated,deleted=null,body=excluded.body,legacy=null,keys=excluded.keys returning body,keys`,
    [id,body,[...images.keys()]])).rows[0];
  if(!stored || await decode(db,scope,stored)!==raw) throw Error('Kayıt doğrulanamadı.');
  return result;
}

export function saveBoth(pool:Pool,scope:DraftScope,input:Draft) {
  return scopedUdf(pool,scope,async db=>{
    await db.query("select pg_advisory_xact_lock(hashtextextended('udf:' || $1::uuid::text,0))",[scope.owner]);
    const prior=await db.query("select content,content->>'trashedAt' deleted from public.udf_drafts where id=$1 for update",[input.id]);
    if(prior.rows[0]?.deleted) return {state:'missing'} as Result;
    const previous=pointer(prior.rows[0]?.content);
    if(previous || !prior.rowCount) return savePacked(db,scope,input,previous);
    const {rows:[{result}]}=await db.query<{result:Result}>(
      'select public.udf_save_draft($1,$2,$3,$4,$5,$6,$7) result',
      [input.id,scope.owner,scope.bureau,input.name,JSON.stringify(input.content),input.revision,input.keepPrevious]);
    if(result.state==='saved') await synchronize(db,scope,input.id);
    return result;
  });
}

// Kısa işlem başına tek taslak. Kilitli kaydı sonraki turda işle.
export function syncNext(pool:Pool,scope:DraftScope) {
  return scopedUdf(pool,scope,async db=>{
    const {rows}=await db.query(`select d.id from public.udf_drafts d join udf_local.changed c on c.draft=d.id
      order by d.id limit 1 for update of d skip locked`);
    if(!rows.length) return false;
    await synchronize(db,scope,rows[0].id);
    return true;
  });
}

export function readVerified(pool:Pool,scope:DraftScope,id:string,version?:string) {
  return scopedUdf(pool,scope,async db=>{
    const row=(await db.query(`select coalesce(v.content,d.content)::text raw,
      case when $2::uuid is null then n.body else h.body end body,
      case when $2::uuid is null then n.keys else h.keys end keys,c.draft as dirty
      from public.udf_drafts d left join public.udf_draft_versions v on v.draft=d.id and v.id=$2
      left join udf_local.drafts n on n.id=d.id
      left join udf_local.versions h on h.draft=n.id and h.id=v.id
      left join udf_local.changed c on c.draft=d.id
      where d.id=$1 and d.content->>'trashedAt' is null and ($2 is null or v.id is not null)`,[id,version??null])).rows[0];
    if(!row) return null;
    if(!row.dirty && row.body) {
      const raw=await decode(db,scope,row).catch(()=>null);
      if(raw!==null && (raw===row.raw || pointer(JSON.parse(row.raw))===checksum(raw))) return {source:'binary',raw};
    }
    return {source:'original',raw:row.raw as string};
  });
}
