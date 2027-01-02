-- Avukat sitesindeki yazılar ve görselleri. Yalnızca sunucu okur ve yazar; hesap silinince kayıtlar da silinir.
-- 20261231140000_lawyer_sites.sql dosyasından sonra çalışır. Yalnızca yeni tablo ekler.
create table if not exists public.lawyer_site_posts (
  id uuid primary key,
  owner uuid not null references auth.users(id) on delete cascade,
  -- Adres ilk yayında başlıktan üretilir ve sonra değişmez; paylaşılmış bağlantılar çalışmaya devam eder.
  slug text check (slug ~ '^[a-z0-9]([a-z0-9-]{0,88}[a-z0-9])?$'),
  draft jsonb not null check (jsonb_typeof(draft) = 'object' and pg_column_size(draft) <= 16384),
  draft_body jsonb not null check (jsonb_typeof(draft_body) = 'object' and pg_column_size(draft_body) <= 1048576),
  -- Her kayıtta artar; eski bir sekme yeni taslağın üzerine yazamaz.
  revision integer not null default 1,
  editor uuid not null,
  -- Yayındaki kopya. Taslak değişse de avukat yeniden yayınlayana kadar aynı kalır.
  live jsonb check (live is null or (jsonb_typeof(live) = 'object' and pg_column_size(live) <= 16384)),
  live_body jsonb check (live_body is null or (jsonb_typeof(live_body) = 'object' and pg_column_size(live_body) <= 1048576)),
  live_text text check (length(live_text) <= 1000000),
  -- Ziyaretçi yazıyı bu günden önce göremez.
  live_date date,
  live_revision integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner, slug),
  unique (owner, id),
  check ((live is null) = (live_date is null) and (live is null) = (live_body is null) and (live is null or slug is not null))
);
create index if not exists lawyer_site_posts_live_idx on public.lawyer_site_posts (owner, live_date desc) where live_date is not null;

create table if not exists public.lawyer_site_post_images (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null,
  post uuid not null,
  -- Tarayıcıda küçültülmüş JPEG, base64.
  image text not null check (length(image) between 100 and 560000),
  created_at timestamptz not null default now(),
  foreign key (owner, post) references public.lawyer_site_posts (owner, id) on delete cascade
);
create index if not exists lawyer_site_post_images_post_idx on public.lawyer_site_post_images (owner, post);

do $$
declare t text;
begin
  foreach t in array array['lawyer_site_posts', 'lawyer_site_post_images'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;
notify pgrst, 'reload schema';
