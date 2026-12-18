param([switch]$PhotoV2,[switch]$PhotoLocation)
if($PhotoLocation){$PhotoV2=$true}
$ErrorActionPreference='Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
$php='C:\xampp\php\php.exe'
$mysql='C:\xampp\mysql\bin\mysql.exe'
$env:TRAMSTATS_DB_USER='root'
$env:TRAMSTATS_DB_NAME='tramstats_test'
$env:TRAMSTATS_LOCAL_DEV='1'
function CheckExit { if($LASTEXITCODE -ne 0){throw "Command failed: $LASTEXITCODE"} }
$server=$null
$oldPhotoDir=$env:TRAMSTATS_PHOTO_DIR
$testPhotoDir=Join-Path ([System.IO.Path]::GetTempPath()) ('tramstats-test-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $testPhotoDir | Out-Null
$env:TRAMSTATS_PHOTO_DIR=$testPhotoDir
try {
    Get-ChildItem backend -Recurse -Filter *.php | ForEach-Object { & $php -l $_.FullName; CheckExit }
    & $mysql -u root -h 127.0.0.1 -e "DROP DATABASE IF EXISTS tramstats_test; CREATE DATABASE tramstats_test CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;"
    CheckExit
    & $mysql -u root -h 127.0.0.1 --abort-source-on-error -D tramstats_test -e "SOURCE database/schema.sql; SOURCE database/migrations/002_photo_dimensions_nullable.sql; SOURCE database/migrations/003_shift_part_identity.sql; INSERT INTO shift_types(code,name) VALUES ('TEST','Test'); INSERT INTO ``lines``(code,name) VALUES ('TEST','Test');"
    CheckExit
    if($PhotoV2){
        & $mysql -u root -h 127.0.0.1 --abort-source-on-error -D tramstats_test -e 'SOURCE database/drafts/004_photo_module_test.sql;'
        CheckExit
    }
    if($PhotoLocation){
        & $php scripts/test-photo-location.php
        CheckExit
        & $mysql -u root -h 127.0.0.1 --abort-source-on-error -D tramstats_test -e 'SOURCE database/migrations/005_photo_location.sql; SOURCE database/migrations/006_photo_vehicle_override.sql;'
        CheckExit
        & $mysql -u root -h 127.0.0.1 --abort-source-on-error -D tramstats_test -e 'SOURCE database/migrations/005_photo_location.sql; SOURCE database/migrations/006_photo_vehicle_override.sql;'
        CheckExit
    }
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
    $env:TRAMSTATS_PHOTO_DIR=$oldPhotoDir
    Remove-Item -LiteralPath $testPhotoDir -Recurse -Force
    $env:TRAMSTATS_DB_NAME='tramstats'
}
