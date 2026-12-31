-- Paketli UDF şeması kurulduktan sonra uygulanır. Eski kayıtları değiştirmez.
-- Mevcut RPC'nin izinlerini koru. Beklenmeyen bir sürüm varsa dur.
do $$
declare
  src text := pg_get_functiondef('public.udf_save_draft(uuid,uuid,uuid,text,jsonb,int,boolean)'::regprocedure);
begin
  if position('where owner = p_owner and bureau = p_bureau) >= 200' in src)=0 then
    raise exception 'Beklenmeyen taslak kayıt işlevi';
  end if;
  src := replace(src,'where owner = p_owner and bureau = p_bureau) >= 200','where owner = p_owner) >= 500');
  -- Geçmiş sürümler kullanıcı kotasına dahildir, otomatik budama yapılmaz.
  src := regexp_replace(src,'delete from public.udf_draft_versions where draft = p_id and id not in [^;]+;', '');
  if src ilike '%delete from%' then raise exception 'Beklenmeyen silme kuralı'; end if;
  execute src;
end $$;

create function udf_local.check_capacity() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  used_bytes bigint;
  db_bytes bigint;
begin
  perform pg_advisory_xact_lock(hashtextextended('udf:' || new.owner::text, 0));
  if tg_table_name='udf_library' and tg_op='INSERT' and
    (select count(*) from public.udf_library where owner=new.owner)>500 then
    raise exception using errcode='U1002', message='UDF library quota';
  end if;
  -- Aynı görsel yalnız bir kez sayılır. Çöp ve geçmiş dahil, MB = 1.000.000 bayt.
  select
    coalesce((select sum(octet_length(body)) from udf_local.drafts where owner=new.owner),0) +
    coalesce((select sum(octet_length(body)) from udf_local.versions where owner=new.owner),0) +
    coalesce((select sum(octet_length(bytes)) from udf_local.images where owner=new.owner),0) +
    coalesce((select sum(pg_column_size(content)) from public.udf_library where owner=new.owner),0) +
    coalesce((select sum(pg_column_size(letterhead)) from public.udf_letterheads where owner=new.owner),0)
    into used_bytes;
  if used_bytes>100000000 then
    raise exception using errcode='U1001', message='UDF storage quota';
  end if;
  db_bytes := pg_database_size(current_database());
  if db_bytes>=450000000 then
    raise exception using errcode='U1003', message='UDF database capacity';
  elsif db_bytes>=350000000 then
    raise warning 'UDF: veritabanı doluluğu en az %%70';
  end if;
  return null;
end $$;
revoke all on function udf_local.check_capacity() from public;
-- Son paket yazıldığında görseller ve geçmiş sürümler aynı işlemde hazırdır.
create trigger udf_capacity after insert or update of body on udf_local.drafts
  for each row execute function udf_local.check_capacity();
create trigger udf_capacity after insert or update of content on public.udf_library
  for each row execute function udf_local.check_capacity();
create trigger udf_capacity after insert or update of letterhead on public.udf_letterheads
  for each row execute function udf_local.check_capacity();
