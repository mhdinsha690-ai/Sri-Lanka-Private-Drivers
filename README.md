# Euro Asia | Sri Lanka Private Driver — Travel Operations Platform

Built from **Platform Spec v2**. One app for the whole guest journey: new entry → greeting → quotation link → inquiry → confirmation → confirmation details → agreement PDF → all done, with drivers, reminders, payments and reports.

| Layer | Choice |
|---|---|
| App | Next.js 16 (App Router, TypeScript, server actions), React 19 |
| Styling | Tailwind CSS v4 — theme tokens live in `src/app/globals.css` (`@theme`) |
| Database / auth | Supabase (Postgres + Auth + Row Level Security) |
| Files | Backblaze B2 through its S3 API, private bucket, signed URLs |
| Maps | Leaflet + OpenStreetMap on the web; drawn Sri Lanka map in PDFs |
| PDFs | `@react-pdf/renderer` (quotation and tour agreement) |
| Hosting | Vercel, with Vercel Cron for the daily reminder job |

---

## Try it first: demo mode (no Supabase needed)

Runs the real app on this computer with sample cases, a booking, drivers and reminders.

```bash
brew install postgresql@17 postgrest
```

```bash
npm run demo
```

Open http://localhost:3000 and log in as `inshaf` / `Inshaf@123` (Admin), or `nimali`, `ruwan`, `dilani`, `kamal` with `demo1234` (Booking staff, Operations, Accountant, Driver). Everything you do is saved in `.demo/`; `npm run demo -- --reset` starts over. Photo uploads need B2, so they are off in the demo. The demo files (`demo/`, `scripts/demo.mjs`) are never used by the real deployment.

## 1. Set up Supabase

1. Create a Supabase project.
2. Open **SQL Editor → New query**, paste the whole of [`supabase/schema.sql`](supabase/schema.sql) and press **Run**. It runs in one transaction and creates every table, function, trigger, RLS policy and the starting data (5 roles, 32 permissions, 24 places, 3 itinerary templates, 6 vehicle types, terms v1, 7 message templates, reminder rules).
3. **Authentication → Providers → Email**: turn **off** “Allow new users to sign up”. Logins are only created by Admin (server side, with the service-role key).
4. **Project Settings → API**: copy the URL, the anon key and the service-role key.

To wipe a test project and start again, run [`supabase/reset.sql`](supabase/reset.sql) and then `schema.sql` again. **Never run `reset.sql` on production** — it drops every table.

## 2. Configure the app

```bash
cp .env.example .env.local
```

Fill in `.env.local` (every variable is explained in [`.env.example`](.env.example)). The service-role key and the B2 key are **server only** — never prefix them with `NEXT_PUBLIC_`.

```bash
npm install
```

```bash
npm run create-admin -- admin "Your Name"
```

This prints a username and a temporary password. Log in at `/login`; you will be asked to choose your own password.

```bash
npm run dev
```

Open http://localhost:3000.

## 3. Backblaze B2 (photos and PDFs)

1. Create a **private** bucket and an application key limited to that bucket.
2. Put the endpoint (e.g. `https://s3.eu-central-003.backblazeb2.com`), region (`eu-central-003`), bucket name, key ID and key in `.env.local`.
3. Allow the browser to upload directly (signed PUT). With the B2 CLI:

```bash
b2 bucket update --cors-rules '[{"corsRuleName":"app","allowedOrigins":["https://YOUR-APP.vercel.app","http://localhost:3000"],"allowedOperations":["s3_put","s3_get","s3_head"],"allowedHeaders":["content-type"],"exposeHeaders":["etag"],"maxAgeSeconds":3600}]' YOUR-BUCKET allPrivate
```

Without B2 the app still works; photo and file uploads are simply unavailable.

## 4. Deploy to Vercel

1. Import the project in Vercel and add the same environment variables (set `NEXT_PUBLIC_APP_URL` to the real address).
2. Set `CRON_SECRET` to a long random string. [`vercel.json`](vercel.json) runs `/api/cron/reminders` every day at 00:30 UTC (06:00 in Sri Lanka). Vercel sends the secret automatically.
3. In the app go to **Admin → Settings** and set the app address, brand contact details and logos.

The daily job expires old quotation links, moves tours to *ongoing* / *completed*, and creates reminders from the rules (each reminder only once). **Admin → Reminders → Run the daily job now** runs it by hand.

---

## How it works

**Logins.** Workers log in with a username. Behind it is a hidden email (`username@workers.euroasia.internal`) that nobody sees. Admin creates accounts with a temporary password; the worker must change it on first login. Five failed attempts lock the username for 15 minutes. Idle sessions log out after `NEXT_PUBLIC_IDLE_MINUTES`.

