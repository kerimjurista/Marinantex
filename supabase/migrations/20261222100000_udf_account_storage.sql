-- UDF Editörü: taslaklar, sürümleri ve büro anteti. Yalnızca sunucu yazar; tarayıcıdan doğrudan erişim yoktur.
-- Yalnızca yeni nesne ekler, var olan tablo ve verilere dokunmaz.
create table public.udf_drafts (
  id uuid primary key,
  owner uuid not null references auth.users(id) on delete cascade,
  bureau uuid not null references public.bureaus(id) on delete cascade,
  name text not null check (length(name) between 1 and 160),
  content jsonb not null check (jsonb_typeof(content) = 'object'),
  revision int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index udf_drafts_list on public.udf_drafts(owner, bureau, updated_at desc);

create table public.udf_draft_versions (
  id uuid primary key default gen_random_uuid(),
  draft uuid not null references public.udf_drafts(id) on delete cascade,
  name text not null,
  content jsonb not null,
  -- Bu içeriğin taslakta son kaydedildiği an.
  saved_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index udf_draft_versions_list on public.udf_draft_versions(draft, created_at desc);

create table public.udf_letterheads (
  owner uuid not null references auth.users(id) on delete cascade,
  bureau uuid not null references public.bureaus(id) on delete cascade,
  letterhead jsonb not null check (jsonb_typeof(letterhead) = 'object'),
  updated_at timestamptz not null default now(),
  primary key (owner, bureau)
);

do $$
declare t text;
begin
  foreach t in array array['udf_drafts', 'udf_draft_versions', 'udf_letterheads'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;

-- Taslağı kaydeder. Başka bir sekmede değiştiyse üzerine yazmaz. Eski içeriği en çok
-- on dakikada bir (keep ise her zaman) sürüm olarak ayırır, son yirmi sürümü tutar.
create function public.udf_save_draft(
  p_id uuid, p_owner uuid, p_bureau uuid, p_name text, p_content jsonb, p_revision int, p_keep boolean
) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  current public.udf_drafts;
  saved public.udf_drafts;
begin
  -- Aynı kullanıcının kayıtları sırayla işlenir; sınır ve ilk kayıt yarışmaz.
  perform pg_advisory_xact_lock(hashtextextended('udf:' || p_owner::text, 0));
  select * into current from public.udf_drafts where id = p_id;
  if not found then
    -- Silinmiş bir taslak, açık kalan sekmeden kendiliğinden geri gelmesin.
    if p_revision > 0 then return jsonb_build_object('state', 'missing'); end if;
    if (select count(*) from public.udf_drafts where owner = p_owner and bureau = p_bureau) >= 200 then
      return jsonb_build_object('state', 'full');
    end if;
    insert into public.udf_drafts(id, owner, bureau, name, content)
      values (p_id, p_owner, p_bureau, p_name, p_content) returning * into saved;
    return jsonb_build_object('state', 'saved', 'revision', saved.revision, 'updatedAt', saved.updated_at);
  end if;
  if current.owner <> p_owner or current.bureau <> p_bureau then return jsonb_build_object('state', 'missing'); end if;
  if current.name = p_name and current.content = p_content then
    return jsonb_build_object('state', 'saved', 'revision', current.revision, 'updatedAt', current.updated_at);
  end if;
  if current.revision <> p_revision then return jsonb_build_object('state', 'conflict'); end if;
  if current.content <> p_content and (p_keep or not exists (
    select from public.udf_draft_versions where draft = p_id and created_at > now() - interval '10 minutes'
  )) then
    insert into public.udf_draft_versions(draft, name, content, saved_at)
      values (p_id, current.name, current.content, current.updated_at);
    delete from public.udf_draft_versions where draft = p_id and id not in (
      select id from public.udf_draft_versions where draft = p_id order by created_at desc, id limit 20
    );
  end if;
  update public.udf_drafts set name = p_name, content = p_content, revision = revision + 1, updated_at = now()
    where id = p_id returning * into saved;
  return jsonb_build_object('state', 'saved', 'revision', saved.revision, 'updatedAt', saved.updated_at);
end $$;
revoke execute on function public.udf_save_draft(uuid, uuid, uuid, text, jsonb, int, boolean) from public, anon, authenticated;
grant execute on function public.udf_save_draft(uuid, uuid, uuid, text, jsonb, int, boolean) to service_role;
notify pgrst, 'reload schema';
