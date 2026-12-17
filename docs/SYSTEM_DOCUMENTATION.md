# Badbaado Boat Safety Alert System

## System overview

Badbaado is a responsive web application prototype for fishing-boat safety operations in Puntland, Somalia. Its intended users are fishermen, boat owners, family members, and administrators. The operating-area presentation is centered on Bosaso and the Bari coast, including Qandala and Caluula.

The interface brings together role-oriented dashboards, boat and GPS views, an SOS workflow, weather information, notifications, profile settings, and English/Somali language selection. The project is designed to grow into a connected safety service; the current local demo must not be presented as a deployed emergency-response or live-tracking service.

### Intended outcomes

- Give a fisherman a clear way to view the safety dashboard, capture a device GPS reading, and start an SOS workflow.
- Let a boat owner review a fleet view and submit boat details for review.
- Provide family and administrator-oriented views for safety information and system workflows.
- Make the experience usable on desktop and mobile, with the working area and language made visible in the interface.
- Keep demo data distinct from server-confirmed data so users are not misled about boat positions.

## Current implementation

| Area | What is present | Important boundary |
|---|---|---|
| Application | React 19, TypeScript, Vite, and React Router single-page application. | This repository is a frontend application with a backend integration target, not a fully deployed service. |
| Roles and access | Fisherman, boat-owner, family, and administrator views; Supabase Auth/profile validation is used when configured. | Without Supabase credentials the role picker is a local preview. It does not authenticate an identity or enforce production permissions. |
| Local demo data | Boats, notifications, profile edits, link states, and selected workflows use browser storage. | Browser storage is device-local demonstration state, not shared or authoritative records. Admin screens also label their sample data. |
| Boat locations | Map-style view, location freshness indicators, and a refresh action. | Without an authenticated configured Supabase project, the map uses local samples. With a backend, refresh requests authorized boats and their latest server-confirmed GPS reports. |
| Device GPS | The browser Geolocation API can capture a reading after permission is granted. | Current client behavior stores the reading in a local pending queue and explicitly indicates it was not uploaded. No live location is sent from this button in the current frontend. |
| SOS | Confirmation and status workflow, with GPS capture attempted and local history/status handling. | An on-screen SOS is not a dispatched emergency call. It is not delivered to contacts unless a real backend, notification delivery, and response operation are implemented and verified. |
| Weather | Fetches current conditions for Bosaso from Open-Meteo and displays an unavailable state if the service fails. | Requires connectivity; the app does not guarantee a marine forecast or navigational warning. |
| Localization and layout | English/Somali toggle and responsive layouts, including narrow-screen behavior. | Translation coverage and visual behavior should be checked for each release. |
| Supabase foundation | SQL schema, role/profile trigger, row-level security policies, authenticated location/SOS RPCs, and latest-location RPC migration. | The schema and UI are not a complete end-to-end production integration. Configure a project, apply migrations, and validate authenticated operations before claiming live service. |
| Android | Capacitor configuration and Android project/dependencies are present. | Native GPS permissions, native background location, reliable offline synchronization, and release validation remain to be completed. |

### Location refresh: what “latest” means

When Supabase is configured and the user has an authenticated session, the dashboard queries boats visible to that user under Row-Level Security, then calls `get_latest_boat_locations`. That SQL function selects the newest `server_confirmed` location record per boat. A boat with no qualifying report can still appear without coordinates. The refresh button cannot locate a boat on its own: a device must first capture and successfully upload a GPS report through a completed, authorized ingestion flow.

At the time this documentation was prepared, this workspace has no `.env` configuration for Supabase. Therefore the local app should display its local-demo state and explain that sample locations are not live data. The hosted database, authentication, RLS behavior, and server refresh have not been verified against a real project.

## Architecture and data boundaries

```text
Browser / (future) Capacitor app
  ├─ React UI, navigation, English/Somali strings
  ├─ Browser storage for local demo records and pending UI state
  ├─ Browser Geolocation API for a user-approved device reading
  ├─ Open-Meteo request for Bosaso weather
  └─ Supabase client (only when URL and anon/publishable key are configured)
       ├─ Supabase Auth and profiles
       ├─ PostgreSQL tables protected by RLS
       └─ Authenticated RPCs for location/SOS submission and latest locations
```

The browser Supabase key is a public client key; access control must come from correctly configured authentication and database policies. Never place a service-role key, database password, or other privileged secret in frontend code, `.env` values prefixed with `VITE_`, screenshots, or a public repository.

### Key project files

- `src/App.tsx` — routes, role-aware screens, demo workflows, weather, location display/refresh, GPS capture, and SOS UI.
- `src/App.css` and `src/index.css` — responsive layout, ocean-inspired brand palette, and glass-style panels.
- `src/i18n.tsx` — English and Somali interface text.
- `src/lib/supabase.ts` — creates the optional Supabase client from environment variables.
- `supabase/migrations/20261216000000_initial_schema.sql` — initial tables, policies, triggers, and RPCs.
- `supabase/migrations/20261217000000_latest_boat_location_refresh.sql` — authenticated latest-confirmed-location RPC.
- `README.md` — setup instructions and a concise feature/production-status summary.

## Running and reviewing the local demo

From the project root in PowerShell:

```powershell
npm install
npm run dev
```

