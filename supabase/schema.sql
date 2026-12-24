-- LetsChat secure username/password messaging schema.
-- Run once in Supabase SQL Editor. Existing data is preserved where possible.
create extension if not exists pgcrypto;

create sequence if not exists public.user_uid_seq start 1;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique,
  display_name text not null default '',
  public_uid text unique,
  internal_tag text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.profiles add column if not exists username text;
alter table public.profiles add column if not exists public_uid text;
alter table public.profiles add column if not exists internal_tag text;
alter table public.profiles add column if not exists avatar_url text;
alter table public.profiles add column if not exists phone text;
alter table public.profiles alter column phone drop not null;
update public.profiles set username='user_' || substr(replace(id::text,'-',''),1,12) where username is null or username='';
-- Existing profiles get a sequential internal-facing UID; admin is deliberately excluded below.
do $$
declare r record; next_uid bigint;
begin
  for r in select id from public.profiles where public_uid is null order by created_at, id loop
    next_uid := nextval('public.user_uid_seq');
    update public.profiles set public_uid = lpad(next_uid::text, greatest(3,length(next_uid::text)), '0') where id = r.id;
  end loop;
end $$;

create table if not exists public.user_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('admin','moderator')),
  created_at timestamptz not null default now()
);
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  is_group boolean not null default false,
  title text,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);
create table if not exists public.conversation_members (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner','admin','member')),
  joined_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete restrict,
  body text not null check (char_length(body) between 1 and 10000),
  message_type text not null default 'text' check (message_type in ('text','image','video','file','voice')),
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  deleted_at timestamptz
);
create table if not exists public.message_reports (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages(id) on delete cascade,
  reporter_id uuid not null references auth.users(id) on delete cascade,
  reason text not null check (char_length(reason) between 3 and 500),
  status text not null default 'open' check (status in ('open','reviewed','dismissed')),
  created_at timestamptz not null default now(),
  unique(message_id, reporter_id)
);
create table if not exists public.admin_access_audit (
  id bigint generated always as identity primary key,
  admin_id uuid not null references auth.users(id),
  report_id uuid not null references public.message_reports(id),
  accessed_at timestamptz not null default now()
);

create index if not exists messages_conversation_created_idx on public.messages(conversation_id, created_at desc);
create index if not exists conversation_members_user_idx on public.conversation_members(user_id, conversation_id);
create index if not exists profiles_username_idx on public.profiles(lower(username));
create unique index if not exists profiles_username_unique_idx on public.profiles(lower(username)) where username is not null;
create unique index if not exists profiles_public_uid_unique_idx on public.profiles(public_uid) where public_uid is not null;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path=public
as $$ select exists(select 1 from public.user_roles where user_id=auth.uid() and role in ('admin','moderator')); $$;

create or replace function public.is_conversation_member(target_conversation uuid)
returns boolean language sql stable security definer set search_path=public
as $$ select exists(select 1 from public.conversation_members where conversation_id=target_conversation and user_id=auth.uid()); $$;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path=public
as $$
declare uname text; next_uid bigint;
begin
  uname := lower(coalesce(new.raw_user_meta_data->>'username',''));
  if uname !~ '^[a-z0-9_]{3,24}$' then uname := 'user_' || substr(replace(new.id::text,'-',''),1,12); end if;
  if uname='admin' and new.email <> 'admin@login.letschat.invalid' then raise exception 'This username is reserved'; end if;
  next_uid := nextval('public.user_uid_seq');
  insert into public.profiles(id,username,display_name,public_uid)
  values(new.id,uname,coalesce(new.raw_user_meta_data->>'name',uname),lpad(next_uid::text,greatest(3,length(next_uid::text)),'0'))
  on conflict(id) do update set username=excluded.username;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute procedure public.handle_new_user();

-- Username lookup returns only public profile fields; never returns UID or internal admin tags.
create or replace function public.find_user_by_username(target_username text)
returns table(username text, display_name text)
language sql stable security definer set search_path=public
as $$
  select p.username,p.display_name from public.profiles p
  where lower(p.username)=lower(trim(target_username)) and p.id <> auth.uid()
  limit 1;
$$;

