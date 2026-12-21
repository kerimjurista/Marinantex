begin;
create table if not exists public.lex_issue_reports (
 id uuid primary key default gen_random_uuid(),owner uuid not null references auth.users(id),
 category text not null,description text not null check(length(description) between 8 and 1200),
 page text not null,screenshot text check(length(screenshot)<=350000),created_at timestamptz not null default now()
);
alter table public.lex_issue_reports enable row level security;
revoke all on public.lex_issue_reports from public,anon,authenticated;
grant select,insert on public.lex_issue_reports to service_role;
grant select on public.lex_issue_reports to authenticated;
drop policy if exists report_admin on public.lex_issue_reports;
create policy report_admin on public.lex_issue_reports for select to authenticated using ((select auth.jwt())->'app_metadata'->>'lexlieu_admin'='true');
commit;
