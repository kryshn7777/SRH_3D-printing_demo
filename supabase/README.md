# Supabase setup guide

This turns the website from demo mode into the real system: real student and staff logins, real
print requests, and files stored encrypted on BST-Cloud. The website stays in **demo mode** (data only
in the browser) until `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are set. No code changes are needed.

Plan about 60 minutes. The free Supabase plan is enough.

## How the pieces fit

```
Website (GitHub Pages) ──login, requests──▶ Supabase ◀──login, approved list── Lab PC client
         │                                   │  database + rules (schema.sql)
         └──files (upload/preview)──▶ "files" function ──encrypted──▶ BST-Cloud share folder
                                       "login" function
```

- **Supabase** holds the accounts, the requests and all the rules.
- **BST-Cloud** (`cloud.bstsrhberlin.com`) holds only the files, encrypted. The `files` function
  reaches it through a password-protected share link of the professor's folder; the professor's own
  login is never stored anywhere.
- **The lab PC client** (`local-client/`) uses the same logins and downloads approved models.

## Before you start

- A Supabase account, and admin rights on the GitHub repo.
- An email sender for confirmation mails (SRH mail relay or a service like Resend).
- The professor, for about 10 minutes (Step 8).
- Node.js on your PC (for the encryption key and the Supabase CLI).
- A password manager for the secret values below.

## Where every value goes

| Value | Comes from | Goes to | Public? |
|---|---|---|---|
| Project URL | Project Settings > API | `.env.local`, GitHub variable, lab `config.json` | yes |
| anon key | Project Settings > API | `.env.local`, GitHub variable, lab `config.json` | yes, by design |
| `service_role` key | Project Settings > API | **nowhere**: not the app, the repo or the lab PC | **secret** |
| Database password | Step 1 | your password manager only | **secret** |
| Share link token + password | the professor (Step 8) | Supabase secrets only | **secret** |
| `FILES_ENCRYPTION_KEY` | you generate it (Step 9) | Supabase secrets + your password manager | **secret** |
| Staff invitation codes | SQL (Step 5) | sent privately to each person, single use | **secret** |

Never paste a secret into chat, an issue, the repo or a file in it.

---

## Step 1: Create the project

1. supabase.com > **New project**. Name it, for example, `srh-3d-printing`.
2. Region: **Frankfurt (eu-central-1)**.
3. Set a strong database password and save it in your password manager.
4. Wait until the project is ready (about 2 minutes).

## Step 2: Create the database

1. **SQL Editor > New query**.
2. Paste the whole of `supabase/schema.sql` and click **Run**.
   Expected: "Success. No rows returned". It is safe to run again later.
3. Check: **Table Editor** lists `profiles`, `print_requests`, `printers`, `staff_roles` and more.

## Step 3: Login settings

**Authentication > Sign In / Providers > Email:**
- Email provider: **on**
- **Confirm email: on**
- Minimum password length: **8** (staff should use a long passphrase)

**Authentication > URL Configuration:**
- Site URL: `https://kryshn7777.github.io/SRH_3D-printing_demo/`
- Redirect URLs (the `**` is needed so the password-reset link `/reset-password` is allowed):
  `https://kryshn7777.github.io/SRH_3D-printing_demo/**` and `http://localhost:5173/**` for development

**CAPTCHA: leave it off.** Supabase's CAPTCHA also guards password sign-in. The `login` function
(website and lab PC) does not send a captcha token yet, so switching it on would break every login.
The `login` function's rate limits and custom SMTP are the guard until the CAPTCHA follow-up.

## Step 4: Email sending

**Authentication > Emails > SMTP Settings**: enter the SRH mail relay or your mail service.

Without this, Supabase's built-in sender sends about 2 mails an hour and only to members of your
Supabase team, so real students would never receive their confirmation mail. For a first test with
your own address you can skip it.

## Step 5: Staff accounts (professor, lab in-charge)

