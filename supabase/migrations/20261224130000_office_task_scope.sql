-- Görevleri yalnızca aynı büronun ekibi okuyabilir.
-- Önceki kural, herhangi bir bürodaki avukat veya asistana bütün büroların görevlerini açıyordu.
-- Yalnızca okuma kuralı ekler; tabloya ve kayıtlara dokunmaz.
drop policy if exists office_tasks_bureau_scope on public.office_tasks;
create policy office_tasks_bureau_scope on public.office_tasks
  as restrictive for select to authenticated
  using (
    created_by = (select auth.uid())
    or assigned_to = (select auth.uid())
    or created_by in (
      select member.id from public.profiles member
      where member.bureau_id = (select me.bureau_id from public.profiles me where me.id = (select auth.uid()))
    )
  );
