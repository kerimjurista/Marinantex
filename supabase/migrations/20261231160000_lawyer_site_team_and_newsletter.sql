-- Avukat sitesinde ekip ve e-bülten. Yalnızca sunucu okur ve yazar; hesap silinince kayıtlar da silinir.
-- 20261231150000_lawyer_site_posts.sql dosyasından sonra çalışır. Yalnızca yeni tablo ekler.
create table if not exists public.lawyer_site_team (
  id uuid primary key default gen_random_uuid(),
  -- Sitenin sahibi.
  owner uuid not null references auth.users(id) on delete cascade,
  member uuid not null references auth.users(id) on delete cascade,
  position integer not null default 0,
  -- Üyenin kendisinin yazıp onayladığı bilgiler. Boşsa onay yoktur ve sitede hiçbir şey görünmez.
  card jsonb check (card is null or (jsonb_typeof(card) = 'object' and pg_column_size(card) <= 32768)),
  -- Her onayda değişir; site sahibi yalnız gördüğü hâli yayınlayabilir.
  card_id uuid,
  photo uuid,
  image text check (length(image) between 100 and 280000),
  declined_at timestamptz,
  -- Sitede görünen kopya.
  slug text check (slug ~ '^[a-z0-9]([a-z0-9-]{0,88}[a-z0-9])?$'),
  shown jsonb check (shown is null or (jsonb_typeof(shown) = 'object' and pg_column_size(shown) <= 32768)),
  shown_id uuid,
  shown_photo uuid,
  shown_image text check (length(shown_image) between 100 and 280000),
  created_at timestamptz not null default now(),
  unique (owner, member),
  unique (owner, slug),
  check ((card is null) = (card_id is null)),
  check ((shown is null) = (shown_id is null)),
  -- Üye onayını çekince sitedeki kopya da kalamaz.
  check (shown is null or (card is not null and slug is not null))
);
create index if not exists lawyer_site_team_member_idx on public.lawyer_site_team (member);

create table if not exists public.lawyer_site_subscribers (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users(id) on delete cascade,
  email text not null check (length(email) between 6 and 120 and email = lower(email)),
  lang text not null default 'tr' check (lang in ('tr', 'en')),
  -- Kişinin gördüğü onay metni; onayın kanıtıdır.
  consent text not null check (length(consent) <= 600),
  asked_at timestamptz not null default now(),
  -- Onay e-postasındaki bağlantı. Onaylanınca boşalır.
  confirm uuid unique,
  confirmed_at timestamptz,
  left_at timestamptz,
  -- Her bültendeki çıkış bağlantısı; kişi abone kaldıkça değişmez.
  token uuid not null unique default gen_random_uuid(),
  unique (owner, email)
);
create index if not exists lawyer_site_subscribers_active_idx on public.lawyer_site_subscribers (owner) where confirmed_at is not null and left_at is null;

create table if not exists public.lawyer_site_mailings (
  id uuid primary key,
  owner uuid not null references auth.users(id) on delete cascade,
  lang text not null default 'tr' check (lang in ('tr', 'en')),
  subject text not null check (length(subject) between 3 and 150),
  -- Gönderilen e-postanın değişmeyen kopyası.
  content jsonb not null check (jsonb_typeof(content) = 'object' and pg_column_size(content) <= 65536),
  -- Aynı anda iki sekme göndermesin diye her turda artar.
  round integer not null default 0,
  busy_until timestamptz,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index if not exists lawyer_site_mailings_owner_idx on public.lawyer_site_mailings (owner, created_at desc);
create index if not exists lawyer_site_mailings_open_idx on public.lawyer_site_mailings (created_at) where finished_at is null;

create table if not exists public.lawyer_site_deliveries (
  mailing uuid not null references public.lawyer_site_mailings(id) on delete cascade,
  subscriber uuid not null references public.lawyer_site_subscribers(id) on delete cascade,
  -- Yüzer kişilik gönderim grubu; yarım kalan gönderim aynı grupla yinelenir ve kimseye iki kez gitmez.
  batch integer not null,
  state text not null default 'bekliyor' check (state in ('bekliyor', 'gitti', 'atlandi', 'hata')),
  primary key (mailing, subscriber)
);
create index if not exists lawyer_site_deliveries_batch_idx on public.lawyer_site_deliveries (mailing, state, batch);
create index if not exists lawyer_site_deliveries_subscriber_idx on public.lawyer_site_deliveries (subscriber);

do $$
declare t text;
begin
  foreach t in array array['lawyer_site_team', 'lawyer_site_subscribers', 'lawyer_site_mailings', 'lawyer_site_deliveries'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;
notify pgrst, 'reload schema';