**Roles and permissions.** Admin, Booking staff, Operations, Accountant and Driver to start with. Admin can add roles and tick permissions (**Admin → Roles**). Every check is enforced in the database (RLS and function guards), not only in the UI.

**The 8 stages.** Stage changes and hand-offs only happen through database functions, so every move is written to the case timeline (append-only — nothing is deleted). Each stage has an owning role (**Admin → Settings**), and the case moves to that role automatically. Some moves are automatic: copying the greeting moves *New entry → Greetings*; sending a quotation moves to *Quotation*; a guest question moves to *Inquiry*; acceptance moves to *Confirmation*; confirming the booking moves to *Confirmation details*. Sending the agreement is recorded on the timeline; staff then move the case to *All done* (**Move stage**).

**Quotations.** The 5-step builder (Trip, Places, Vehicle & driver, Price, Review) creates a version with a private link `/q/<token>`. Staff see when the guest opens it. A new version replaces the old link — the old link sends the guest to the newest. Guests can accept (typed name), ask a question or decline. Clashing drivers and vehicles are flagged.

**Bookings.** Confirming an accepted quotation creates the tour number (`EA-26-1001`), copies the stops into an editable itinerary and notifies the driver. Operations fill the confirmation details, assign the driver and vehicle, and send the agreement PDF and the tracking link `/track/<token>`.

**Drivers** see only their own tours, never the total price — only the amount still to collect. They tick stops as done (the guest sees progress live), edit times and notes, and record cash they collect for the accountant to confirm. New drivers can register themselves through a one-time invite link (`/driver-form/<token>`); what they send waits for approval.

**Guest pages** (`/q`, `/track`, `/driver-form`) never read tables. They call a few database functions that return only what the guest may see.

## Routes

| Area | Routes |
|---|---|
| Staff | `/dashboard`, `/cases`, `/cases/new`, `/cases/[id]`, `/quotations`, `/quotations/new`, `/quotations/[id]`, `/bookings`, `/bookings/[id]`, `/payments`, `/notifications`, `/profile` |
| Driver | `/tours`, `/tours/[id]` |
| Admin | `/admin` + `workers`, `roles`, `places`, `templates`, `vehicles`, `drivers`, `invites`, `messages`, `terms`, `reminders`, `reports`, `audit`, `settings` |
| Guest | `/q/[token]`, `/track/[token]`, `/driver-form/[token]` |
| API | `/api/admin/workers`, `/api/uploads/sign`, `/api/files`, `/api/quotations/[id]/pdf`, `/api/bookings/[id]/pdf`, `/api/public/quotations/[token]/pdf`, `/api/reports/payments` (CSV), `/api/cron/reminders` |

## Project layout

```
supabase/schema.sql      the database run file (tables, RLS, functions, triggers, seed data)
supabase/reset.sql       drops everything (test projects only)
scripts/create-admin.mjs creates the first Admin login
src/proxy.ts             session refresh + login redirect (Next.js 16 "proxy", formerly middleware)
src/app/(app)/...        signed-in pages
src/app/q|track|driver-form/...  guest pages
src/lib/actions/*.ts     server actions
src/lib/pdf/document.tsx quotation and agreement PDF
src/components/*.tsx     UI, maps, uploads, pipeline, shell
```

## Decisions made where the spec left a choice

- **Reminder targets** are stored as an array of role ids on each rule (`target_role_ids`), plus “assigned driver” and “case owner” switches, instead of a separate join table.
- **Road distances** are estimates: straight line × 1.3, and labelled as estimates in the app and the PDF.
- **WhatsApp** is not automated. The app prepares the text and opens `wa.me`; the timeline records that it was sent.
- **Passport numbers** are never stored. Confirmation details keep names, flights, pickup and hotel only.
- **Payments in a different currency** than the booking are recorded, but the balance is counted in the booking currency only.
- **Next.js 16** renamed `middleware.ts` to `proxy.ts`; Tailwind v4 keeps the theme in CSS instead of `tailwind.config.ts`.

## What was checked

- `schema.sql` was run on a clean PostgreSQL 17 with a stub of Supabase's `auth` schema, then a full end-to-end flow test: new entry → hand-off → quotation v1 → guest view, question and accept → booking `EA-26-1001` → driver ticks, edits and collects payment → accountant confirms → change request → reminders (no duplicates) → daily job → invite form → lost/all-done rules. RLS was checked for each role (drivers cannot read bookings or prices, guests cannot read tables, Operations cannot change prices).
- `reset.sql` followed by `schema.sql` runs cleanly.
- `npm run typecheck` and `npm run build` pass.
- Both PDFs were rendered from database output and checked visually.

Not yet tested against a live Supabase project, real B2 bucket or Vercel deployment — do a test run there (create admin, a worker per role, one full case) before going live.
