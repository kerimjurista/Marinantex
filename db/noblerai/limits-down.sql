-- Roll back execution privileges without deleting counters.
revoke execute on function public.noblerai_check(text,text,integer,integer,bigint,integer) from service_role;
revoke all on public.noblerai_windows from service_role;
