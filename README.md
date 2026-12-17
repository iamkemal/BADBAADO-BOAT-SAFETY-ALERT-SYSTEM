# Badbaado Fishing Boat Safety Alert System

A responsive React/TypeScript application for fishermen, boat owners, family members, and administrators. It includes role dashboards, boat registration, GPS capture, offline queue states, SOS history, location freshness, a map-style location view, weather unavailable states, notifications, and manual subscription/payment views.

The default operating area is Bosaso, Bari, Somalia, with the map centered on the northern Bari coast covering Bosaso, Qandala, and Caluula. The weather forecast uses Bosaso coordinates; GPS records still use the device's actual permitted location.

For a team/interviewer overview, implementation boundaries, production-readiness checklist, and recommended screenshots, see [System Documentation](docs/SYSTEM_DOCUMENTATION.md).

## Technology

- React 19, TypeScript, Vite
- React Router
- Supabase PostgreSQL/authentication target
- Capacitor for Android
- Browser Geolocation API
- Local device storage for the runnable demo

## Run locally

```powershell
$env:PATH = "C:\Program Files\nodejs;" + $env:PATH
npm install
npm run dev
```

Open the displayed local URL to preview the local demo. Demo role selection is for UI preview only: demo sign-in does not verify credentials, passwords are never saved, and local browser storage is not a production identity or database.

## Production backend

1. Create a Supabase project.
2. Copy `.env.example` to `.env` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
3. Apply every SQL migration in `supabase/migrations` in filename order with the Supabase CLI or SQL editor.
4. Enable email confirmation and configure the site URL, `/login` redirect URL, and email templates.
5. Configure the hosted password policy to require at least 12 characters and a strong mix of character types. Enable breached-password checks where available; client-side checks are only an additional guard.
6. Browser registration offers fisherman, boat owner, and family roles only. The profile role is read from Supabase after sign-in; never accept a role from the sign-in form or trust browser storage as authorization.
7. Create or promote administrator accounts only through a trusted, privileged operational process. Never put a Supabase service-role key in the browser or allow public admin registration.
8. Replace remaining local demo business-record paths with Supabase queries and server-side authorization.

The migrations create users, roles, boats, assignments, family links, location records, emergency alerts, weather snapshots, notifications, subscriptions, and audit records. The latest-location RPC runs as the authenticated caller and is filtered by the existing boat/location Row-Level Security policies. The auth trigger maps unsupported self-selected roles (including administrator) to fisherman; role changes are not granted to authenticated users. Email addresses may use Gmail or another provider; the app validates normal email syntax and does not require a Gmail-only address.

## Android

```powershell
npm run build
npx cap add android
npx cap sync android
npx cap open android
```

Android builds require Android Studio and a configured Android SDK/JDK. Add GPS permissions to `AndroidManifest.xml` before release. Foreground GPS capture is implemented. Native background tracking and SQLite queue synchronization remain platform integration work:

- `@capacitor/geolocation`
- `@capacitor-community/sqlite`
- `@capacitor/network`

## Offline and safety behavior

- GPS is obtained only with browser/device permission.
- A reading is marked pending when no network is available.
- Remote dashboards show server-confirmed locations.
- Outdated locations are identified from the synchronization timestamp.
- SOS requests receive pending or server-confirmed status.
- Offline SOS records remain local until synchronization succeeds.
- The application does not claim guaranteed real-time offshore tracking without connectivity.

## Feature status

Implemented and runnable:

- Responsive local-demo role selection and role dashboards
- Supabase sign-in, sign-up, password reset/update, active-profile role lookup, and session revalidation when configured
- Public registration limited to fisherman, boat owner, and family member; admin accounts require privileged provisioning
- Client-side email normalization/validation and signup password-strength checks (12-128 characters, upper/lowercase, digit, symbol)
- Live weather via Open-Meteo with unavailable-data fallback
- Bosaso-centered weather forecast and OpenStreetMap view focused on the Bosaso-Qandala-Caluula coast, with a local boat freshness legend
- Boat-location refresh loads authorized boats and their latest server-confirmed GPS reports when Supabase is configured; demo locations remain clearly marked as local
- Fisherman GPS capture and local location queue
- Offline/online SOS status
- Boat registration and fleet views
- Editable profile and emergency contact details
- Family, owner, fisherman, and admin dashboard distinctions
- Boat location freshness states
- Map-style location display
- Emergency and notification histories
- Manual payment/subscription screens
- English/Somali selector
- Supabase schema and RLS migration

Remaining production work:

- Replace remaining local demo business records and profile edits with Supabase-backed operations
- Native Capacitor SQLite and background synchronization
- Real map tile markers and native offline tile fallback
- Weather API provider and credentials
- Push notification infrastructure
- Configure and verify hosted email confirmation and password security settings
- Real payment gateway (intentionally omitted)
- Automated integration and E2E tests