create or replace function public.start_direct_chat(target_username text)
returns uuid language plpgsql security definer set search_path=public
as $$
declare target_id uuid; existing_id uuid; new_id uuid;
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  select id into target_id from public.profiles where lower(username)=lower(trim(target_username));
  if target_id is null or target_id=auth.uid() then raise exception 'User not found'; end if;
  select c.id into existing_id from public.conversations c
  where c.is_group=false
    and exists(select 1 from public.conversation_members m where m.conversation_id=c.id and m.user_id=auth.uid())
    and exists(select 1 from public.conversation_members m where m.conversation_id=c.id and m.user_id=target_id)
    and (select count(*) from public.conversation_members m where m.conversation_id=c.id)=2
  limit 1;
  if existing_id is not null then return existing_id; end if;
  insert into public.conversations(created_by,is_group) values(auth.uid(),false) returning id into new_id;
  insert into public.conversation_members(conversation_id,user_id) values(new_id,auth.uid()),(new_id,target_id);
  return new_id;
end $$;


-- Returns only conversations the signed-in user belongs to, with the other member's public name.
create or replace function public.list_my_chats()
returns table(conversation_id uuid, other_username text, other_display_name text,
              last_message text, last_message_at timestamptz)
language sql stable security definer set search_path=public
as $$
  select c.id, coalesce(p.username,'unknown'), coalesce(p.display_name,p.username,'Unknown'),
         lm.body, lm.created_at
  from public.conversations c
  join public.conversation_members mine on mine.conversation_id=c.id and mine.user_id=auth.uid()
  join public.conversation_members theirs on theirs.conversation_id=c.id and theirs.user_id<>auth.uid()
  join public.profiles p on p.id=theirs.user_id
  left join lateral (
    select m.body,m.created_at from public.messages m
    where m.conversation_id=c.id and m.deleted_at is null
    order by m.created_at desc limit 1
  ) lm on true
  where c.is_group=false
  order by coalesce(lm.created_at,c.created_at) desc;
$$;

create or replace function public.report_message(target_message_id uuid, report_reason text)
returns uuid language plpgsql security definer set search_path=public
as $$
declare new_report uuid; conv_id uuid;
begin
  select conversation_id into conv_id from public.messages where id=target_message_id and sender_id <> auth.uid();
  if conv_id is null or not public.is_conversation_member(conv_id) then raise exception 'Message not found'; end if;
  insert into public.message_reports(message_id,reporter_id,reason)
  values(target_message_id,auth.uid(),trim(report_reason))
  returning id into new_report;
  return new_report;
end $$;

-- Admins can only review messages that a user has explicitly reported. Every read is audited.
create or replace function public.admin_get_reports()
returns table(report_id uuid, reason text, status text, reported_at timestamptz,
              message_id uuid, message_body text, message_created_at timestamptz,
              sender_username text, reporter_username text)
language plpgsql security definer set search_path=public
as $$
begin
  if not public.is_admin() then raise exception 'Admin access required'; end if;
  insert into public.admin_access_audit(admin_id,report_id)
    select auth.uid(),r.id from public.message_reports r where r.status='open';
  return query
    select r.id,r.reason,r.status,r.created_at,m.id,m.body,m.created_at,
           coalesce(s.username,'unknown'),coalesce(p.username,'unknown')
    from public.message_reports r
    join public.messages m on m.id=r.message_id
    left join public.profiles s on s.id=m.sender_id
    left join public.profiles p on p.id=r.reporter_id
    where r.status='open' order by r.created_at asc;
end $$;

create or replace function public.admin_set_report_status(target_report_id uuid, new_status text)
returns void language plpgsql security definer set search_path=public
as $$
begin
  if not public.is_admin() then raise exception 'Admin access required'; end if;
  if new_status not in ('reviewed','dismissed') then raise exception 'Invalid status'; end if;
  update public.message_reports set status=new_status where id=target_report_id;
end $$;

alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;
alter table public.message_reports enable row level security;
alter table public.admin_access_audit enable row level security;

