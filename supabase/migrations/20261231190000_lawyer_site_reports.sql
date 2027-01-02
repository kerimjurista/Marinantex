-- Ziyaretçinin bir avukat sitesi hakkında Lexlieu'ye yaptığı bildirimler. Yalnızca sunucu okur ve yazar.
-- Var olan tablo ve kayıtlara dokunmaz.
create table if not exists public.lawyer_site_reports (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users(id) on delete cascade,
  -- Bildirim anındaki adres; avukat adresini değiştirse de hangi siteye yapıldığı bellidir.
  address text not null check (length(address) <= 200),
  reason text not null check (reason in ('hak', 'kimlik', 'yanlis', 'diger')),
  message text not null check (length(message) between 10 and 2000),
  email text check (length(email) between 6 and 120),
  created_at timestamptz not null default now(),
  closed_at timestamptz,
  closed_by uuid references auth.users(id) on delete set null
);
create index if not exists lawyer_site_reports_open_idx on public.lawyer_site_reports (created_at) where closed_at is null;
create index if not exists lawyer_site_reports_owner_idx on public.lawyer_site_reports (owner);
alter table public.lawyer_site_reports enable row level security;
revoke all on public.lawyer_site_reports from public, anon, authenticated;
grant select, insert, update, delete on public.lawyer_site_reports to service_role;
notify pgrst, 'reload schema';
