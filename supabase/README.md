# Plug-and-play backend (Supabase)

The app runs on **local demo data** until both `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`
are set. Set them and it switches to the real backend. No code changes.

## Setup (about 20 minutes, free tier is enough)

1. **Create a project** at supabase.com (region: Frankfurt).
2. **Database:** SQL Editor > paste all of `supabase/schema.sql` > Run. Safe to re-run.
3. **Auth settings** (Authentication > ...):
   - Providers > Email: **Confirm email = ON**, minimum password length 8 (staff: use a long passphrase).
   - URL Configuration: Site URL and redirect = `https://kryshn7777.github.io/SRH_3D-printing_demo/`
     (add `http://localhost:5173/` for development).
   - **Custom SMTP** (SRH mail relay, Resend, ...). The built-in sender allows ~2 emails/hour and only
     delivers to project members, so real students would never get a confirmation mail.
   - **CAPTCHA: leave it off until the CAPTCHA follow-up.** Supabase's CAPTCHA also guards password
     sign-in, which the `login` function uses for the website and the lab PC, and neither sends a
     captcha token yet, so switching it on would break every login. Until then the `login` function's
     rate limits and custom SMTP are the guard against fake sign-ups.
4. **Staff accounts (important).** Staff addresses can only be registered with a one-time invitation
   code, so a stranger cannot pre-register the approver's mailbox and set its password. For each person:
   ```sql
   update public.staff_roles
      set enrol_code = replace(gen_random_uuid()::text, '-', '')
    where email = 'ajinkya.keskar@srh-berlin.de';
   select email, enrol_code from public.staff_roles;   -- send the code to that person privately
   ```
   They open the app > Sign up > "I am staff", enter name, SRH email, password and the code, then click
   the confirmation mail. The code is wiped when used. Change the two default emails in `staff_roles`
   to the real ones first. Deleting a row from `staff_roles` also deactivates that person's account.
5. **Printers:** replace the example addresses in `printer_endpoints` (staff-only table).
6. **Login function:** Edge Functions > New function `login` > paste `supabase/functions/login/index.ts` > Deploy.
   Optional secret `ALLOWED_ORIGINS=https://kryshn7777.github.io,http://localhost:5173`.
   Afterwards confirm it sees the real client IP: send a request with a fake `X-Forwarded-For: 1.2.3.4`
   and check that the stored `ip:` key in `private.rate_limits` is your address, not `1.2.3.4`.
7. **Connect the app:** Project Settings > API. Copy *Project URL* and the *anon* key.
   - Local: `cp .env.example .env.local` and fill both.
   - Hosted: GitHub repo > Settings > Secrets and variables > Actions > **Variables** >
     `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, then re-run the deploy workflow.
   The anon key is public by design. **Never** put the `service_role` key in the app or the repo.
8. **Files on BST-Cloud.** Models and estimate screenshots are stored encrypted on BST-Cloud by the
   `files` function. The professor's login is never stored:
   1. The professor logs in at `https://cloud.bstsrhberlin.com`, creates a folder `3d-printing`, and
      creates a **share link** for it with **Allow upload and editing** and a **password**. The token is
      the last part of the link (`.../s/<token>`).
   2. On your own machine, check the link works over WebDAV (expect `207`):
      `curl -s -o /dev/null -w "%{http_code}" -u "anonymous:<share password>" -X PROPFIND -H "Depth: 1" https://cloud.bstsrhberlin.com/public.php/dav/files/<token>/`
      If you get `401`, retry with the token instead of `anonymous`; whichever works is the user below.
      If BST-Cloud does not allow upload links, use an app password instead (Settings > Security >
      Devices & sessions): root `https://cloud.bstsrhberlin.com/remote.php/dav/files/<user>/3d-printing`,
      user = the Nextcloud user name, password = the app password.
   3. Generate the encryption key and **save it in a password manager** (lose it and every stored file
      is unreadable): `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`
   4. Edge Functions > Secrets: `NEXTCLOUD_DAV_ROOT=https://cloud.bstsrhberlin.com/public.php/dav/files/<token>`,
      `NEXTCLOUD_DAV_USER=anonymous`, `NEXTCLOUD_DAV_PASSWORD=<share password>`, `FILES_ENCRYPTION_KEY=<key>`.
   5. Deploy the function `files` with both files from `supabase/functions/files/` (`index.ts`,
      `crypto.ts`): `npx supabase functions deploy files --project-ref <ref>`, or in the dashboard editor
      add both files. Leave **Verify JWT** on.
   6. Re-run `schema.sql`. Then upload a model on the website and check that the copy in the
      `3d-printing` folder is unreadable (encrypted) while the website still shows the 3D preview.