drop policy if exists "Profiles visible to authenticated users" on public.profiles;
drop policy if exists "Users create own profile" on public.profiles;
drop policy if exists "Users update own profile" on public.profiles;
create policy "Users read own profile" on public.profiles for select to authenticated using(id=auth.uid());
drop policy if exists "Users read own role" on public.user_roles;
create policy "Users read own role" on public.user_roles for select to authenticated using(user_id=auth.uid());
drop policy if exists "Members read conversations" on public.conversations;
create policy "Members read conversations" on public.conversations for select to authenticated using(public.is_conversation_member(id));
drop policy if exists "Authenticated create conversation" on public.conversations;
create policy "Members read membership" on public.conversation_members for select to authenticated using(public.is_conversation_member(conversation_id));
drop policy if exists "Creator adds first membership" on public.conversation_members;
create policy "Members read messages" on public.messages for select to authenticated using(public.is_conversation_member(conversation_id));
drop policy if exists "Members send own messages" on public.messages;
create policy "Members send own messages" on public.messages for insert to authenticated
with check(sender_id=auth.uid() and public.is_conversation_member(conversation_id));
drop policy if exists "Authors edit own messages" on public.messages;
create policy "Authors edit own messages" on public.messages for update to authenticated
using(sender_id=auth.uid() and public.is_conversation_member(conversation_id))
with check(sender_id=auth.uid() and public.is_conversation_member(conversation_id));
drop policy if exists "Users report own messages" on public.message_reports;
drop policy if exists "Users see own reports" on public.message_reports;
create policy "Users see own reports" on public.message_reports for select to authenticated using(reporter_id=auth.uid());

grant execute on function public.find_user_by_username(text) to authenticated;
grant execute on function public.list_my_chats() to authenticated;
grant execute on function public.start_direct_chat(text) to authenticated;
grant execute on function public.report_message(uuid,text) to authenticated;
grant execute on function public.admin_get_reports() to authenticated;
grant execute on function public.admin_set_report_status(uuid,text) to authenticated;

-- ADMIN BOOTSTRAP (after creating the account in Supabase Dashboard):
-- Create an Auth user with email admin@login.letschat.invalid and your own strong password.
-- Then run the following statement. It gives the admin no public UID and sets private tag 'nun'.
-- update public.profiles set username='admin',display_name='Hassan',public_uid=null,internal_tag='nun'
-- where id=(select id from auth.users where email='admin@login.letschat.invalid');
-- select setval('public.user_uid_seq', greatest(coalesce(max(public_uid::bigint),0),0)+1, false) from public.profiles where public_uid ~ '^[0-9]+
-- insert into public.user_roles(user_id,role)
-- select id,'admin' from auth.users where email='admin@login.letschat.invalid'
-- on conflict(user_id) do update set role='admin';

-- Realtime subscriptions
do $$ begin alter publication supabase_realtime add table public.messages;
exception when duplicate_object then null; when undefined_object then null; end $$;
 then uname := 'user_' || substr(replace(new.id::text,'-',''),1,12); end if;
  if uname='admin' and new.email <> 'admin@login.letschat.invalid' then raise exception 'This username is reserved'; end if;
  insert into public.profiles(id,username,display_name,public_uid)
  values(new.id,uname,coalesce(new.raw_user_meta_data->>'name',uname),lpad(nextval('public.user_uid_seq')::text,3,'0'))
  on conflict(id) do update set username=excluded.username;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute procedure public.handle_new_user();

-- Username lookup returns only public profile fields; never returns UID or internal admin tags.
create or replace function public.find_user_by_username(target_username text)
returns table(username text, display_name text)
language sql stable security definer set search_path=public
as $$
  select p.username,p.display_name from public.profiles p
  where lower(p.username)=lower(trim(target_username)) and p.id <> auth.uid()
  limit 1;
$$;

create or replace function public.start_direct_chat(target_username text)
returns uuid language plpgsql security definer set search_path=public
as $$
declare target_id uuid; existing_id uuid; new_id uuid;
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  select id into target_id from public.profiles where lower(username)=lower(trim(target_username));
  if target_id is null or target_id=auth.uid() then raise exception 'User not found'; end if;
  select c.id into existing_id from public.conversations c
  where c.is_group=false
    and exists(select 1 from public.conversation_members m where m.conversation_id=c.id and m.user_id=auth.uid())
    and exists(select 1 from public.conversation_members m where m.conversation_id=c.id and m.user_id=target_id)
    and (select count(*) from public.conversation_members m where m.conversation_id=c.id)=2
  limit 1;
  if existing_id is not null then return existing_id; end if;
  insert into public.conversations(created_by,is_group) values(auth.uid(),false) returning id into new_id;
  insert into public.conversation_members(conversation_id,user_id) values(new_id,auth.uid()),(new_id,target_id);
  return new_id;
