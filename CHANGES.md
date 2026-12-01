# Company dashboard: sign-in on the Next.js server (27 Nov)

Unzip into the company repo (it keeps the same folders) and overwrite.

New (server side, Next.js server):
- src/proxy.ts, src/app/api/backend/[...path]/route.ts
- src/lib/auth/{cookies,backend,session,company-session,actions}.ts
- src/lib/api/server.ts (apiFetch, for the server pages), src/lib/realtime/actions.ts (socket ticket)
- src/types/{api,auth}.ts

Changed:
- next.config.ts (no more output: 'export'), .env.example
- src/store/StoreProvider.tsx, src/store/api/baseApi.ts
- src/store/features/auth/{authSlice,authApi,authSession}.ts
- src/store/features/feedback/feedbackApi.ts
- src/store/features/notifications/NotificationLiveUpdates.tsx

Delete: src/store/features/auth/authStorage.ts

Then:
1. npm i server-only
2. .env.local and Vercel (Production + Preview): API_BASE_URL=https://trukkas-backend.onrender.com/api/v1 (no NEXT_PUBLIC_). Remove NEXT_PUBLIC_API_BASE_URL.
3. Still needed from the repo (not seen yet): src/store/store.ts and src/app/layout.tsx.
