# Corporate Secret Santa 2026
React + Vite + Tailwind + Framer Motion on Supabase (Postgres, Auth, RLS).

## Setup
1. Create a Supabase project. In its SQL Editor, run `supabase/schema.sql`.
2. In Supabase Authentication > Users, add the admin account (email + password). Copy that user's UUID and run `insert into admin_users values ('<that user uuid>');` in the SQL Editor.
3. Copy the Supabase Project URL and publishable/anon key from Project Settings > API. Never use the `service_role` or secret key in the browser.
4. For local development, copy `.env.example` to `.env` and fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`; then run `npm install && npm run dev` (employees at `/`, admin at `/#admin`).
5. Admin: create an event, upload employees (columns: Employee ID, Employee Name, Email, Personal PIN optional), save the generated PINs CSV, then Start game.
6. To host free on Render, create a Blueprint from this GitHub repo. Enter the Supabase URL and publishable/anon key when prompted. Render builds the Vite app and provides the live site URL. Disable public sign-ups in Supabase Auth settings after creating the admin.

## Security model
- Every table has RLS enabled; only users in `admin_users` can read or write them. The anon key can only call `employee_login` and `employee_reveal`.
- PINs are bcrypt-hashed (pgcrypto). 5 failed attempts per name in 15 minutes locks that name.
- The draw runs once inside `start_game` (a single database transaction): random order, each person gives to the next, last to first. This is a valid derangement, so no self-assignment, no duplicate recipients, nobody left out. The unique constraints enforce this at the database level. Refreshing never redraws.
- Employees can only retrieve their own recipient; the full list is only readable by admins.
