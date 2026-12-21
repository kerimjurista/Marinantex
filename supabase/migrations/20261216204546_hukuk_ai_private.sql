-- Private to the Hukuk AI page. Service-only writes, no browser RPC.
create table public.hai_threads (
 id uuid primary key, owner uuid not null references auth.users(id) on delete cascade,
 bureau uuid not null references public.bureaus(id) on delete cascade,
 title text not null check(length(title) between 1 and 120), pinned boolean not null default false,
 archived boolean not null default false, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(id,owner,bureau)
);
create index hai_history on public.hai_threads(owner,bureau,updated_at desc);
create table public.hai_turns (
 id uuid primary key, thread uuid not null, owner uuid not null, bureau uuid not null,
 question text not null, answer text not null, mode text not null, state text not null,
 provider text, model text, feedback smallint check(feedback in (-1,0,1)), sources jsonb not null default '[]',
 created_at timestamptz not null default now(),
 foreign key(thread,owner,bureau) references public.hai_threads(id,owner,bureau) on delete cascade
);
create index hai_turns_order on public.hai_turns(thread,created_at);
create table public.hai_documents (
 id uuid primary key, thread uuid not null, owner uuid not null, bureau uuid not null,
 name text not null, content text not null check(length(content)<=100000), created_at timestamptz not null default now(),
 foreign key(thread,owner,bureau) references public.hai_threads(id,owner,bureau) on delete cascade
);
create index hai_docs on public.hai_documents(thread);
create table public.hai_usage (
 id uuid primary key, owner uuid not null references auth.users(id) on delete cascade,
 started timestamptz not null default clock_timestamp(), day date not null default (now() at time zone 'Europe/Istanbul')::date,
 state text not null default 'active', provider text, model text, tokens_in int, tokens_out int,
 first_ms int, elapsed_ms int, fallbacks int, reason text
);
create index hai_usage_rate on public.hai_usage(owner,started desc);
create index hai_usage_day on public.hai_usage(day,state);
create table public.hai_health (
 provider text primary key, enabled boolean not null default true, cooldown timestamptz, reason text,
 last_ok timestamptz, remaining text, updated_at timestamptz default now()
);
insert into public.hai_health(provider) values ('gemini'),('cloudflare'),('groq');
create table public.hai_limits (id int primary key check(id=1),daily int check(daily between 1 and 1000),rpm int check(rpm between 1 and 60));
insert into public.hai_limits values(1,null,null);
do $$
declare t text;
begin
 foreach t in array array['hai_threads','hai_turns','hai_documents','hai_usage','hai_health','hai_limits'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated',t);
 execute format('grant select,insert,update,delete on public.%I to service_role',t);
 end loop;
end $$;
-- Without a policy, RLS denies all direct browser access. Server checks the verified owner and current bureau.
create function public.hai_reserve(who uuid, rid uuid, daily_limit int,rpm_limit int) returns text
language plpgsql security invoker set search_path='' as $$
begin
 perform pg_advisory_xact_lock(hashtextextended(who::text,0));
 if exists(select from public.hai_usage where id=rid) then return 'duplicate'; end if;
 update public.hai_usage set state='expired' where owner=who and state='active' and started<now()-interval '90 seconds';
 if exists(select from public.hai_usage where owner=who and state='active') then return 'busy'; end if;
 if (select count(*) from public.hai_usage where owner=who and started>now()-interval '1 minute')>=rpm_limit then return 'rate';end if;
 if (select count(*) from public.hai_usage where owner=who and day=(now() at time zone 'Europe/Istanbul')::date and state='done')>=daily_limit then return 'daily';end if;
 insert into public.hai_usage(id,owner) values(rid,who);return 'ok';
end $$;
create function public.hai_finish(payload jsonb) returns void language plpgsql security invoker set search_path='' as $$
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
 insert into public.hai_threads(id,owner,bureau,title) values(tid,who,org,left(payload->>'question',68));
 else
 update public.hai_threads set updated_at=now() where id=tid and owner=who and bureau=org;
 if not found then raise exception 'Missing conversation';end if;
 end if;
 insert into public.hai_turns(id,thread,owner,bureau,question,answer,mode,state,provider,model,sources)
 values(rid,tid,who,org,payload->>'question',payload->>'answer',payload->>'mode',payload->>'state',payload->>'provider',payload->>'model',coalesce(payload->'sources','[]'));
 if payload->>'document' is not null then
 insert into public.hai_documents(id,thread,owner,bureau,name,content) values(rid,tid,who,org,payload->'document'->>'name',payload->'document'->>'content');
 end if;
 end if;
end $$;
revoke execute on function public.hai_reserve(uuid,uuid,int,int), public.hai_finish(jsonb) from public,authenticated,anon;
grant execute on function public.hai_reserve(uuid,uuid,int,int), public.hai_finish(jsonb) to service_role;
