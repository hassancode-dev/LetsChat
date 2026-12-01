# LetsChat — Supabase setup

## Browser connection
The project URL and publishable key are stored in `config.js`. A Supabase publishable key is intended for public client use; database access must still be protected by Row Level Security. Never commit a service-role or secret key.

## Database foundation
1. Open the Supabase project: https://supabase.com/dashboard/project/pvrlijqtbtlkwziomkog
2. Open SQL Editor.
3. Open `supabase/schema.sql` from this repository, copy the full contents, paste into a new SQL query, and Run.
4. Check the results for errors before continuing.

## Authentication setup
In Supabase Authentication:
- Enable Email provider and configure SMTP for reliable production email delivery.
- Enable Phone provider and configure an SMS provider (for example Twilio) before expecting real phone OTP delivery.
- Configure the allowed redirect URLs for the deployed LetsChat domain.

The app is not production-ready yet. This migration is an initial data/RLS foundation. It does not implement end-to-end encryption, robust group-invite workflows, anti-spam/rate limiting, media storage policies, or calling. Review and test all policies before real users' data is stored.
