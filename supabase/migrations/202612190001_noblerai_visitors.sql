create table public.noblerai_meter (
 fingerprint text primary key check(length(fingerprint)=64),
 used smallint not null default 0 check(used between 0 and 3),
 lease uuid, expires timestamptz
);
alter table public.noblerai_meter enable row level security;
revoke all on public.noblerai_meter from public,anon,authenticated;
grant select,insert,update on public.noblerai_meter to service_role;

create function public.noblerai_slot(f text, ticket uuid, op text) returns int
language plpgsql security invoker set search_path='' as $$
declare n int;
begin
 if op='take' then
   insert into public.noblerai_meter(fingerprint) values(f) on conflict do nothing;
   update public.noblerai_meter set lease=ticket,expires=now()+interval '100 seconds'
     where fingerprint=f and used<3 and (lease is null or expires<now()) returning used into n;
 elsif op in ('done','release') then
   update public.noblerai_meter set lease=null,expires=null,used=used+case when op='done' then 1 else 0 end
     where fingerprint=f and lease=ticket returning used into n;
 end if;
 return coalesce(n,-1);
end $$;
revoke execute on function public.noblerai_slot(text,uuid,text) from public,anon,authenticated;
grant execute on function public.noblerai_slot(text,uuid,text) to service_role;

-- Personal accounts have no office membership. Keep their records separate.
create table public.hai_personal_threads (like public.hai_threads including all, foreign key(owner) references auth.users on delete cascade, check(owner=bureau));
create table public.hai_personal_turns (like public.hai_turns including all, foreign key(thread,owner,bureau) references public.hai_personal_threads(id,owner,bureau) on delete cascade);
create table public.hai_personal_documents (like public.hai_documents including all, foreign key(thread,owner,bureau) references public.hai_personal_threads(id,owner,bureau) on delete cascade);
alter table public.hai_personal_threads enable row level security;
alter table public.hai_personal_turns enable row level security;
alter table public.hai_personal_documents enable row level security;
revoke all on public.hai_personal_threads, public.hai_personal_turns, public.hai_personal_documents from public,anon,authenticated;
grant select,insert,update,delete on public.hai_personal_threads, public.hai_personal_turns, public.hai_personal_documents to service_role;
create function public.hai_personal_finish(payload jsonb) returns void language plpgsql security invoker set search_path='' as $$
declare
 who uuid:=(payload->>'owner')::uuid; org uuid:=(payload->>'bureau')::uuid;
 tid uuid:=(payload->>'thread')::uuid; rid uuid:=(payload->>'id')::uuid;
begin
 update public.hai_usage set state=payload->>'state',provider=payload->>'provider',model=payload->>'model',
 tokens_in=(payload->>'tokens_in')::int,tokens_out=(payload->>'tokens_out')::int,first_ms=(payload->>'first_ms')::int,elapsed_ms=(payload->>'elapsed_ms')::int,
 fallbacks=(payload->>'fallbacks')::int,reason=payload->>'reason' where id=rid and owner=who and state='active';
 if not found then raise exception 'Invalid reservation';end if;
 if payload->>'state' in ('done','partial') then
 if (payload->>'fresh')::boolean then
 insert into public.hai_personal_threads(id,owner,bureau,title) values(tid,who,org,left(payload->>'question',68));
 else
 update public.hai_personal_threads set updated_at=now() where id=tid and owner=who and bureau=org;
 if not found then raise exception 'Missing conversation';end if;
 end if;
 insert into public.hai_personal_turns(id,thread,owner,bureau,question,answer,mode,state,provider,model,sources)
 values(rid,tid,who,org,payload->>'question',payload->>'answer',payload->>'mode',payload->>'state',payload->>'provider',payload->>'model',coalesce(payload->'sources','[]'));
 if payload->>'document' is not null then
 insert into public.hai_personal_documents(id,thread,owner,bureau,name,content) values(rid,tid,who,org,payload->'document'->>'name',payload->'document'->>'content');
 end if;
 end if;
end $$;
revoke execute on function public.hai_personal_finish(jsonb) from public,anon,authenticated;
grant execute on function public.hai_personal_finish(jsonb) to service_role;
notify pgrst,'reload schema';
