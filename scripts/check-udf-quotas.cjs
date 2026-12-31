// In-memory PostgreSQL only. No connection string, production documents or credentials.
const { PGlite } = require('@electric-sql/pglite');
const { readFileSync } = require('node:fs');
const assert = require('node:assert/strict');
const sql = name => readFileSync('supabase/migrations/'+name+'.sql','utf8');
async function main() {
  const warnings=[];
  const db=new PGlite();
  const owner="'00000000-0000-4000-8000-000000000001'";
  const bureau="'00000000-0000-4000-8000-000000000002'";
  const query=async s=>(await db.query(s)).rows[0];
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create schema auth; create table auth.users(id uuid primary key); insert into auth.users values (${owner});
      create table bureaus(id uuid primary key); insert into bureaus values (${bureau});
      create schema udf_local;
      create table udf_local.drafts(owner uuid,body bytea);
      create table udf_local.versions(owner uuid,body bytea);
      create table udf_local.images(owner uuid,bytes bytea);
      create table udf_library(owner uuid,content jsonb);`);
    await db.exec(sql('20261222100000_udf_account_storage'));
    await db.exec(sql('20261231130000_udf_quotas'));
    const save=(id,rev)=>`select udf_save_draft(${id},${owner},${bureau},'Test',jsonb_build_object('r',${rev}),${rev},true)->>'state' state`;
    const id="'00000000-0000-4000-8000-000000000003'";
    for(let i=0;i<=25;i++)assert.equal((await query(save(id,i))).state,'saved');
    assert.equal((await query('select count(*) n from udf_draft_versions')).n,25);
    await db.exec(`insert into udf_drafts(id,owner,bureau,name,content) select gen_random_uuid(),${owner},${bureau},'Test','{}' from generate_series(1,498)`);
    assert.equal((await query(save('gen_random_uuid()',0))).state,'saved');
    assert.equal((await query(save('gen_random_uuid()',0))).state,'full');
    console.log('PASS 500/501 drafts and 25 preserved versions');
    await db.exec('begin');
    await db.exec(`insert into udf_library select ${owner},'{}' from generate_series(1,500)`);
    await assert.rejects(db.exec(`insert into udf_library values(${owner},'{}')`),{code:'U1002'});
    await db.exec('rollback');
    console.log('PASS 500/501 library');
    await db.exec(`insert into udf_local.images values(${owner},'abc');
      insert into udf_local.versions select ${owner},repeat('a',1000000)::bytea from generate_series(1,99);
      insert into udf_local.drafts values(${owner},repeat('b',999997)::bytea);
      insert into udf_local.drafts values(gen_random_uuid(),'other');`);
    await db.exec('begin');
    assert.equal((await query(save(id,26))).state,'saved');
    await assert.rejects(db.exec("update udf_local.drafts set body=body || 'x'::bytea where owner="+owner),{code:'U1001'});
    await db.exec('rollback');
    assert.equal((await query('select revision from udf_drafts where id='+id)).revision,26);
    assert.equal((await query('select count(*) n from udf_draft_versions')).n,25);
    assert.equal((await query('select octet_length(body) n from udf_local.drafts where owner='+owner)).n,999997);
    await assert.rejects(db.exec(`insert into udf_letterheads(owner,bureau,letterhead) values(${owner},${bureau},'{}')`),{code:'U1001'});
    await assert.rejects(db.exec(`insert into udf_library values(${owner},'{}')`),{code:'U1001'});
    console.log('PASS 100 MB, +1 byte rollback, history, isolation, image, letterhead and library');
    // Exercise both shared-capacity thresholds without filling the local disk.
    const definition=(await query("select pg_get_functiondef('udf_local.check_capacity()'::regprocedure) src")).src;

    for (const n of [349999999,350000000,449999999,450000000]) {
      await db.exec(definition.replace('pg_database_size(current_database())',String(n)));
      const write=db.exec("insert into udf_local.drafts values(gen_random_uuid(),'x')",{onNotice:notice=>warnings.push(notice.message)});
      if(n>=450000000) await assert.rejects(write,{code:'U1003'});
      else await write;
    }
    assert.equal(warnings.filter(m=>m.includes('UDF:')).length,2);
    console.log('PASS shared capacity 70% warning and 90% stop');
  } finally { await db.close(); }
}
main().catch(e=>{console.error(e.message,e.code);process.exitCode=1;});
