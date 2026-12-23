-- LetsChat / NOVA production-minded Supabase foundation
-- Run this migration in the Supabase SQL Editor. Review the policies before inviting real users.
create extension if not exists pgcrypto;

create sequence if not exists public.public_user_id_seq start with 1;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  public_id bigint not null unique default nextval('public.public_user_id_seq'),
  username text not null unique,
  display_name text not null default '',
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  is_group boolean not null default false,
  title text,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  constraint group_title_required check (not is_group or nullif(trim(title), '') is not null)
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
  body text not null check (char_length(trim(body)) between 1 and 10000),
  message_type text not null default 'text' check (message_type in ('text','image','video','file','voice')),
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  deleted_at timestamptz
);

create index if not exists messages_conversation_created_idx on public.messages(conversation_id, created_at desc);
create index if not exists conversation_members_user_idx on public.conversation_members(user_id, conversation_id);
create index if not exists profiles_username_search_idx on public.profiles(username);

create or replace function public.is_conversation_member(target_conversation uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.conversation_members cm
    where cm.conversation_id = target_conversation and cm.user_id = auth.uid()
  );
$$;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  requested_username text;
  requested_name text;
begin
  requested_username := lower(trim(coalesce(new.raw_user_meta_data->>'username', '')));
  requested_name := trim(coalesce(new.raw_user_meta_data->>'display_name', new.raw_user_meta_data->>'name', ''));
  if requested_username !~ '^[a-z0-9_]{3,24}$' then
    requested_username := 'user_' || substr(replace(new.id::text, '-', ''), 1, 12);
  end if;
  insert into public.profiles (id, username, display_name)
  values (new.id, requested_username, coalesce(nullif(requested_name, ''), requested_username))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute procedure public.handle_new_user();

create or replace function public.create_conversation(
  member_ids uuid[],
  group_title text default null
)
returns uuid language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  new_id uuid;
  unique_members uuid[];
  member_count integer;
  make_group boolean;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select coalesce(array_agg(distinct input.member_id), array[]::uuid[]) into unique_members
  from unnest(coalesce(member_ids, array[]::uuid[]) || array[auth.uid()]) as input(member_id);
  member_count := cardinality(unique_members);
  if member_count < 2 then raise exception 'Choose at least one other member'; end if;
  if member_count > 100 then raise exception 'A group can contain at most 100 members'; end if;
  if exists (
    select 1 from unnest(unique_members) as input(member_id)
    where not exists (select 1 from public.profiles p where p.id = input.member_id)
  ) then raise exception 'One or more members do not exist'; end if;
  make_group := member_count > 2 or nullif(trim(group_title), '') is not null;
  insert into public.conversations(is_group, title, created_by)
  values (make_group, case when make_group then nullif(trim(group_title), '') else null end, auth.uid())
  returning id into new_id;
  insert into public.conversation_members(conversation_id, user_id, role)
  select new_id, input.member_id, case when input.member_id = auth.uid() then 'owner' else 'member' end
  from unnest(unique_members) as input(member_id);
  return new_id;
end;
$$;

alter table public.profiles enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;

drop policy if exists "Profiles visible to authenticated users" on public.profiles;
create policy "Profiles visible to authenticated users" on public.profiles
for select to authenticated using (true);

drop policy if exists "Users update own profile" on public.profiles;
create policy "Users update own profile" on public.profiles
for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "Members read conversations" on public.conversations;
create policy "Members read conversations" on public.conversations
for select to authenticated using (public.is_conversation_member(id));

drop policy if exists "Authenticated create conversation" on public.conversations;
drop policy if exists "Creator adds first membership" on public.conversation_members;
drop policy if exists "Members read membership" on public.conversation_members;
create policy "Members read membership" on public.conversation_members
for select to authenticated using (public.is_conversation_member(conversation_id));

drop policy if exists "Members read messages" on public.messages;
create policy "Members read messages" on public.messages
for select to authenticated using (public.is_conversation_member(conversation_id));

drop policy if exists "Members send own messages" on public.messages;
create policy "Members send own messages" on public.messages
for insert to authenticated with check (
  sender_id = auth.uid() and public.is_conversation_member(conversation_id)
);

drop policy if exists "Authors edit own messages" on public.messages;
create policy "Authors edit own messages" on public.messages
for update to authenticated
using (sender_id = auth.uid() and public.is_conversation_member(conversation_id))
with check (sender_id = auth.uid() and public.is_conversation_member(conversation_id));

-- Keep privileged profile fields out of ordinary user updates.
revoke update on public.profiles from authenticated;
grant select on public.profiles to authenticated;
grant update(display_name, avatar_url) on public.profiles to authenticated;
grant select on public.conversations, public.conversation_members, public.messages to authenticated;
grant insert, update on public.messages to authenticated;
revoke all on function public.create_conversation(uuid[], text) from public;
grant execute on function public.create_conversation(uuid[], text) to authenticated;
revoke all on function public.is_conversation_member(uuid) from public;
grant execute on function public.is_conversation_member(uuid) to authenticated;

-- Enable Realtime for message delivery. Run safely if already published.
do $$
begin
  alter publication supabase_realtime add table public.messages;
exception when duplicate_object then null;
when undefined_object then null;
end $$;

-- Owner/admin privileges are intentionally provisioned manually after creating the owner account.
-- Never place an owner password or service-role key in this repository.
