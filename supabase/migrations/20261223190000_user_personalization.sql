-- Kişiselleştirme: her kullanıcının tercihleri, profil ve kapak fotoğrafı.
-- Yalnızca sunucu okur ve yazar; hesap silinince kayıtlar da silinir.
-- Yalnızca yeni nesne ekler, var olan tablo ve verilere dokunmaz.
create table public.user_personalization (
  owner uuid primary key references auth.users(id) on delete cascade,
  settings jsonb not null default '{}'::jsonb
    check (jsonb_typeof(settings) = 'object' and pg_column_size(settings) <= 16384),
  updated_at timestamptz not null default now()
);

-- Profil ve kapak fotoğrafı ayrı tabloda durur; tercihleri okumak görseli taşımaz.
create table public.user_avatars (
  owner uuid not null references auth.users(id) on delete cascade,
  kind text not null default 'photo' check (kind in ('photo', 'cover')),
  version uuid not null default gen_random_uuid(),
  -- Tarayıcıda küçültülmüş JPEG, base64.
  image text not null check (length(image) between 100 and 280000),
  updated_at timestamptz not null default now(),
  primary key (owner, kind)
);

do $$
declare t text;
begin
  foreach t in array array['user_personalization', 'user_avatars'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;

-- Yalnızca gönderilen alanları değiştirir; iki sekme birbirinin tercihini silmez.
create function public.save_personalization(p_owner uuid, p_patch jsonb) returns jsonb
language sql security invoker set search_path = '' as $$
  insert into public.user_personalization as current (owner, settings)
    values (p_owner, p_patch)
  on conflict (owner) do update
    set settings = current.settings || excluded.settings, updated_at = now()
  returning settings;
$$;
revoke execute on function public.save_personalization(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.save_personalization(uuid, jsonb) to service_role;
notify pgrst, 'reload schema';
