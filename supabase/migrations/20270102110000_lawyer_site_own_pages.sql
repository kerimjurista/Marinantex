-- Avukat kendi sayfalarını ve ilanlarını ekleyebildiği için taslak ve sürüm daha uzun olabilir. Var olan kayıtlara dokunmaz.
alter table public.lawyer_sites drop constraint if exists lawyer_sites_draft_check;
alter table public.lawyer_sites add constraint lawyer_sites_draft_check check (jsonb_typeof(draft) = 'object' and pg_column_size(draft) <= 262144);
alter table public.lawyer_site_versions drop constraint if exists lawyer_site_versions_site_check;
alter table public.lawyer_site_versions add constraint lawyer_site_versions_site_check check (jsonb_typeof(site) = 'object' and pg_column_size(site) <= 262144);
