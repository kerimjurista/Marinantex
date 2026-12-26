-- Dosyanın dilekçede kullanılan isteğe bağlı bilgileri: mahkeme, esas no, adresler ve karşı taraf.
-- Yalnızca sunucu okur ve yazar; müvekkil hesabı karşı tarafın bilgilerini göremez. Dosya silinince kayıt da silinir.
-- Yalnızca yeni tablo ekler, var olan tablo ve kayıtlara dokunmaz.
create table if not exists public.case_petition_details (
  case_id uuid primary key references public.cases(id) on delete cascade,
  details jsonb not null default '{}'::jsonb
    check (jsonb_typeof(details) = 'object' and pg_column_size(details) <= 8192),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);
create index if not exists case_petition_details_updated_by_idx on public.case_petition_details (updated_by);
alter table public.case_petition_details enable row level security;
revoke all on public.case_petition_details from public, anon, authenticated;
grant select, insert, update, delete on public.case_petition_details to service_role;
notify pgrst, 'reload schema';
