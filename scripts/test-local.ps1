param([switch]$PhotoV2,[switch]$PhotoLocation)
# Legacy switches retained for compatibility; full photo suite always runs.
$ErrorActionPreference='Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
$php='C:\xampp\php\php.exe'
$mysql='C:\xampp\mysql\bin\mysql.exe'
$savedEnv=@{}
foreach($key in @('TRAMSTATS_DB_HOST','TRAMSTATS_DB_USER','TRAMSTATS_DB_PASSWORD','TRAMSTATS_DB_NAME','TRAMSTATS_LOCAL_DEV','TRAMSTATS_PUBLIC_PREVIEW','TRAMSTATS_PHOTO_DIR')){ $savedEnv[$key]=[Environment]::GetEnvironmentVariable($key,'Process') }
function CheckExit { if($LASTEXITCODE -ne 0){throw "Command failed: $LASTEXITCODE"} }
$server=$null
$testPhotoDir=Join-Path ([System.IO.Path]::GetTempPath()) ('tramstats-test-'+[guid]::NewGuid().ToString('N'))
try {
    $env:TRAMSTATS_DB_HOST='127.0.0.1'
    $env:TRAMSTATS_DB_USER='root'
    $env:TRAMSTATS_DB_PASSWORD=''
    $env:TRAMSTATS_DB_NAME='tramstats_test'
    $env:TRAMSTATS_LOCAL_DEV='1'
    $env:TRAMSTATS_PUBLIC_PREVIEW='0'
    New-Item -ItemType Directory -Path $testPhotoDir | Out-Null
    $env:TRAMSTATS_PHOTO_DIR=$testPhotoDir
    Get-ChildItem backend,scripts -Recurse -Filter *.php | ForEach-Object { & $php -l $_.FullName; CheckExit }
    Get-ChildItem assets,scripts -Recurse -File | Where-Object { $_.Extension -in '.js','.mjs' } | ForEach-Object { & node --check $_.FullName; CheckExit }
    foreach($suite in @('routes','dashboard','list','detail','statistics')){ & node scripts/check.mjs $suite; CheckExit }
    & node scripts/test-f77-data.mjs
    CheckExit
    foreach($test in @('test-runtime.php','test-public-policy.php','test-shift-import.php','test-evidence-audit.php','test-photo-location.php')){ & $php "scripts/$test"; CheckExit }
    & $php scripts/test-runtime.php production
    CheckExit
    & $mysql -u root -h 127.0.0.1 -e "DROP DATABASE IF EXISTS tramstats_test; CREATE DATABASE tramstats_test CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;"
    CheckExit
    & $mysql -u root -h 127.0.0.1 --abort-source-on-error -D tramstats_test -e 'SOURCE database/schema.sql; SOURCE database/migrations/002_photo_dimensions_nullable.sql; SOURCE database/migrations/003_shift_part_identity.sql; SOURCE database/drafts/004_photo_module_test.sql; SOURCE database/migrations/005_photo_location.sql; SOURCE database/migrations/006_photo_vehicle_override.sql; SOURCE database/migrations/007_audit_exceptions.sql; SOURCE database/migrations/008_unify_shifts.sql; SOURCE scripts/test-fixtures.sql; SOURCE database/migrations/009_dictionaries.sql;'
    CheckExit
    & $mysql -u root -h 127.0.0.1 --abort-source-on-error -D tramstats_test -e 'SOURCE database/migrations/005_photo_location.sql; SOURCE database/migrations/006_photo_vehicle_override.sql;'
    CheckExit
    & $php scripts/test-user-admin.php
    CheckExit
    & $php backend/check.php
    CheckExit
    & $php scripts/test-public-policy.php
    CheckExit
    & $php scripts/test-public-policy-db.php
    CheckExit
    $server=Start-Process -FilePath $php -ArgumentList '-S','127.0.0.1:8081','-t','backend/public','backend/router.php' -WorkingDirectory (Get-Location).Path -PassThru -NoNewWindow
    $ready=$false
    for($i=0;$i -lt 30;$i++){
        if($server.HasExited){throw 'Test server exited'}
        try{$r=Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:8081/tramstats/api/?action=me' -TimeoutSec 2 -MaximumRedirection 0;if($r.StatusCode -eq 200 -and ($r.Content | ConvertFrom-Json).ok -eq $true){$ready=$true;break}}catch{}
        Start-Sleep -Milliseconds 300
    }
    if(!$ready){throw 'Test server unavailable'}
    & $php backend/integration.php
    CheckExit
    Write-Host 'PASS: local application integration'
} finally {
    if($server -and !$server.HasExited){Stop-Process -Id $server.Id}
    try { if(Test-Path -LiteralPath $testPhotoDir){Remove-Item -LiteralPath $testPhotoDir -Recurse -Force} } finally { foreach($key in $savedEnv.Keys){[Environment]::SetEnvironmentVariable($key,$savedEnv[$key],'Process')} }
}
