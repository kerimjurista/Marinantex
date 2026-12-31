-- Avukatın web sitesi: taslak, kaydedilen sürümler ve site fotoğrafları.
-- Yalnızca sunucu okur ve yazar; hesap silinince kayıtlar da silinir.
-- Yalnızca yeni tablo ekler, var olan tablo ve kayıtlara dokunmaz.
create table if not exists public.lawyer_sites (
  owner uuid primary key references auth.users(id) on delete cascade,
  draft jsonb not null check (jsonb_typeof(draft) = 'object' and pg_column_size(draft) <= 65536),
  -- Her kayıtta artar; eski bir sekme yeni taslağın üzerine yazamaz.
  revision integer not null default 1,
  -- Taslağı en son yazan sekme.
  editor uuid not null,
  published uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.lawyer_site_versions (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references public.lawyer_sites(owner) on delete cascade,
  site jsonb not null check (jsonb_typeof(site) = 'object' and pg_column_size(site) <= 65536),
  created_at timestamptz not null default now(),
  unique (owner, id)
);
create index if not exists lawyer_site_versions_owner_idx on public.lawyer_site_versions (owner, created_at desc);
-- Yayındaki sürüm başkasının sürümü olamaz; kullanılan sürüm silinemez.
alter table public.lawyer_sites drop constraint if exists lawyer_sites_published_fkey;
alter table public.lawyer_sites add constraint lawyer_sites_published_fkey
  foreign key (owner, published) references public.lawyer_site_versions (owner, id) deferrable initially deferred;

create table if not exists public.lawyer_site_photos (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users(id) on delete cascade,
  -- Tarayıcıda küçültülmüş JPEG, base64.
  image text not null check (length(image) between 100 and 280000),
  created_at timestamptz not null default now()
);
create index if not exists lawyer_site_photos_owner_idx on public.lawyer_site_photos (owner);

do $$
declare t text;
begin
  foreach t in array array['lawyer_sites', 'lawyer_site_versions', 'lawyer_site_photos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;
notify pgrst, 'reload schema';
