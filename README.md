# Corporate Secret Santa 2026
React + Vite + Tailwind + Framer Motion on Supabase (Postgres, Auth, RLS).

## Setup
1. Create a Supabase project. In the SQL editor, run `supabase/schema.sql`.
2. Authentication > Users: add an admin (email + password). Then run: `insert into admin_users values ('<that user uuid>');`
3. `cp .env.example .env` and fill in the project URL and anon key.
4. `npm install && npm run dev` (employees at `/`, admin at `/#admin`).
5. Admin: create event, upload employees (columns: Employee ID, Employee Name, Email, Personal PIN optional), save the generated PINs CSV, then Start game.
6. Deploy: `npm run build`, host `dist/` on Netlify/Vercel/Cloudflare Pages with the two env vars. Disable public sign-ups in Supabase Auth settings.

## Security model
- Every table has RLS enabled; only users in `admin_users` can read or write them. The anon key can only call `employee_login` and `employee_reveal`.
- PINs are bcrypt-hashed (pgcrypto). 5 failed attempts per name in 15 minutes locks that name.
- The draw runs once inside `start_game` (a single database transaction): random order, each person gives to the next, last to first. This is a valid derangement, so no self-assignment, no duplicate recipients, nobody left out. The unique constraints enforce this at the database level. Refreshing never redraws.
- Employees can only retrieve their own recipient; the full list is only readable by admins.
