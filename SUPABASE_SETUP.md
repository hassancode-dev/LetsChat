# LetsChat — Supabase setup and admin login

The app uses Supabase Auth with a username-to-internal-email mapping. Users enter only a username and password. Passwords are handled by Supabase Auth; they are never stored in the profiles table or browser code.

## 1. Configure Supabase Auth

Open the project: https://supabase.com/dashboard/project/pvrlijqtbtlkwziomkog

In **Authentication → Sign In / Providers → Email**:
- Enable Email.
- Disable **Confirm email**. LetsChat uses reserved internal login addresses (for example, `hassan@login.letschat.invalid`) that are not intended to receive email.
- Do not enable phone or Google login for this build.

## 2. Create the database

Open **SQL Editor**, open `supabase/schema.sql` in this repository, paste the entire file, and run it.

This creates username profiles, sequential private UIDs, direct conversations, messages, RLS policies, report handling, and an admin role table. Do not skip the SQL step: the front end depends on these functions and policies.

## 3. Create your admin account

Do this before allowing normal users to register:

1. In Supabase **Authentication → Users**, choose **Add user**.
2. Create this user:
   - Email: `admin@login.letschat.invalid`
   - Password: choose a strong password yourself in the dashboard. Do not put it in source code or send it in chat.
   - Confirm the user if the dashboard offers that option.
3. In **SQL Editor**, run:

```sql
update public.profiles
set username='admin', display_name='Hassan', public_uid=null, internal_tag='nun'
where id=(select id from auth.users where email='admin@login.letschat.invalid');

insert into public.user_roles(user_id, role)
select id, 'admin'
from auth.users
where email='admin@login.letschat.invalid'
on conflict(user_id) do update set role='admin';

-- Ensure the first normal account receives UID 001 (run before public registrations).
select setval(
  'public.user_uid_seq',
  greatest(coalesce((select max(public_uid::bigint) from public.profiles where public_uid ~ '^[0-9]+$'),0),0)+1,
  false
);
```

## 4. How to log in as admin

Open your deployed LetsChat website and use:
- **Username:** `admin`
- **Password:** the strong password you created for the admin Auth user in step 3.

The admin dashboard button appears only after Supabase confirms the account has the `admin` role. Your internal tag `nun` and null public UID are not displayed to other users.

## 5. Normal user accounts

Users register with a unique username (3–24 characters; letters, numbers and underscores) and a password of at least 8 characters. The database assigns a sequential UID such as `001`, `002`, etc. UIDs and internal tags are not returned by the username lookup or displayed in other users' chat lists.

## Moderation and privacy

The admin dashboard displays only messages that a user has explicitly reported. Opening the report queue writes an entry to `admin_access_audit`. It does not provide an unrestricted inbox or secret access to every private conversation. Regular users can only read messages in conversations where they are members, enforced by Row Level Security.

## Current build scope

- Username/password signup and login
- One-to-one conversations created by username
- Supabase-backed messages and realtime incoming-message updates
- Message reporting and audited admin review
- No groups, media uploads, voice/video calls, read receipts, typing indicators, or end-to-end encryption yet

Before inviting users, test with two normal accounts and verify each can only read its own conversations. Keep the Supabase service-role key out of `config.js`; only the publishable key belongs in browser code.
