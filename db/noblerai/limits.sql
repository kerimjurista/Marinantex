begin;
create table if not exists public.noblerai_windows(
 scope text not null, period text not null, used bigint not null default 0,
 primary key(scope,period)
);
alter table public.noblerai_windows enable row level security;
revoke all on public.noblerai_windows from public,anon,authenticated;
grant select,insert,update,delete on public.noblerai_windows to service_role;
create or replace function public.noblerai_check(actor text,network text,rpm integer,rpd integer,budget bigint,reserve integer)
returns text language plpgsql security invoker set search_path='' as $$
declare
 t timestamp:=now() at time zone 'Europe/Istanbul';
 minute_key text:=to_char(t,'YYYYMMDDHH24MI');
 day_key text:=to_char(t,'YYYYMMDD');
 month_key text:=to_char(t,'YYYYMM');
 spent bigint;
begin
 if least(rpm,rpd,reserve)<1 or budget<0 then raise exception 'Invalid limits'; end if;
 perform pg_advisory_xact_lock(862149281);
 if exists(select from public.noblerai_windows where scope in(actor,network)
   and ((period=minute_key and used>=rpm) or (period=day_key and used>=rpd))) then return 'rate'; end if;
 select coalesce(max(used),0) into spent from public.noblerai_windows where scope='cost' and period=month_key;
 if budget>0 and spent+reserve>budget then return 'budget'; end if;
 insert into public.noblerai_windows as w(scope,period,used) values
 (actor,minute_key,1),(network,minute_key,1),(actor,day_key,1),(network,day_key,1),('cost',month_key,reserve)
 on conflict(scope,period) do update set used=w.used+excluded.used;
 delete from public.noblerai_windows where period<month_key;
 return case when budget>0 and spent<budget*0.8 and spent+reserve>=budget*0.8 then 'near' else 'ok' end;
end $$;
revoke all on function public.noblerai_check(text,text,integer,integer,bigint,integer) from public,anon,authenticated;
grant execute on function public.noblerai_check(text,text,integer,integer,bigint,integer) to service_role;
commit;
