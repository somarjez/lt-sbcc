# IPON Tracker

## Setup
1. Create a project at supabase.com. In SQL Editor run `supabase/schema.sql`.
2. To import your history, run `seed.sql` (kept outside this repo; do not commit it).
3. Authentication: turn off new user sign-ups, then add your user (email + password).
4. SQL Editor: `insert into admins select id from auth.users where email = 'you@example.com';`
5. Put your project URL and publishable key in `config.js`.

## Deploy
Push to GitHub, then Settings > Pages > Deploy from a branch > `main` / root.

    git init && git add . && git commit -m "IPON Tracker"
    git branch -M main
    git remote add origin https://github.com/USER/ipon-tracker.git
    git push -u origin main

Member names, amounts and expense items are visible to anyone with the link.
Free Supabase projects pause after a period of inactivity; resume them from the dashboard.
