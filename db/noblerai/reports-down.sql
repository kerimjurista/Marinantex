revoke all on public.lex_issue_reports from authenticated,service_role;
drop policy if exists report_admin on public.lex_issue_reports;
