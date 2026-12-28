# SchoolConnect Kenya

Responsive school communication and management application for Kenya.

## Current architecture

- Existing sign-in, role-aware dashboard and school data queries use Supabase.
- Firebase SDK is initialized separately in `src/firebase.js` for planned Firebase services.
- Firebase initialization does not migrate Supabase users or replace the existing sign-in flow.
- Never commit Firebase Admin credentials, service-role keys, or other private secrets.

## Firebase project

The browser Firebase configuration is in `src/firebase.js`. Firebase web config values identify the project; access must still be protected by Firebase Authentication and Firestore Security Rules.

Configured SDK modules:
- Firebase Authentication client
- Cloud Firestore client
- Analytics when supported
- Messaging capability detection

Push notifications are not fully configured yet. They require a web push VAPID key, a Firebase messaging service worker, notification permission, and appropriate security/rules setup.

## Existing Supabase backend

The current app uses Supabase project `zbgefxsshxcaqnemijfq`. Existing users and the `profiles` table remain the source for login and role checks. Do not change this until a deliberate migration plan is completed.

## Run locally

```bash
npm install
npm run dev
```

Create a production build:

```bash
npm run build
```

## Important remaining work

1. Decide whether Supabase remains the primary database or whether data will be migrated to Firestore.
2. Configure Firebase Authentication providers only if/when migrating accounts.
3. Add Firestore security rules and test role-based access before writing school data.
4. Configure FCM VAPID key and service worker before enabling push notifications.
5. Complete secure provisioning, student-photo storage, school administration, fee workflows, messaging, alerts and calendar.
