begin;
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create table public.staff_members (
 user_id uuid primary key references auth.users on delete cascade,
 is_admin boolean not null default false
);
create function public.is_staff() returns boolean language sql stable security definer set search_path = '' as $$
 select exists(select 1 from public.staff_members where user_id=auth.uid());
$$;
create function public.is_admin() returns boolean language sql stable security definer set search_path = '' as $$
 select exists(select 1 from public.staff_members where user_id=auth.uid() and is_admin);
$$;
create table public.venue_tables (
 table_no integer primary key check(table_no between 1 and 999),
 code_hash text not null,
 enabled boolean not null default true
);
create table public.table_sessions (
 guest_id uuid primary key references auth.users on delete cascade,
 id uuid not null unique default gen_random_uuid(),
 table_no integer not null references public.venue_tables,
 expires_at timestamptz not null
);
create table public.service_requests (
 id uuid primary key default gen_random_uuid(),
 guest_id uuid references auth.users on delete set null,
 table_no integer not null references public.venue_tables,
 table_session uuid not null,
 kind text not null check(kind in ('service','bill','order_help','clean','help','other')),
 note text not null default '' check(char_length(note)<=240),
 status text not null default 'sent' check(status in ('sent','seen','accepted','done','cancelled')),
 created_at timestamptz not null default now(),
 accepted_at timestamptz,
 closed_at timestamptz,
 accepted_by uuid references auth.users on delete set null
);
create unique index service_one_active_per_table on public.service_requests(table_no)
 where status in ('sent','seen','accepted');
create index service_guest on public.service_requests(guest_id,created_at desc);
create index service_recent_table on public.service_requests(table_no,created_at desc);
create table public.menu_items (
 id uuid primary key default gen_random_uuid(),
 category text not null, name text not null, description text not null default '',
 price_cents integer not null check(price_cents between 0 and 1000000),
 allergens text not null default '', additives text not null default '',
 options text not null default '', image_url text,
 available boolean not null default true
);
create table public.daily_offers (
 offer_date date primary key, name text not null, side text not null default '',
 description text not null default '', drink text not null default '', image_url text,
 price_cents integer not null default 1290 check(price_cents between 0 and 1000000),
 starts time not null default '14:00', ends time not null default '20:00', check(starts<ends)
);
create table public.venue_content (
 id integer primary key check(id=1),
 hours text not null default '', news text not null default '', promotion text not null default '',
 events_text text not null default '', hours_week jsonb not null default '{}' check(jsonb_typeof(hours_week)='object'),
 imprint text not null default '', privacy text not null default ''
);
insert into public.venue_content(id) values(1);
create table public.push_subscriptions (
 endpoint text primary key, staff_id uuid not null references public.staff_members(user_id) on delete cascade,
 subscription jsonb not null
);
create table public.push_jobs (
 id bigint generated always as identity primary key,
 request_id uuid not null references public.service_requests(id) on delete cascade,
 table_no integer not null, kind text not null, created_at timestamptz not null default now(),
 available_at timestamptz not null default now()
);
alter table public.staff_members enable row level security;
alter table public.venue_tables enable row level security;
alter table public.table_sessions enable row level security;
alter table public.service_requests enable row level security;
alter table public.menu_items enable row level security;
alter table public.daily_offers enable row level security;
alter table public.venue_content enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.push_jobs enable row level security;
revoke all on public.staff_members,public.venue_tables,public.table_sessions,public.service_requests,public.menu_items,public.daily_offers,public.venue_content,public.push_subscriptions,public.push_jobs from anon,authenticated;
grant select on public.menu_items,public.daily_offers,public.venue_content to anon,authenticated;
grant insert,update,delete on public.menu_items,public.daily_offers,public.venue_content to authenticated;
grant select on public.service_requests to authenticated, service_role;
grant select on public.table_sessions to authenticated;
grant select,insert,update,delete on public.push_subscriptions to authenticated;
grant select,insert,update,delete on public.push_subscriptions,public.push_jobs to service_role;
create policy guest_session on public.table_sessions for select to authenticated using(guest_id=auth.uid());
create policy request_read on public.service_requests for select to authenticated using(guest_id=auth.uid() or (select public.is_staff()));
create policy menu_read on public.menu_items for select using(true);
create policy offers_read on public.daily_offers for select using(true);
create policy content_read on public.venue_content for select using(true);
create policy menu_admin on public.menu_items for all to authenticated using((select public.is_admin())) with check((select public.is_admin()));
create policy offers_admin on public.daily_offers for all to authenticated using((select public.is_admin())) with check((select public.is_admin()));
create policy content_admin on public.venue_content for all to authenticated using((select public.is_admin())) with check((select public.is_admin()));
create policy push_owner on public.push_subscriptions for all to authenticated
 using(staff_id=auth.uid() and (select public.is_staff())) with check(staff_id=auth.uid() and (select public.is_staff()));

