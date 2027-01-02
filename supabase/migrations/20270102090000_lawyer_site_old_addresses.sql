-- Avukat sitesinin önceki lexlieu.com adresleri: kartvizitteki ve arama sonucundaki eski adres yenisine yönlenir.
-- Eski adres başkasına verilmez. Yalnızca yeni tablo ekler, var olan tablo ve kayıtlara dokunmaz.
create table if not exists public.lawyer_site_old_addresses (
  address text primary key check (address ~ '^[a-z0-9]([a-z0-9-]{1,61})[a-z0-9]$'),
  owner uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists lawyer_site_old_addresses_owner_idx on public.lawyer_site_old_addresses (owner);
alter table public.lawyer_site_old_addresses enable row level security;
revoke all on public.lawyer_site_old_addresses from public, anon, authenticated;
grant select, insert, update, delete on public.lawyer_site_old_addresses to service_role;
notify pgrst, 'reload schema';
