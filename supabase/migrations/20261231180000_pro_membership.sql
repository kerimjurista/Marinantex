-- Pro üyelik: hak süresi, ödeme girişimleri, alınan ödemeler ve iadeler. Yalnızca sunucu okur ve yazar.
-- Kart bilgisi hiçbir tabloda yoktur, ödeme hizmetinde kalır. Var olan tablo ve kayıtlara dokunmaz.
create table if not exists public.pro_members (
  id uuid primary key default gen_random_uuid(),
  -- Hesap silinince boşalır; günlük iş aboneliği ödeme hizmetinde de bitirir.
  owner uuid unique references auth.users(id) on delete set null,
  plan text check (plan in ('aylik', 'yillik')),
  status text check (status in ('aktif', 'iptal', 'odenmedi')),
  -- Ödeme hizmetindeki abonelik ve müşteri numarası.
  subscription text unique,
  customer text,
  paid_until timestamptz,
  -- Ödemesi alınamayan dönemin numarası; kart yenilenince bununla yeniden denenir.
  failed_order text,
  cancelled_at timestamptz,
  -- Dönem bitmeden kapatıldıysa o an; ödeme hizmetinden okunan süre bunu geri açmaz.
  ended_at timestamptz,
  -- Yöneticinin ücretsiz verdiği süre.
  gift_until timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists public.pro_checkouts (
  id uuid primary key,
  owner uuid references auth.users(id) on delete set null,
  kind text not null check (kind in ('satin', 'kart')),
  plan text not null check (plan in ('aylik', 'yillik')),
  amount numeric(10,2) not null check (amount > 0),
  token text not null unique,
  -- Ödeme hizmetinin formu; işlem sonuçlanınca silinir.
  form text,
  -- Fatura bilgisi ve alıcının onayladığı sözleşme metni.
  billing jsonb,
  terms text,
  created_at timestamptz not null default now(),
  settled_at timestamptz,
  result text check (result in ('tamam', 'hata', 'cift'))
);
create index if not exists pro_checkouts_owner_idx on public.pro_checkouts (owner, created_at desc);
create table if not exists public.pro_payments (
  id uuid primary key default gen_random_uuid(),
  owner uuid references auth.users(id) on delete set null,
  subscription text not null,
  -- Aynı dönem iki kez yazılamaz.
  order_ref text not null unique,
  plan text not null check (plan in ('aylik', 'yillik')),
  amount numeric(10,2) not null check (amount >= 0),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  billing jsonb,
  -- Faturası kesildi.
  invoiced_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists pro_payments_owner_idx on public.pro_payments (owner, starts_at desc);
create table if not exists public.pro_refunds (
  id uuid primary key default gen_random_uuid(),
  owner uuid references auth.users(id) on delete set null,
  -- Bir abonelik için tek iade kaydı açılır.
  subscription text not null unique,
  amount numeric(10,2) not null check (amount > 0),
  reason text not null check (reason in ('hemen', 'cift')),
  billing jsonb,
  asked_at timestamptz not null default now(),
  done_at timestamptz
);
do $$
declare t text;
begin
  foreach t in array array['pro_members', 'pro_checkouts', 'pro_payments', 'pro_refunds'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;
notify pgrst, 'reload schema';