Staff can only register with a one-time invitation code, so nobody can pre-register the professor's
address and set its password. Staff emails must be SRH addresses (`@srh-berlin.de` or `@srh.de`),
lower case.

Run in the SQL Editor, with the real addresses:

```sql
-- 1. the real staff (keep a row that is already correct)
insert into public.staff_roles (email, role) values
  ('professor.name@srh-berlin.de', 'PROFESSOR'),
  ('lab.person@srh-berlin.de',     'LAB_INCHARGE')
on conflict do nothing;

-- 2. remove example rows that are not real people
delete from public.staff_roles where email in ('lab.incharge@srh-berlin.de');

-- 3. one code per person
update public.staff_roles set enrol_code = replace(gen_random_uuid()::text, '-', '')
 where enrol_code is null;
select email, role, enrol_code from public.staff_roles;
```

Send each person their code privately. They open the website > **Sign up** > "I am staff", enter
name, SRH email, password and the code, then click the confirmation mail. The code is wiped once used.
Deleting a row from `staff_roles` later also switches that person's account off.

## Step 6: Printers

The database starts with the lab's printers:

| ID | Printer |
|---|---|
| `PR-01` to `PR-04` | Bambu P1P (528, 537, 623, 763) |
| `PR-05` | Bambu X1C |
| `PR-06` to `PR-08` | Voron 2.4 |
| `PR-09` | Formlabs Form 3 (resin) |

- Fix names or details in **Table Editor > printers**, or in the website under **Manage** (professor
  and lab in-charge).
- **Table Editor > printer_endpoints**: replace the example addresses (`http://192.168.1.x`) with the
  real printer addresses. Only staff can read this table; a student sees their printer's address only
  after approval.
- Note the IDs of the printers connected to the lab PC. You need them in Step 12.

## Step 7: Deploy the `login` function

Students log in with their matriculation number through this function, which also limits password guessing.

**Option A, Supabase CLI (recommended):** from the repo folder:

```bash
npx supabase login                 # once: opens the browser to sign in
npx supabase link <project-ref>    # once: connects this folder to your project
npx supabase functions deploy login --use-api
```

`<project-ref>` is the part before `.supabase.co` in your Project URL. `--use-api` bundles the function
on Supabase's side, so Docker is not needed. (Checked with Supabase CLI 3.4.0.)

**Option B, dashboard:** **Edge Functions > Deploy a new function > Via Editor**, name it `login`, paste
`supabase/functions/login/index.ts`, then **Deploy**.

Then:
1. **Edge Functions > Secrets**: add `ALLOWED_ORIGINS` =
   `https://kryshn7777.github.io,http://localhost:5173`
2. Check that it sees the real visitor address. Run this in **Git Bash** (comes with Git for Windows;
   PowerShell mangles the quotes):
   ```bash
   curl -s -X POST "https://<project-ref>.supabase.co/functions/v1/login" -H "apikey: <anon key>" -H "Authorization: Bearer <anon key>" -H "Content-Type: application/json" -H "X-Forwarded-For: 1.2.3.4" -d '{"identifier":"100000000","password":"wrong-password"}'
   ```
   Expected answer: `{"error":"Matriculation number or password is incorrect."}`.
   Then in the SQL Editor: `select key from private.rate_limits where key like 'ip:%';`
   It must show **your** address, not `1.2.3.4`.
3. If logins fail with **401 "Invalid JWT"** (projects using the newer `sb_publishable_...` keys), turn
   **Verify JWT off for `login` only**: `npx supabase functions deploy login --use-api --no-verify-jwt`,
   or switch it off in the function's settings. The function does its own checks.

## Step 8: BST-Cloud share link (with the professor)

The professor does this, logged in at `https://cloud.bstsrhberlin.com`:

