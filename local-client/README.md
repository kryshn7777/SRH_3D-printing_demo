# SRH Berlin MakerLab: Lab PC Client

Runs on the university lab PC that is connected to the Bambu printers. A student logs in with
their 3D-printing account (the same matriculation number and password as the website), sees their
approved print requests and opens the model in **Bambu Studio** with one click.

Python 3.11 or newer, standard library only. Nothing else to install.

## Set up the lab PC (once)

1. Install Python 3.11+ (`python --version` to check; `run_client.bat` refuses older versions) and
   Bambu Studio (default install folder). Add the 5 printers in Bambu Studio.
2. Copy `config.example.json` to `config.json` and fill it in:
   - `supabase_url`, `supabase_anon_key`: Supabase > Project Settings > API (both are public values).
   - `station_printer_ids`: the IDs of the printers connected to this PC
     (Supabase > Table Editor > `printers` > column `id`).
   No passwords or secret keys go into this file.
3. **Stop the browser from saving students' passwords** (the lab PC is shared, so a saved password
   would be offered to the next student). In the Windows account the station runs under, run once:
   ```bat
   reg add HKCU\Software\Policies\Microsoft\Edge /v PasswordManagerEnabled /t REG_DWORD /d 0 /f
   reg add HKCU\Software\Policies\Google\Chrome /v PasswordManagerEnabled /t REG_DWORD /d 0 /f
   ```
   Restart the browser, then check `edge://policy` (or `chrome://policy`) lists `PasswordManagerEnabled`
   as `false`. This switches off password saving for that Windows account's Edge/Chrome entirely.
4. Double-click `run_client.bat`. It starts the local server on `http://127.0.0.1:5175` and opens
   the station window (Edge or Chrome app mode).

If `config.json` is missing, the window shows "This station is not configured".

## Demo (no Supabase, no `config.json`)

Double-click `run_demo.bat`. Click **Sign in as demo user** (any matriculation number and password
also work), the requests are samples and
**Open in Bambu Studio** opens a 20 mm test cube. Unlike the real station, the demo never closes
Bambu Studio. Close a running station window first.

## What a student does

1. Logs in with matriculation number and password.
2. Sees every approved request whose access has not expired or been revoked. Each card says
   **Print on: <printer name>**. Requests for printers that are not at this PC are greyed out
   ("Not at this station").
3. Clicks **Open in Bambu Studio**. The model is downloaded into the station folder and Bambu Studio
   opens with it. In Bambu Studio they pick the printer named on the card and print.
4. Logs out.

## What is cleaned up

On **Log out**, on a fresh login, when the session expires, and automatically **15 minutes after
Bambu Studio has closed** (or 15 minutes after login if nothing was opened):

- Bambu Studio is closed.
- The station folder `%LOCALAPPDATA%\SRH-3DP\session\` is deleted.
- The session is revoked at Supabase. Tokens are never written to disk.

The station folder is also deleted every time the server starts.

**Known limit:** Bambu Studio's own recent-files list, auto-backups and anything the student saves
elsewhere stay on the PC. How sliced jobs reach the printers (LAN mode, Bambu account, SD card) is
lab setup, outside this app.

## Security notes

- The server listens on `127.0.0.1` only and answers only its own window: wrong `Host` or `Origin`,
  or a POST that is not JSON, gets 403. It cannot be framed by other sites.
- Files come from the `files` edge function with the student's own token, so the student can only
  download their own models. The BST-Cloud password never reaches this PC.

## Tests

```bash
python -m unittest discover -s local-client -p "test_*.py" -v
```