9. **Lab PC:** see `local-client/README.md` (it needs only the Project URL and anon key).

## What protects it

| Layer | Measure |
|---|---|
| Data | Row Level Security on every table; students see only their own rows; printer addresses staff-only; future tables are closed to the API roles by default |
| Roles | From the `staff_roles` allowlist on email confirmation, only for accounts created with the invitation code; never from user-supplied data. Unconfirmed staff accounts cannot have their password overwritten |
| Writes | Requests, reviews, revokes go through `SECURITY DEFINER` functions (`search_path = ''`) that re-check role, ownership and state |
| Rate limits | `create_request` 20/h, reviews 120/h, writes 300/h, uploads 20/h per user (`P0429 rate_limited`) |
| Login | Edge function: attempts counted *before* the password check (atomic, parallel requests cannot bypass), 6 per 15 min per (id, IP), 30 per id, 40 per IP; fails closed; generic error; email never returned |
| Files | Stored on BST-Cloud, AES-256-GCM encrypted by the `files` function (key only in Supabase secrets). `public.reserve_upload` checks role, type (`.stl/.3mf/.obj`, PNG), size (50 MB / 5 MB) and quota (20/h, 150 MB per user); reads only by the owner or a professor (`public.can_read_file`); served as `octet-stream` |
| Print estimates | Screenshot stored like models (PNG only, 5 MB, same quota); rows validated and cleaned by `private.clean_estimate`; required on every submit path. Values are student-supplied and information-only |
| Audit | `audit_log` is append-only; actors/timestamps are stamped by the server; CSV export neutralises spreadsheet formulas |
| Browser | Strict CSP (connect-src only this site + your Supabase project) |

## Updating an existing project

Re-run `supabase/schema.sql` in the SQL editor after pulling new versions. It is safe to run again and
adds what is missing (for example the print-estimate columns and the `private.files` table).

## Known limits (read before launch)

- **Password guessing straight at Supabase Auth.** The project URL and anon key are public, so anyone can
  call `/auth/v1/token` directly and bypass the login function's lockout. Supabase itself caps this at
  about 150 tries / 5 min per IP. So **staff must use a long unique passphrase**. Stronger: require TOTP
  for staff and add `(select auth.jwt() ->> 'aal') = 'aal2'` to the staff checks in `private.user_role()`.
- **Shared Auth rate bucket.** The login function calls Auth from the server, so Auth sees one IP and
  its limit (burst ~30) is shared by all students. A full class logging in at once can hit it; users then
  see "Login is busy" (not counted against them). Fix when needed: enable Auth IP forwarding and send
  `Sb-Forwarded-For` with a secret API key.
- **Timing.** Unknown matriculation numbers answer slightly faster than known ones.
- **Student pre-registration.** If someone signs up with another student's SRH email and their own
  password and that student clicks the confirmation mail, the attacker holds that student account.
  Student-level access only; CAPTCHA + custom SMTP keep this from scaling.
- **Lockout.** 30 wrong tries in 15 minutes against one matriculation number locks that student out
  for the window. Accepted.
- Two unconfirmed sign-ups with the same matriculation number: the second can never confirm.
- **Storage space** comes from the BST-Cloud account behind the share link (check its quota). No
  automatic backups, and orphaned uploads (uploaded but never attached to a request) are not cleaned up.
- **Files go through the `files` function in memory.** A 50 MB upload must fit the function's memory and
  time limits; test the largest file once. If it fails, lower the 50 MB limit (SQL + app) rather than
  splitting files.
- **Print estimates are not verified.** Screenshot text is read in the student's browser (OCR can misread,
  students can correct rows) and sliced files are parsed there too; the professor sees the screenshot to compare.
- Approver email notifications were removed with the Microsoft login. Staff see pending requests in the app.

## Tests
`npm run test:db` runs the schema, RLS, RPC, sign-up and rate-limit checks in an in-process Postgres
(PGlite). The Auth (GoTrue) and Storage services are stubbed, so also click through the app once on a
real project: staff sign-up with code, student sign-up + confirmation, login, upload, approve.