Open the local URL printed by Vite. To check code health:

```powershell
npm run lint
npm run build
```

The production backend setup, including environment variables and applying migrations in filename order, is described in the root [README](../README.md). Do not add a populated `.env` file to screenshots or source control.

## Security, safety, and production readiness

### Already represented in the project

- Public registration UI excludes administrator self-registration.
- When Supabase is configured, the application obtains the account role from the service profile rather than trusting a selected login role.
- Signup/password-update UI applies client-side password checks; the README recommends server-side password policy and breached-password checks.
- SQL migrations define RLS policies and restrict execution of sensitive RPCs to authenticated users.
- Local UI messaging distinguishes local GPS/demo records from data confirmed by a server.

### Required before a real operational deployment

1. Configure and own a Supabase project; set its URL and client-safe anon/publishable key locally.
2. Apply migrations in order and test every role against the intended RLS access matrix. Confirm that users cannot read boats, profiles, or positions outside their authorized relationships.
3. Finish the real GPS upload/synchronization path. Verify report validation, boat/fisherman assignment, timestamps, retry behavior, duplicate/idempotency handling, and server confirmation.
4. Implement and test real SOS delivery, acknowledgements, escalation, monitoring, and an operational response plan. Do not equate a queued UI record with a delivered alert.
5. Complete native Android permission and background/offline behavior, then test on actual supported devices and networks.
6. Configure production authentication settings, email confirmation, password policy, redirect URLs, backups, logs, abuse monitoring, and incident handling.
7. Review privacy and consent requirements for collecting, retaining, and sharing GPS coordinates and emergency-contact information.
8. Add automated unit/integration/end-to-end tests, accessibility checks, and operational monitoring before production release.
9. Validate weather source suitability and clearly communicate data freshness and limitations to users at sea.

This software is not a substitute for maritime radio, local emergency services, a vessel's required safety equipment, or an approved rescue coordination service.

## Screenshot plan for team and interview sharing

Capture screenshots from the local demo with the browser at a useful desktop size (for example 1440 × 900), and capture one mobile-sized view (for example 390 × 844). Use realistic but fictional names/boats. Keep the application window and page content legible; crop browser chrome if the destination allows it. Do not expose credentials, account email addresses, private GPS coordinates, personal phone numbers, or real emergency details.

### Recommended set, in presentation order

1. **Product overview — fisherman dashboard**
   - Show the greeting, Bosaso/Bari operating-area strip, safety metrics, map-style boat panel, weather card, and SOS entry point.
   - Best first image for a slide, portfolio, or README because it communicates the product at a glance.
   - Caption suggestion: “Role-oriented safety overview for the Bosaso–Qandala–Caluula coast.”

2. **Location transparency — map and refresh state**
   - Include the “Boat locations” heading, local-demo/server badge, refresh button, and the status message.
   - For the current unconfigured demo, leave the “local sample locations are not live data” notice visible. This makes the prototype boundary clear.
   - Only show a “server confirmed” state after configuring a real backend and verifying the returned data; do not mock or relabel local samples as live.

3. **Emergency flow — SOS confirmation**
   - Open the SOS confirmation dialog without submitting it.
   - Capture the warning text explaining that the request is not delivered to contacts until a server confirms receipt.
   - Do not click the final confirmation action merely to produce a screenshot; never use real contact details or coordinates.

4. **Fleet workflow — boat registry**
   - Show the fleet list and, in a separate image if useful, the registration form with its “under review” behavior.
   - Use fictional boat names and registration numbers. The local demo form is not a shared production registry.

5. **Localization — Somali dashboard**
   - Switch the interface to Somali and capture the dashboard or boat-location panel.
   - Keep the same page/viewport as the English shot where practical to make the localization comparison meaningful.

6. **Responsive design — mobile dashboard**
   - Use browser responsive mode or a device viewport and capture the dashboard header, refresh control, and content without horizontal scrolling.
   - This is evidence of layout adaptation, not evidence that native Android background tracking is complete.

7. **Administration — clearly labeled sample workspace**
   - If useful for an interview, capture the administrator overview or user management view with the sample-data banner visible.
   - Avoid implying that sample users, payment statuses, or administrative actions are backed by a hosted service.

### Screenshot checklist

- Prefer one strong dashboard image plus three to five supporting views over a large, repetitive gallery.
- Ensure text is readable and the intended control/status is not obscured by a menu or tooltip.
- Show loading, unavailable, local, or confirmed states honestly; do not present a transient state as a successful integration.
- Use only fictitious information. Blur or crop anything sensitive before sharing outside the team.
- Add a short caption that explains both the user value and, where relevant, the demo limitation.

## Short presentation narrative

> “Badbaado is a responsive boat-safety application concept for Puntland’s Bari coast. It brings role-specific safety views, boat records, GPS and SOS workflows, weather, and Somali/English UI into one interface. The current build is a runnable frontend prototype with a Supabase schema and access-control foundation. Local demo data is labeled separately from server-confirmed locations; real GPS upload, emergency dispatch, and production operations still need backend configuration, integration, and field validation.”

## Version and status

This document describes the current workspace implementation, not a promise of production service availability. Update the implementation table and production checklist whenever a backend integration or safety-critical workflow is completed and verified.