1. **Files** > create a folder named `3d-printing`.
2. Open the folder's **Share** panel > **Share link** (+).
3. In the link's settings: **Allow upload and editing**, and **Set password** (a long random one).
4. Copy the link. The **token** is the last part: `https://cloud.bstsrhberlin.com/s/<token>`.
5. Give you the token and the password privately.

Check the link works for programs (WebDAV). In **Git Bash** on your PC:

```bash
curl -s -o /dev/null -w "%{http_code}\n" -u 'anonymous:<share password>' -X PROPFIND -H "Depth: 1" "https://cloud.bstsrhberlin.com/public.php/dav/files/<token>/"
```

(Single quotes keep special characters in the password intact. The password ends up in your shell
history; run `history -c` afterwards if the PC is shared.)

- `207`: works. The user name for Step 9 is `anonymous`.
- `401`: retry with the **token** as user name instead of `anonymous`. Whichever gives `207` is the user name.
- No "Allow upload and editing" option, or neither works: BST-Cloud does not allow upload links.
  Fallback: the professor creates an **app password** (Settings > Security > Devices & sessions >
  "Create new app password"). It can be revoked any time. Then in Step 9 use:
  root `https://cloud.bstsrhberlin.com/remote.php/dav/files/<nextcloud user>/3d-printing`,
  user = the Nextcloud user name, password = the app password.

Also check the account's free space (Files, bottom left). Plan up to 150 MB per student; nothing is
deleted automatically.

## Step 9: Encryption key and secrets

1. Generate the key:
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
   ```
   **Save it in your password manager.** If it is lost, every stored file becomes unreadable.
2. **Edge Functions > Secrets**, add:

   | Name | Value (share link) |
   |---|---|
   | `NEXTCLOUD_DAV_ROOT` | `https://cloud.bstsrhberlin.com/public.php/dav/files/<token>` |
   | `NEXTCLOUD_DAV_USER` | `anonymous` (or what worked in Step 8) |
   | `NEXTCLOUD_DAV_PASSWORD` | the share password |
   | `FILES_ENCRYPTION_KEY` | the key from 1. |

Enter them only in the dashboard (not with `supabase secrets set` on the command line, which keeps
them in your shell history).

## Step 10: Deploy the `files` function

It has two files (`index.ts` and `crypto.ts`), so the CLI is easiest:

```bash
npx supabase functions deploy files --use-api
```

Dashboard instead: create the function `files`, paste `supabase/functions/files/index.ts`, add a second
file named `crypto.ts` next to it with the content of `supabase/functions/files/crypto.ts`, then deploy.

**Keep Verify JWT on** for `files`: it only serves logged-in users.

## Step 11: Connect the website

**Project Settings > API**: copy the **Project URL** and the **anon** (public) key.

