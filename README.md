# LetsChat — NOVA Messenger

A responsive dark-themed messaging app built with plain HTML, CSS and JavaScript, Supabase, and the existing Spline 3D scene. No Node.js, bundler or package installation is required.

## Current capabilities

- Responsive desktop and mobile messenger interface
- Username/password account flow backed by Supabase Auth
- Public profile IDs and unique usernames
- Supabase-backed conversation membership and message storage
- Realtime message refresh using Supabase Realtime
- Private conversation and message access enforced by Row Level Security
- New direct conversation creation by username
- Existing NOVA Spline 3D scene

## Run and deploy

Open `index.html` through a local static server or deploy the repository to Vercel. No build command is required; use the repository root as the output directory.

## Required Supabase setup

Follow [SUPABASE_SETUP.md](SUPABASE_SETUP.md) before testing accounts. In particular, run `supabase/schema.sql` in the SQL Editor and disable email confirmations for the username-alias authentication flow.

The public browser configuration is in `config.js`. A Supabase publishable key is expected to be public; database security must come from tested RLS policies. Never put a service-role or secret key in the frontend or repository.

## Username authentication note

Supabase Auth expects an email-shaped identity for password sign-in. This app maps each username to a non-deliverable alias at `accounts.letschat.app`, so users can type usernames. This requires email confirmations to be disabled. Standard email password recovery will not work with this alias; add a verified recovery flow before a public launch.

## Not yet implemented

This is a working backend-connected foundation, not a finished WhatsApp replacement. Group creation UI, file uploads, voice/video calls, presence/typing, message editing/deletion UI, blocking/reporting, password recovery, admin dashboard, audited moderation, and end-to-end encryption are not implemented. The app does not claim end-to-end encryption. Complete security testing with multiple accounts before inviting real users.

## 3D scene

The existing NOVA Spline scene is embedded from:
https://my.spline.design/nova3dmessengerexperience-OQOnmXSflBpL6FdxOH234D0y/
