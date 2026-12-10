# Test the draft against the disposable restored copy, never against tramstats.
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
$mysql = 'C:\xampp\mysql\bin\mysql.exe'
$argsCommon = @('-h','127.0.0.1','-u','root','--batch','--skip-column-names')
function Invoke-Sql([string]$sql) {
    $out = & $mysql @argsCommon -D tramstats_f2_restore -e $sql
    if ($LASTEXITCODE -ne 0) { throw "SQL failed: $sql" }
    return $out
}
$photoTables = @('photos','photo_variants','shift_photos','shift_part_photos','vehicle_photos')
$tables = @(Invoke-Sql 'SHOW TABLES')
$protected = @($tables | Where-Object { $_ -notin $photoTables })
if ($protected.Count -eq 0) { throw 'No protected tables found' }
$before = @{}
foreach ($table in $protected) {
    $before[$table] = Invoke-Sql ('CHECKSUM TABLE `' + $table + '` EXTENDED')
}
& $mysql @argsCommon --abort-source-on-error -D tramstats_f2_restore -e 'SOURCE database/drafts/004_photo_module_test.sql;'
if ($LASTEXITCODE -ne 0) { throw 'Draft migration failed. Restore the disposable database before retrying.' }
foreach ($table in $protected) {
    $after = Invoke-Sql ('CHECKSUM TABLE `' + $table + '` EXTENDED')
    if ($after -ne $before[$table]) { throw "Protected table changed: $table" }
    Write-Host "PASS unchanged $table"
}
foreach ($table in $photoTables) {
    $count = Invoke-Sql ('SELECT COUNT(*) FROM `' + $table + '`')
    if ($count -ne '0') { throw "Photo table not empty: $table" }
    Write-Host "PASS empty $table"
}
& $mysql -h 127.0.0.1 -u root -D tramstats_f2_restore -e 'SHOW CREATE TABLE shift_part_photos; SELECT COUNT(*) AS parts_total,COUNT(DISTINCT id) AS unique_ids FROM shift_parts;'
if ($LASTEXITCODE -ne 0) { throw 'Final verification failed' }
Write-Host 'PASS F2 draft schema reset on restored copy only'
