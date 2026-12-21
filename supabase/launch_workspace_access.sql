-- A Google identity alone must not grant office privileges.
create schema lexlieu_access;
revoke all on schema lexlieu_access from public;
grant usage on schema lexlieu_access to authenticated;

create function lexlieu_access.has_profile() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists(select 1 from public.profiles where id = auth.uid()) $$;
revoke all on function lexlieu_access.has_profile() from public;
grant execute on function lexlieu_access.has_profile() to authenticated;
alter policy profiles_select_public_social on public.profiles to authenticated
  using ((select lexlieu_access.has_profile()));

create function lexlieu_access.validate_profile() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.role() = 'authenticated' then
    if tg_op = 'UPDATE' then
      if new.role is distinct from old.role or new.bureau_id is distinct from old.bureau_id then
        raise exception 'Office membership requires administrative approval';
      end if;
    elsif new.bureau_id is not null or not exists (
      select 1 from auth.users u join public.user_invites i on lower(i.email)=lower(u.email)
      where u.id=auth.uid() and u.id=new.id and u.email_confirmed_at is not null
      and i.target_role=new.role and i.expires_at>now()
      and (i.accepted_at is null or i.accepted_by=u.id)
      and (i.accepted_by is null or i.accepted_by=u.id)
    ) then
      raise exception 'A verified invitation is required';
    end if;
  end if;
  return new;
end
$$;
revoke all on function lexlieu_access.validate_profile() from public;
create trigger validate_workspace_membership before insert or update of role,bureau_id
on public.profiles for each row execute function lexlieu_access.validate_profile();

-- Keep individual lawyer/client policies for legacy cases. A null bureau is not a shared office.
alter policy cases_bureau_isolation on public.cases
  using (bureau_id = (select bureau_id from public.profiles where id=auth.uid()) and public.is_internal_user())
  with check (bureau_id = (select bureau_id from public.profiles where id=auth.uid()) and public.is_internal_user());
alter policy documents_bureau_isolation on public.documents
  using (bureau_id = (select bureau_id from public.profiles where id=auth.uid()) and public.is_internal_user())
  with check (bureau_id = (select bureau_id from public.profiles where id=auth.uid()) and public.is_internal_user());

create policy launch_invite_scope on public.user_invites as restrictive for all to authenticated
  using (invited_by=auth.uid()) with check (invited_by=auth.uid());
create policy launch_case_link_scope on public.case_clients as restrictive for all to authenticated
  using (exists(select 1 from public.cases c where c.id=case_id));
create policy launch_client_scope on public.clients as restrictive for all to authenticated
  using (profile_id=auth.uid() or created_by=auth.uid()
    or exists(select 1 from public.profiles actor join public.profiles peer on peer.bureau_id=actor.bureau_id
              where actor.id=auth.uid() and peer.id in (clients.created_by,clients.profile_id))
    or exists(select 1 from public.case_clients cc where cc.client_id=clients.id and cc.deleted_at is null));
create policy launch_document_scope on public.case_documents as restrictive for all to authenticated
  using (exists(select 1 from public.cases c where c.id=case_id));
create policy launch_event_scope on public.case_timeline_events as restrictive for all to authenticated
  using (exists(select 1 from public.cases c where c.id=case_id));
create policy launch_summary_scope on public.ai_case_summaries as restrictive for all to authenticated
  using (exists(select 1 from public.cases c where c.id=case_id));
