# LetsChat

LetsChat is a lightweight, responsive messaging app built with plain HTML, CSS and JavaScript, using Supabase for authentication, database access and realtime message updates. No Node.js build step is required.

## Run / deploy
Open `index.html` through a static web server, or deploy the repository root to Vercel, Netlify or GitHub Pages. No build command is needed; the output directory is the repository root.

## Features in this build
- Username/password registration and sign-in through Supabase Auth
- Private one-to-one conversations started by username
- Supabase-backed message history and realtime incoming messages
- Private sequential UIDs for normal accounts
- Admin role gate and moderation dashboard for explicitly reported messages
- Audit records for admin report review
- Responsive dark interface

## Required Supabase setup
1. Configure Email Auth and disable email confirmation because usernames are mapped to internal, non-deliverable login addresses.
2. Run `supabase/schema.sql` in the Supabase SQL Editor.
3. Follow `SUPABASE_SETUP.md` to create the `admin` account and assign its admin role before normal users register.
4. Keep the service-role key out of browser files. Only the publishable key belongs in `config.js`.

## Privacy and security
Conversation reads and message sends are protected by Row Level Security. Admin moderation is limited to user-reported messages, and report access is audited. This build does not offer unrestricted admin access to private chats. It is not end-to-end encrypted.

## Not implemented yet
Group chats, file/media uploads, voice/video calls, typing indicators, read receipts, account recovery, and end-to-end encryption.
