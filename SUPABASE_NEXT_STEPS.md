# NOVA messenger — next development phases

The app now uses Supabase for account authentication, profile records, conversation membership, message storage and realtime message updates. The UI is still a staged release and needs the following work before public launch.

## Required before testing

1. Run the complete `supabase/schema.sql` migration in the Supabase SQL Editor.
2. Enable Supabase Email auth and disable email confirmations for the current username-alias approach.
3. Set the production Site URL and allowed redirect URLs.
4. Test with two independent accounts and verify that neither can access conversations where they are not a member.
5. Confirm Realtime events arrive for both participants.

## Important auth limitation

Usernames are mapped to non-deliverable Supabase Auth aliases at `accounts.letschat.app`. This avoids a separate backend service and third-party OAuth/SMS providers, but standard password-reset emails cannot work. Add a verified recovery method before public launch.

## Product work still needed

- Group creation and member management UI
- Private Storage bucket and upload policies
- Message editing/deletion controls
- Blocking, reporting and abuse prevention
- Presence and typing indicators
- Password recovery and account deletion
- Owner/admin role provisioning, secure admin dashboard and audit log
- Voice/video calling
- End-to-end encryption, if the product later adopts a properly designed and reviewed E2EE protocol

## Security

Never expose the Supabase service-role key. Keep authorization in RLS and trusted Supabase functions. Admin review must be disclosed, scoped and audited; do not build hidden impersonation or silent private-chat surveillance. The current app does not claim end-to-end encryption.
