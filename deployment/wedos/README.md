# TramStats – WEDOS (F8)
 
Production URL: https://tramstats.anlex.cz/ (root); local URL stays /tramstats/.
 
## Stage 1 – prepare locally
 
Run from the clean repository in PowerShell:
 
```powershell
git pull --ff-only origin main
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-wedos.ps1
```
 
Creates a fresh timestamped folder under C:\TramStats\deploy with two parts:
 
* `tramstats-private` → FTP account root, **outside www**.
* `public` contents (index.php and .htaccess) → the chosen TramStats subdomain document root, e.g. www/subdom/tramstats or www/domains/tramstats.anlex.cz. The entry point assumes the document root is exactly three levels below FTP root.
 
Do not put the private folder inside www. Check the actual hosting document root, PHP open_basedir, quota and extensions (PDO MySQL, GD with JPEG/WebP, fileinfo, EXIF as used by photos), MariaDB version, HTTPS certificate and Apache rewrite support. Back up the entire existing website's subdomain folder and existing database before any replacement. Do not edit the parent www/.htaccess or overwrite other sites. Keep FTP transfers private; never commit the private config, database export or real photos.
 
## Stage 2 – before enabling
 
Create a separate production database in the WEDOS admin; import a read-only export of local tramstats only after verifying the destination is empty. Do not overwrite the old website database. Revoke imported sessions in the new database and verify the production admin and viewer passwords before access is opened. Fill config.php locally using the assigned DB host, DB name, DB user and password. Keep the public preview and site disabled until deployment and data are checked. Enable TRAMSTATS_ENABLED only when ready for authenticated smoke tests; TRAMSTATS_PUBLIC_PREVIEW controls anonymous access. Enable public access only after checking the public data policy on the host. No credentials in Git, chat or the public directory.
 
Verify login, role restrictions, shift list/detail, editor, calendar, statistics, photos (all variants), mobile layout, public cutoff, HTTPS and cache/compression before retiring the backup.