end $$;

create or replace function public.report_message(target_message_id uuid, report_reason text)
returns uuid language plpgsql security definer set search_path=public
as $$
declare new_report uuid; conv_id uuid;
begin
  select conversation_id into conv_id from public.messages where id=target_message_id;
  if conv_id is null or not public.is_conversation_member(conv_id) then raise exception 'Message not found'; end if;
  insert into public.message_reports(message_id,reporter_id,reason)
  values(target_message_id,auth.uid(),trim(report_reason))
  returning id into new_report;
  return new_report;
end $$;

-- Admins can only review messages that a user has explicitly reported. Every read is audited.
create or replace function public.admin_get_reports()
returns table(report_id uuid, reason text, status text, reported_at timestamptz,
              message_id uuid, message_body text, message_created_at timestamptz,
              sender_username text, reporter_username text)
language plpgsql security definer set search_path=public
as $$
begin
  if not public.is_admin() then raise exception 'Admin access required'; end if;
  insert into public.admin_access_audit(admin_id,report_id)
    select auth.uid(),r.id from public.message_reports r where r.status='open';
  return query
    select r.id,r.reason,r.status,r.created_at,m.id,m.body,m.created_at,
           coalesce(s.username,'unknown'),coalesce(p.username,'unknown')
    from public.message_reports r
    join public.messages m on m.id=r.message_id
    left join public.profiles s on s.id=m.sender_id
    left join public.profiles p on p.id=r.reporter_id
    where r.status='open' order by r.created_at asc;
end $$;

create or replace function public.admin_set_report_status(target_report_id uuid, new_status text)
returns void language plpgsql security definer set search_path=public
as $$
begin
  if not public.is_admin() then raise exception 'Admin access required'; end if;
  if new_status not in ('reviewed','dismissed') then raise exception 'Invalid status'; end if;
  update public.message_reports set status=new_status where id=target_report_id;
end $$;

alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;
alter table public.message_reports enable row level security;
alter table public.admin_access_audit enable row level security;

drop policy if exists "Profiles visible to authenticated users" on public.profiles;
drop policy if exists "Users create own profile" on public.profiles;
drop policy if exists "Users update own profile" on public.profiles;
create policy "Users read own profile" on public.profiles for select to authenticated using(id=auth.uid());
create policy "Users update own profile" on public.profiles for update to authenticated using(id=auth.uid()) with check(id=auth.uid());
drop policy if exists "Users read own role" on public.user_roles;
create policy "Users read own role" on public.user_roles for select to authenticated using(user_id=auth.uid());
drop policy if exists "Members read conversations" on public.conversations;
create policy "Members read conversations" on public.conversations for select to authenticated using(public.is_conversation_member(id));
drop policy if exists "Authenticated create conversation" on public.conversations;
create policy "Members read membership" on public.conversation_members for select to authenticated using(public.is_conversation_member(conversation_id));
drop policy if exists "Creator adds first membership" on public.conversation_members;
create policy "Members read messages" on public.messages for select to authenticated using(public.is_conversation_member(conversation_id));
drop policy if exists "Members send own messages" on public.messages;
create policy "Members send own messages" on public.messages for insert to authenticated
with check(sender_id=auth.uid() and public.is_conversation_member(conversation_id));
drop policy if exists "Authors edit own messages" on public.messages;
create policy "Authors edit own messages" on public.messages for update to authenticated
using(sender_id=auth.uid() and public.is_conversation_member(conversation_id))
with check(sender_id=auth.uid() and public.is_conversation_member(conversation_id));
drop policy if exists "Users report own messages" on public.message_reports;
create policy "Users report own messages" on public.message_reports for insert to authenticated with check(reporter_id=auth.uid());
drop policy if exists "Users see own reports" on public.message_reports;
create policy "Users see own reports" on public.message_reports for select to authenticated using(reporter_id=auth.uid());

