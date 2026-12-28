# TramStats 1.3 – local acceptance

Branch: tramstats-1.3. Do not merge or deploy before acceptance.

## Automated Windows test

Start local MariaDB in XAMPP. Requires PHP 8.5, Node 22, local root without password (default XAMPP). From C:\TramStats\app:

```powershell
git fetch origin
git switch tramstats-1.3
git pull --ff-only origin tramstats-1.3
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\test-local.ps1
```

The script recreates only tramstats_test on localhost, uses temporary photo storage and restores process environment. Port 8081 must be free. Do not run against production. Existing tramstats_test data will be deleted.

## Manual browser acceptance (local Apache, backed-up local data)

- Admin: open shift detail, click pencil, check six dictionaries, change decimal km, save and reload; verify other fields, notes, BP, part IDs and photos remain intact.
- Import: preview and commit omitted note on new and existing shifts/parts; explicit empty clears; text replaces; verify unchanged notes on matched/reordered parts. BP note remains required.
- Login: direct URL, back link, return from list/detail/statistics/calendar; reject external or private return URL. Verify production-root and local-prefix routes.
- Logout: public preview enabled, return to list/detail/calendar/statistics; editor to public detail or safe fallback; admin to shifts; one notification; refresh does not repeat. Today/future and unavailable historical details must not expose data. Check disabled public preview separately.
- History: back/forward after logout, another tab, expired session, private API denied. Verify no private content flashes on history restoration.
- Navigation: anonymous four items; viewer five with Vozáky; admin unchanged five and Vozáky tile. Desktop and mobile Brave/Chrome; check 360px and 412px widths. External link does not imply shared login.
- Record PASS/FAIL per scenario, browser and commit. Any failure blocks deployment.

## Open verification

Historical unavailable-detail fallback, browser history and mobile layout require actual browser tests. The second identical baseline CI run from 1.3A was not confirmed. No production changes are authorized by this checklist.
