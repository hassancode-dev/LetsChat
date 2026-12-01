# Backend connection plan (next phase)

The current project intentionally contains no fake authentication or pretend realtime service.

Before enabling real users:
1. Create a Supabase project.
2. Create `profiles`, `conversations`, `conversation_members`, and `messages` tables.
3. Add Row Level Security to every table. A user must only read conversations they belong to and only send messages as themselves.
4. Add Supabase Auth (email/password or magic link).
5. Subscribe to new messages and presence using Supabase Realtime.
6. Configure private Storage buckets and policies for attachments.
7. Add moderation, rate limits, reporting/blocking, account deletion, and backups.
8. Test access rules with at least two separate user accounts before public launch.

Never expose the Supabase service-role key in client-side code. Only the public anon/publishable key belongs in a browser app, and it is safe only when RLS is correctly configured.
