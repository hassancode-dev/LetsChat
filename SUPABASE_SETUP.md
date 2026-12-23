# LetsChat / NOVA — Supabase setup

This repository is a static HTML/CSS/JavaScript app. Supabase provides authentication, PostgreSQL data, Row Level Security and Realtime. No separate application backend is used.

## 1. Apply the database schema

1. Open the [LetsChat Supabase project](https://supabase.com/dashboard/project/pvrlijqtbtlkwziomkog).
2. Open **SQL Editor**.
3. Copy the complete contents of `supabase/schema.sql` from this branch.
4. Run it and check the SQL Editor for errors.
5. Confirm that `profiles`, `conversations`, `conversation_members` and `messages` exist.

The schema creates sequential public profile IDs (formatted in the UI as six digits), username profiles, private conversation membership policies, a safe conversation-creation RPC, and Realtime publication for messages. UUIDs remain the internal database identifiers.

## 2. Configure username/password authentication

The browser app maps a username to a Supabase Auth email-shaped alias:
`username@accounts.letschat.app`.

This allows username/password sign-in using Supabase Auth without Google OAuth or SMS providers. It is an alias, not a deliverable email address.

In **Authentication → Providers → Email**:
- Keep the Email provider enabled.
- Disable email confirmations. The alias domain is not an inbox and cannot receive confirmation messages.
- Do not enable Google or Phone providers for this build.

**Important account-recovery limitation:** because the login identity is a non-deliverable alias, Supabase's standard password-reset email cannot reach the user. Do not launch publicly until a recovery method is added (for example, a verified recovery email flow using Supabase-supported server-side functionality). Never ask users to reuse passwords from other services.

## 3. Configure site URLs

In **Authentication → URL Configuration**, set the Site URL to the production LetsChat domain and add the production and local development URLs to the allowed redirect list.

## 4. Owner account and admin safety

The public signup form reserves `admin001`. It does not create an owner account or grant admin powers. Provision the owner identity privately in Supabase, then add a server-controlled role/authorization design before exposing an admin dashboard. Never put an owner password, service-role key, or secret in `config.js`, frontend JavaScript, or GitHub.

Admin moderation must be scoped, disclosed and audited. This app must not provide silent impersonation or hidden access to private conversations.

## 5. Security and launch checklist

- Test with two separate accounts: each should only see conversations they belong to.
- Verify a non-member cannot read a conversation or its messages using the public client.
- Keep the publishable key in `config.js`; never expose a service-role or secret key.
- Configure Supabase Auth rate limits, abuse protections and backups.
- Add private Storage buckets and policies before enabling attachments.
- Add reporting/blocking and a transparent moderation workflow before opening registration widely.
- Calling, media upload, password recovery, presence, and end-to-end encryption are not implemented in this version.

The current database policies protect conversation membership and message access, but this is a development foundation and still needs a full security review before production use.
