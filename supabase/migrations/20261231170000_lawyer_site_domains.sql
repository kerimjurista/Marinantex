-- Avukatın sitesine bağladığı kendi av.tr adresi. Yalnızca sunucu okur ve yazar.
-- Yalnızca yeni tablo ekler, var olan tablo ve kayıtlara dokunmaz.
create table if not exists public.lawyer_site_domains (
  id uuid primary key default gen_random_uuid(),
  -- Boşsa adres kaldırılmış veya hesap silinmiştir: site o anda kapanır, barındırma kaydı günlük işte silinir.
  owner uuid unique references auth.users(id) on delete set null,
  name text not null check (name ~ '^[a-z0-9][a-z0-9-]{0,61}[a-z0-9]\.av\.tr$'),
  -- Avukatın adresin ayarlarına yazdığı kod. Adresin gerçekten onda olduğunu gösterir.
  token text not null check (token ~ '^[0-9a-f]{32}$'),
  proved_at timestamptz,
  -- Adres şu an siteyi açıyor; kapanırsa ziyaretçi lexlieu.com adresinde kalır.
  live boolean not null default false,
  -- İlk açıldığı an.
  live_at timestamptz,
  checked_at timestamptz,
  created_at timestamptz not null default now()
);
-- Aynı adresi iki hesap yazabilir ama yalnız sahibi olduğunu gösteren kullanabilir.
create unique index if not exists lawyer_site_domains_proved_idx on public.lawyer_site_domains (name) where proved_at is not null;
create index if not exists lawyer_site_domains_name_idx on public.lawyer_site_domains (name);
alter table public.lawyer_site_domains enable row level security;
revoke all on public.lawyer_site_domains from public, anon, authenticated;
grant select, insert, update, delete on public.lawyer_site_domains to service_role;
notify pgrst, 'reload schema';