grant execute on function public.find_user_by_username(text) to authenticated;
grant execute on function public.start_direct_chat(text) to authenticated;
grant execute on function public.report_message(uuid,text) to authenticated;
grant execute on function public.admin_get_reports() to authenticated;
grant execute on function public.admin_set_report_status(uuid,text) to authenticated;

-- ADMIN BOOTSTRAP (after creating the account in Supabase Dashboard):
-- Create an Auth user with email admin@login.letschat.invalid and your own strong password.
-- Then run the following statement. It gives the admin no public UID and sets private tag 'nun'.
-- update public.profiles set username='admin',display_name='Hassan',public_uid=null,internal_tag='nun'
-- where id=(select id from auth.users where email='admin@login.letschat.invalid');
-- insert into public.user_roles(user_id,role)
-- select id,'admin' from auth.users where email='admin@login.letschat.invalid'
-- on conflict(user_id) do update set role='admin';

-- Realtime subscriptions
do $$ begin alter publication supabase_realtime add table public.messages;
exception when duplicate_object then null; when undefined_object then null; end $$;
;
-- insert into public.user_roles(user_id,role)
-- select id,'admin' from auth.users where email='admin@login.letschat.invalid'
-- on conflict(user_id) do update set role='admin';

-- Realtime subscriptions
do $$ begin alter publication supabase_realtime add table public.messages;
exception when duplicate_object then null; when undefined_object then null; end $$;
 then uname := 'user_' || substr(replace(new.id::text,'-',''),1,12); end if;
  if uname='admin' and new.email <> 'admin@login.letschat.invalid' then raise exception 'This username is reserved'; end if;
  insert into public.profiles(id,username,display_name,public_uid)
  values(new.id,uname,coalesce(new.raw_user_meta_data->>'name',uname),lpad(nextval('public.user_uid_seq')::text,3,'0'))
  on conflict(id) do update set username=excluded.username;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute procedure public.handle_new_user();

-- Username lookup returns only public profile fields; never returns UID or internal admin tags.
create or replace function public.find_user_by_username(target_username text)
returns table(username text, display_name text)
language sql stable security definer set search_path=public
as $$
  select p.username,p.display_name from public.profiles p
  where lower(p.username)=lower(trim(target_username)) and p.id <> auth.uid()
  limit 1;
$$;

create or replace function public.start_direct_chat(target_username text)
returns uuid language plpgsql security definer set search_path=public
as $$
declare target_id uuid; existing_id uuid; new_id uuid;
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  select id into target_id from public.profiles where lower(username)=lower(trim(target_username));
  if target_id is null or target_id=auth.uid() then raise exception 'User not found'; end if;
  select c.id into existing_id from public.conversations c
  where c.is_group=false
    and exists(select 1 from public.conversation_members m where m.conversation_id=c.id and m.user_id=auth.uid())
    and exists(select 1 from public.conversation_members m where m.conversation_id=c.id and m.user_id=target_id)
    and (select count(*) from public.conversation_members m where m.conversation_id=c.id)=2
  limit 1;
  if existing_id is not null then return existing_id; end if;
  insert into public.conversations(created_by,is_group) values(auth.uid(),false) returning id into new_id;
  insert into public.conversation_members(conversation_id,user_id) values(new_id,auth.uid()),(new_id,target_id);
  return new_id;
end $$;

create or replace function public.report_message(target_message_id uuid, report_reason text)
returns uuid language plpgsql security definer set search_path=public
as $$
declare new_report uuid; conv_id uuid;
begin
  select conversation_id into conv_id from public.messages where id=target_message_id;
  if conv_id is null or not public.is_conversation_member(conv_id) then raise exception 'Message not found'; end if;
  insert into public.message_reports(message_id,reporter_id,reason)
  values(target_message_id,auth.uid(),trim(report_reason))
  returning id into new_report;
  return new_report;
end $$;

-- Admins can only review messages that a user has explicitly reported. Every read is audited.
create or replace function public.admin_get_reports()
returns table(report_id uuid, reason text, status text, reported_at timestamptz,
              message_id uuid, message_body text, message_created_at timestamptz,
              sender_username text, reporter_username text)
