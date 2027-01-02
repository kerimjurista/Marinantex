-- Ziyaretçinin avukatın sitesindeki formla yazdığı mesajlar. Yalnızca sunucu okur ve yazar; mesajı yalnız sitenin sahibi görür.
-- Var olan tablo ve kayıtlara dokunmaz, yalnız site fotoğrafının boyut sınırını büyütür.
create table if not exists public.lawyer_site_messages (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users(id) on delete cascade,
  name text not null check (length(name) between 2 and 90),
  email text check (length(email) between 6 and 120),
  phone text check (length(phone) between 7 and 30),
  message text not null check (length(message) between 10 and 2000),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  check (email is not null or phone is not null)
);
create index if not exists lawyer_site_messages_owner_idx on public.lawyer_site_messages (owner, created_at desc);
alter table public.lawyer_site_messages enable row level security;
revoke all on public.lawyer_site_messages from public, anon, authenticated;
grant select, insert, update, delete on public.lawyer_site_messages to service_role;

-- Tasarımın girişinde duran geniş fotoğraf, portreden büyüktür.
alter table public.lawyer_site_photos drop constraint if exists lawyer_site_photos_image_check;
alter table public.lawyer_site_photos add constraint lawyer_site_photos_image_check check (length(image) between 100 and 540000);
notify pgrst, 'reload schema';
