# LetsChat

A responsive, dark-themed messaging UI starter with a Spline 3D scene. It uses plain HTML, CSS and JavaScript — no Node.js, build step or package installation required.

## Run it
1. Extract `LetsChat.zip`.
2. Open the `LetsChat` folder.
3. Open `index.html` in a modern browser.

For the best experience, use a local static web server or deploy the folder to Netlify/Vercel/GitHub Pages. No build command is needed; the publish/output directory is the project root.

## Included
- Responsive desktop and mobile chat layout
- Search, All / Unread / Groups filters
- Demo conversations and message composer
- Demo chats and messages saved in this browser with localStorage
- File selection UI (not uploaded)
- Embedded NOVA Spline 3D scene

## Important: current limitations
This ZIP is a **front-end demo/starter**, not a production messaging service. Messages are stored only in the current browser. There is no real account creation, server-side database, cross-device sync, real-time messaging, group membership, media upload, voice/video calling, or end-to-end encryption yet. The call and account buttons show a notice rather than pretending those systems are connected.

## What is required for a real messenger
Connect a backend such as Supabase and configure:
- Authentication and user profiles
- Conversations, members and message tables
- Row Level Security policies
- Realtime message subscriptions and presence
- Private file storage and upload rules
- Server-side authorization and abuse controls

Do not put service-role keys or private secrets in browser JavaScript. A production deployment should use HTTPS and carefully tested database security policies.

## Deploy
Upload the extracted files to a new GitHub repository, then import that repository into Vercel or Netlify. Set the project to a static site with no build command and `.` as the output/publish directory.

## 3D scene
The scene is embedded from Spline:
https://my.spline.design/nova3dmessengerexperience-OQOnmXSflBpL6FdxOH234D0y/
The embedded scene requires an internet connection and may be subject to Spline's availability and publishing settings.