language plpgsql security definer set search_path=public
as $$
begin
  if not public.is_admin() then raise exception 'Admin access required'; end if;
  insert into public.admin_access_audit(admin_id,report_id)
    select auth.uid(),r.id from public.message_reports r where r.status='open';
  return query
    select r.id,r.reason,r.status,r.created_at,m.id,m.body,m.created_at,
           coalesce(s.username,'unknown'),coalesce(p.username,'unknown')
    from public.message_reports r
    join public.messages m on m.id=r.message_id
    left join public.profiles s on s.id=m.sender_id
    left join public.profiles p on p.id=r.reporter_id
    where r.status='open' order by r.created_at asc;
end $$;

create or replace function public.admin_set_report_status(target_report_id uuid, new_status text)
returns void language plpgsql security definer set search_path=public
as $$
begin
  if not public.is_admin() then raise exception 'Admin access required'; end if;
  if new_status not in ('reviewed','dismissed') then raise exception 'Invalid status'; end if;
  update public.message_reports set status=new_status where id=target_report_id;
end $$;

alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;
alter table public.message_reports enable row level security;
alter table public.admin_access_audit enable row level security;

drop policy if exists "Profiles visible to authenticated users" on public.profiles;
drop policy if exists "Users create own profile" on public.profiles;
drop policy if exists "Users update own profile" on public.profiles;
create policy "Users read own profile" on public.profiles for select to authenticated using(id=auth.uid());
create policy "Users update own profile" on public.profiles for update to authenticated using(id=auth.uid()) with check(id=auth.uid());
drop policy if exists "Users read own role" on public.user_roles;
create policy "Users read own role" on public.user_roles for select to authenticated using(user_id=auth.uid());
drop policy if exists "Members read conversations" on public.conversations;
create policy "Members read conversations" on public.conversations for select to authenticated using(public.is_conversation_member(id));
drop policy if exists "Authenticated create conversation" on public.conversations;
create policy "Members read membership" on public.conversation_members for select to authenticated using(public.is_conversation_member(conversation_id));
drop policy if exists "Creator adds first membership" on public.conversation_members;
create policy "Members read messages" on public.messages for select to authenticated using(public.is_conversation_member(conversation_id));
drop policy if exists "Members send own messages" on public.messages;
create policy "Members send own messages" on public.messages for insert to authenticated
with check(sender_id=auth.uid() and public.is_conversation_member(conversation_id));
drop policy if exists "Authors edit own messages" on public.messages;
create policy "Authors edit own messages" on public.messages for update to authenticated
using(sender_id=auth.uid() and public.is_conversation_member(conversation_id))
with check(sender_id=auth.uid() and public.is_conversation_member(conversation_id));
drop policy if exists "Users report own messages" on public.message_reports;
create policy "Users report own messages" on public.message_reports for insert to authenticated with check(reporter_id=auth.uid());
drop policy if exists "Users see own reports" on public.message_reports;
create policy "Users see own reports" on public.message_reports for select to authenticated using(reporter_id=auth.uid());

grant execute on function public.find_user_by_username(text) to authenticated;
grant execute on function public.start_direct_chat(text) to authenticated;
grant execute on function public.report_message(uuid,text) to authenticated;
grant execute on function public.admin_get_reports() to authenticated;
grant execute on function public.admin_set_report_status(uuid,text) to authenticated;

-- ADMIN BOOTSTRAP (after creating the account in Supabase Dashboard):
-- Create an Auth user with email admin@login.letschat.invalid and your own strong password.
-- Then run the following statement. It gives the admin no public UID and sets private tag 'nun'.
-- update public.profiles set username='admin',display_name='Hassan',public_uid=null,internal_tag='nun'
-- where id=(select id from auth.users where email='admin@login.letschat.invalid');
-- insert into public.user_roles(user_id,role)
-- select id,'admin' from auth.users where email='admin@login.letschat.invalid'
-- on conflict(user_id) do update set role='admin';

-- Realtime subscriptions
do $$ begin alter publication supabase_realtime add table public.messages;
exception when duplicate_object then null; when undefined_object then null; end $$;