create function public.table_codes(p_table integer) returns text language plpgsql security definer set search_path='' as $$
declare secret text := encode(extensions.gen_random_bytes(24),'hex');
begin
 if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
 insert into public.venue_tables(table_no,code_hash) values(p_table,encode(extensions.digest(secret,'sha256'),'hex'))
 on conflict(table_no) do update set code_hash=excluded.code_hash,enabled=true;
 delete from public.table_sessions where table_no=p_table;
 return secret;
end $$;

create function public.join_table(p_table integer,p_code text) returns public.table_sessions language plpgsql security definer set search_path='' as $$
declare result public.table_sessions;
begin
 if auth.uid() is null or p_code is null or p_code !~ '^[a-f0-9]{48}$' then raise exception 'INVALID_TABLE'; end if;
 perform 1 from public.venue_tables where table_no=p_table and enabled and code_hash=encode(extensions.digest(p_code,'sha256'),'hex') for share;
 if not found then raise exception 'INVALID_TABLE'; end if;
 insert into public.table_sessions(guest_id,table_no,expires_at) values(auth.uid(),p_table,now()+interval '4 hours')
 on conflict(guest_id) do update set id=gen_random_uuid(),table_no=excluded.table_no,expires_at=excluded.expires_at
 returning * into result;
 return result;
end $$;

create function public.send_request(p_kind text,p_note text default '') returns public.service_requests language plpgsql security definer set search_path='' as $$
declare s public.table_sessions; result public.service_requests; current_table integer;
begin
 select table_no into current_table from public.table_sessions where guest_id=auth.uid();
 perform 1 from public.venue_tables where table_no=current_table and enabled for update;
 if not found then raise exception 'SESSION_REQUIRED'; end if;
 select * into s from public.table_sessions where guest_id=auth.uid() and table_no=current_table and expires_at>now() for update;
 if not found then raise exception 'SESSION_REQUIRED'; end if;
 update public.service_requests set status='cancelled',closed_at=now()
 where table_no=s.table_no and status in ('sent','seen','accepted') and created_at<now()-interval '2 hours';
 select * into result from public.service_requests where table_no=s.table_no and status in ('sent','seen','accepted');
 if found then
   if result.guest_id=auth.uid() then return result; end if;
   raise exception 'TABLE_ACTIVE';
 end if;
 if exists(select 1 from public.service_requests where table_no=s.table_no and created_at>now()-interval '45 seconds') then
   raise exception 'COOLDOWN';
 end if;
 insert into public.service_requests(guest_id,table_no,table_session,kind,note)
 values(auth.uid(),s.table_no,s.id,p_kind,coalesce(p_note,'')) returning * into result;
 insert into public.push_jobs(request_id,table_no,kind) values(result.id,s.table_no,p_kind);
 return result;
end $$;

create function public.change_request(p_id uuid,p_action text) returns public.service_requests language plpgsql security definer set search_path='' as $$
declare result public.service_requests;
begin
 if p_action='cancel' then
   update public.service_requests set status='cancelled',closed_at=now()
   where id=p_id and guest_id=auth.uid() and status in ('sent','seen','accepted') returning * into result;
 elsif public.is_staff() then
   if p_action='see' then
     update public.service_requests set status='seen' where id=p_id and status='sent' returning * into result;
   elsif p_action='accept' then
     update public.service_requests set status='accepted',accepted_by=auth.uid(),accepted_at=now()
     where id=p_id and status in ('sent','seen') returning * into result;
   elsif p_action='close' then
     update public.service_requests set status='done',closed_at=now()
     where id=p_id and status='accepted' and (accepted_by=auth.uid() or public.is_admin()) returning * into result;
   end if;
 end if;
 if result.id is null then raise exception 'REQUEST_CHANGED'; end if;
 return result;
end $$;

create function public.claim_push_jobs() returns setof public.push_jobs language sql security definer set search_path='' as $$
 with batch as (
   select j.id from public.push_jobs j where j.available_at<=now() and j.created_at>now()-interval '15 minutes'
   order by id limit 20 for update skip locked
 )
 update public.push_jobs j set available_at=now()+interval '2 minutes'
 from batch where j.id=batch.id returning j.*;
$$;
revoke execute on function public.is_staff(),public.is_admin(),public.table_codes(integer),public.join_table(integer,text),public.send_request(text,text),public.change_request(uuid,text),public.claim_push_jobs() from public,anon,authenticated;
grant execute on function public.is_staff(),public.is_admin(),public.table_codes(integer),public.join_table(integer,text),public.send_request(text,text),public.change_request(uuid,text) to authenticated;
grant execute on function public.claim_push_jobs() to service_role;
alter publication supabase_realtime add table public.service_requests;
commit;