- **On your PC:** copy `.env.example` to `.env.local`, fill both values, run `npm run dev`.
- **Hosted site:** GitHub repo > Settings > Secrets and variables > Actions > **Variables** tab >
  add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` > re-run the deploy workflow (Actions tab).

Once those two variables are set, the public site **stops being a demo** and shows the live system.
Set them only after Steps 1 to 10 are done.

## Step 12: The lab PC

Follow `local-client/README.md`. In short:
1. Python 3.11 or newer and Bambu Studio installed, the printers added in Bambu Studio.
2. `local-client/config.json` (copy `config.example.json`): Project URL, anon key, and the
   `station_printer_ids` from Step 6 (for example `PR-01` to `PR-05`).
3. Turn off the browser's password saving (the README has the two `reg add` commands).
4. Start `run_client.bat`.

## Step 13: Test it end to end

- [ ] Staff sign-up with an invitation code, then confirmation mail, then login works.
- [ ] Student sign-up with an SRH email, then confirmation mail, then login with the matriculation number.
- [ ] A wrong password shows "Matriculation number or password is incorrect."
- [ ] The student submits a request with an STL and an estimate screenshot. The 3D preview shows.
- [ ] In BST-Cloud, `3d-printing/models/<user id>/` has the file. Download it and open it in a text
      editor: it is unreadable (encrypted), not `solid ...`.
- [ ] Upload a ~50 MB STL once. If it fails, the function ran out of memory: tell the developer to lower
      the 50 MB limit.
- [ ] The professor sees the request with preview and screenshot, and approves it on a lab printer.
- [ ] Lab PC: the student logs in, sees "Print on: <printer>", clicks **Open in Bambu Studio**, and
      the model opens.
- [ ] A request for a printer that is not at the lab PC appears greyed out ("Not at this station").
- [ ] Log out: Bambu Studio closes and `%LOCALAPPDATA%\SRH-3DP\session` is gone.
- [ ] The professor revokes access: the request no longer appears on the lab PC.

## Password reset (professor demo)

Works for staff and students, in live mode only. The login page shows **Forgot your password?**
(`/forgot-password`). The person enters their SRH email, gets a link, and the link opens
`/reset-password`, where they choose a new password and are signed in.

Needs: Steps 1 to 5 and 7 done, and the Step 3 redirect URLs. Mail must actually arrive (Step 4):
the built-in Supabase sender only delivers to members of your Supabase team (about 2 mails an hour),
so for a demo either add the professor to your Supabase team or set up SMTP.

Demo run, with the professor:
- [ ] Staff sign-up with the invitation code (Step 5), confirmation mail, log in with the email and
      the chosen sample password: professor dashboard opens.
- [ ] Log out. **Forgot your password?** > email > "If ... has an account, we sent a link."
- [ ] Open the mail **in the same browser** (the reset uses a one-time code kept in that browser), click
      the link, set a new password: the dashboard opens.
- [ ] Log out and log in with the new password. The old one no longer works.

Notes: the link works once and expires after one hour. Unknown addresses get the same answer, so
the page cannot be used to find out who has an account. Supabase allows one reset mail per address
per minute.

## Troubleshooting

Function logs: **Edge Functions > (function) > Logs**.

| What you see | Likely cause | Fix |
|---|---|---|
| Login: 401 "Invalid JWT" | Verify JWT on `login` with a publishable key | Step 7, item 3 |
| "Please confirm your email address first." | Confirmation mail not clicked or not received | Check the inbox; set up SMTP (Step 4) |
| "Too many attempts. Please wait 15 minutes…" | Login rate limit hit | Wait 15 minutes |
| "Login is busy. Please try again in a minute." | Supabase Auth's own limit (many logins at once) | Wait a minute; see Known limits |
| "Please use your SRH university email address." | Non-SRH email at sign-up | Use `@srh-berlin.de` / `@srh.de` |
| Reset: "This link is invalid or has expired." | Link used twice, older than 1 hour, opened in another browser, or the redirect URL is not allowed | Request a new link in the same browser; check Step 3 redirect URLs |
| Reset: mail never arrives | Built-in sender only reaches Supabase team members | Step 4 (SMTP) or add the address to your team |
| Upload: "Storage is not configured." | Missing secret, or key not 32 bytes base64 | Step 9 |
| Upload: "Upload failed. Please try again." | Share link wrong or read-only; log shows `MKCOL 401`, `PUT 401/403` | Steps 8 and 9 |
| Log shows `PUT 507` | BST-Cloud account full | Free space or a bigger quota |
| "Upload was refused (too many uploads this hour, or the file is not allowed)." | 20 uploads/hour or 150 MB total reached, or a wrong file type | Expected behaviour |
| Preview or download missing, log shows `decrypt failed` | `FILES_ENCRYPTION_KEY` was changed | Restore the original key |
| Lab PC: "This station is not configured" | `config.json` missing or incomplete | Step 12 |
| Lab PC: "Cannot reach the server. Check the network." | No internet or `*.supabase.co` blocked | Ask IT to allow HTTPS to the project |
| Lab PC: request missing | Not approved, access expired or revoked | Check the request on the website |
| Lab PC: greyed "Not at this station" | Printer ID not in `station_printer_ids` | Fix `config.json` |
| Lab PC: "Bambu Studio was not found on this PC." | Not in the default install folder | Reinstall to the default folder |

## Updating later

After pulling a new version: run `supabase/schema.sql` again (safe to repeat), then redeploy the
functions (`npx supabase functions deploy login --use-api` and `… files --use-api`).

## What protects it

| Layer | Measure |
|---|---|
| Data | Row Level Security on every table; students see only their own rows; printer addresses staff-only; future tables are closed to the API roles by default |
| Roles | From the `staff_roles` allowlist on email confirmation, only for accounts created with the invitation code; never from user-supplied data. Unconfirmed staff accounts cannot have their password overwritten |
| Writes | Requests, reviews, revokes go through `SECURITY DEFINER` functions (`search_path = ''`) that re-check role, ownership and state |
| Rate limits | `create_request` 20/h, reviews 120/h, writes 300/h, uploads 20/h per user (`P0429`) |
| Login | Edge function: attempts counted *before* the password check (atomic, parallel requests cannot bypass), 6 per 15 min per (id, IP), 30 per id, 40 per IP; fails closed; generic error; email never returned |
| Files | Stored on BST-Cloud, AES-256-GCM encrypted by the `files` function (key only in Supabase secrets; the function has no `service_role` key). `public.reserve_upload` checks role, type (`.stl/.3mf/.obj`, PNG), size (50 MB / 5 MB) and quota (20/h, 150 MB per user); only stored files can be attached to a request or count as uploaded; reads only by the owner or a professor (`public.can_read_file`); served as `octet-stream` |
| Print estimates | Screenshot stored like models (PNG only, 5 MB, same quota); rows validated and cleaned by `private.clean_estimate`; required on every submit path. Values are student-supplied and information-only |
| Audit | `audit_log` is append-only; actors/timestamps are stamped by the server; CSV export neutralises spreadsheet formulas |
| Browser | Strict CSP (connect-src only this site + your Supabase project) |

## Known limits (read before launch)

- **Password guessing straight at Supabase Auth.** The project URL and anon key are public, so anyone can
  call `/auth/v1/token` directly and bypass the login function's lockout. Supabase itself caps this at
  about 150 tries / 5 min per IP. So **staff must use a long unique passphrase**. Stronger: require TOTP
  for staff and add `(select auth.jwt() ->> 'aal') = 'aal2'` to the staff checks in `private.user_role()`.
- **Shared Auth rate bucket.** The login function calls Auth from the server, so Auth sees one IP and
  its limit (burst ~30) is shared by all students. A full class logging in at once can hit it; users then
  see "Login is busy" (not counted against them). Fix when needed: enable Auth IP forwarding and send
  `Sb-Forwarded-For` with a secret API key.
- **One campus address.** If the whole campus reaches Supabase through one public address, the per-IP
  login limit (40 per 10 minutes) is shared by everyone there.
- **Timing.** Unknown matriculation numbers answer slightly faster than known ones.
- **Student pre-registration.** If someone signs up with another student's SRH email and their own
  password and that student clicks the confirmation mail, the attacker holds that student account.
  Student-level access only; custom SMTP (and CAPTCHA later) keep this from scaling.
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

## Moodle login later

The `login` function has a marked place (`checkCredentials`) where a Moodle (LMS) login can replace the
password check later. The plan and its open questions are in
`docs/superpowers/specs/2026-11-27-supabase-auth-bst-cloud-files-design.md`, section 5.

## Tests

`npm run test:db` runs the schema, RLS, RPC, sign-up, upload-rule and rate-limit checks in an in-process
Postgres (PGlite). `npm run test:unit` includes the file-encryption tests. Auth (GoTrue) and the edge
functions are not run there, so do Step 13 once on the real project.
