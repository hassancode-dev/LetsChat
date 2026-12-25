# LetsChat — secure Supabase setup

The app uses Supabase Auth with a username-to-internal-email mapping. Passwords are handled by Supabase Auth and are never stored in the profiles table or browser code.

## 1. Configure Supabase Auth

Open the project: https://supabase.com/dashboard/project/pvrlijqtbtlkwziomkog

In **Authentication → Sign In / Providers → Email**:
- Enable Email.
- Disable **Confirm email**. LetsChat uses reserved internal login addresses ending in `.login.letschat.invalid`, which cannot receive mail.
- Leave Phone and Google disabled.
- Keep **Allow new users to sign up** enabled while you want public registration.

## 2. Install the secure database schema

Open the SQL Editor: https://supabase.com/dashboard/project/pvrlijqtbtlkwziomkog/sql/new

Open `supabase/schema.sql` from this repository, copy the entire file, paste it into the SQL Editor, and click **Run**.

This is a clean replacement for the earlier schema file. It enables Row Level Security, removes previous policies on the app tables, and grants only the operations and columns the client needs. It also creates the functions used by chat and moderation.

## 3. Create your admin account

Do this before inviting users or opening public registration.

1. Open Supabase Authentication → Users: https://supabase.com/dashboard/project/pvrlijqtbtlkwziomkog/auth/users
2. Choose **Add user**.
3. Use email: `admin@login.letschat.invalid`
4. Set a strong password privately in Supabase. Do not put it in source code or send it in chat.
5. If the dashboard offers email confirmation, mark the user confirmed.

The database trigger creates a temporary private username for this manually created account. Now open the SQL Editor and run:

```sql
update public.profiles
set username='admin', display_name='Hassan', public_uid=null, internal_tag='nun'
where id=(select id from auth.users where email='admin@login.letschat.invalid');

insert into public.user_roles(user_id, role)
select id, 'admin'
from auth.users
where email='admin@login.letschat.invalid'
on conflict(user_id) do update set role='admin';

-- Reserve the next sequential UID for the first normal account.
select setval(
  'public.user_uid_seq',
  greatest(
    coalesce((select max(public_uid::bigint) from public.profiles where public_uid ~ '^[0-9]+$'), 0),
    0
  ) + 1,
  false
);
```

## 4. Admin login and protected route

Open your LetsChat deployment and sign in with:
- Username: `admin`
- Password: the password you created in Supabase.

The admin dashboard is available at `/admin`, and the in-app Admin button appears only for the admin role. A normal user who enters `/admin` directly is denied and redirected.

**Important browser limitation:** because this is a browser app, its HTML and JavaScript assets can be inspected by visitors. The dashboard UI can be hidden from normal accounts, but frontend code cannot be made secret. Security is enforced by Supabase Row Level Security, database grants, and role-checked RPC functions—not by hiding a URL or button.

## 5. Security properties

- Usernames are validated in the UI and again in the database trigger and chat function.
- SQL functions use bound parameters and static SQL; no user-controlled string is concatenated into executable SQL.
- The client has only the Supabase publishable key. Never put a service-role key in `config.js` or browser code.
- Profiles can only be read by their owner. Users may update only their display name and avatar, not their username, UID, or internal tag.
- Users can read messages only in conversations where they are members. They can insert messages only as themselves.
- Users cannot write roles, memberships, audit rows, or report status directly.
- Admin review functions check the authenticated role in the database and expose only explicitly reported messages. Access is audited.
- The admin role is assigned manually in SQL; public signup cannot claim the reserved `admin` username.

No application can honestly promise to be absolutely “SQL-injection-proof” or immune to every attack. This design removes the common SQL-injection path by using parameterized inputs and static SQL, and adds database-side authorization. It still needs testing and routine updates.

## 6. Normal user accounts

Users register with a unique username (3–24 characters; lowercase letters, numbers and underscores) and a password of at least 8 characters. The database assigns sequential UIDs such as `001`, `002`. UIDs and internal tags are not returned by username lookup or shown to other users.

## 7. Current build scope

- Username/password signup and login
- One-to-one conversations created by username
- Supabase-backed messages and realtime incoming-message updates
- Message reporting and audited admin review
- No groups, media uploads, voice/video calls, read receipts, typing indicators, or end-to-end encryption yet
