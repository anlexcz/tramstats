[CmdletBinding()]
param(
    [string]$Destination = 'C:\TramStats\deploy',
    [string]$Php = 'C:\xampp\php\php.exe'
)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
$repo = (Get-Location).Path
$dirty = @(git status --porcelain --untracked-files=no)
if ($LASTEXITCODE -ne 0 -or $dirty.Count -gt 0) { throw 'Commit or stash tracked changes before building.' }
$sha = (git rev-parse --short HEAD).Trim()
if ($LASTEXITCODE -ne 0) { throw 'Cannot determine Git revision.' }
$files = @(git ls-files)
if ($LASTEXITCODE -ne 0) { throw 'git ls-files failed.' }
$photos = Join-Path $repo 'storage\Photos'
$stops = Join-Path $repo 'storage\pid-tram-stops.json'
if (!(Test-Path -LiteralPath $photos -PathType Container)) { throw "Missing $photos" }
if (!(Test-Path -LiteralPath $stops -PathType Leaf)) { throw "Missing $stops; run scripts/update-photo-stops.php first." }
foreach ($mode in @('local','production')) {
    & $Php scripts/test-runtime.php $mode
    if ($LASTEXITCODE -ne 0) { throw "Runtime test failed: $mode" }
}
$root = Join-Path $Destination ("wedos-{0}-{1}" -f (Get-Date -Format 'yyyyMMdd-HHmmss'), $sha)
if (Test-Path -LiteralPath $root) { throw "Destination already exists: $root" }
$app = Join-Path $root 'tramstats-private\app'
$public = Join-Path $root 'public'
$private = Join-Path $root 'tramstats-private'
New-Item -ItemType Directory -Path $app,$public,(Join-Path $app 'storage'),(Join-Path $private 'storage\Photos') -Force | Out-Null
$include = $files | Where-Object { $_ -match '^(backend|assets|data|smeny|vozy|statistiky)/' -or $_ -eq '404.html' } | Where-Object { $_ -notmatch '^backend/(check|create-user|integration|smoke)\.php$|^backend/public/apache\.php$' }
foreach ($file in $include) {
    $source = Join-Path $repo $file
    if ($file.EndsWith('.php')) {
        & $Php -l $source
        if ($LASTEXITCODE -ne 0) { throw "PHP syntax error: $file" }
    }
    $target = Join-Path $app $file
    New-Item -ItemType Directory -Path (Split-Path -Parent $target) -Force | Out-Null
    Copy-Item -LiteralPath $source -Destination $target
}
& $Php -l deployment/wedos/index.php
if ($LASTEXITCODE -ne 0) { throw 'Hosting index syntax error.' }
& $Php -l deployment/wedos/config.example.php
if ($LASTEXITCODE -ne 0) { throw 'Hosting config syntax error.' }
Copy-Item -LiteralPath 'deployment/wedos/index.php','deployment/wedos/.htaccess' -Destination $public
Copy-Item -LiteralPath 'deployment/wedos/config.example.php' -Destination (Join-Path $private 'config.php')
Copy-Item -LiteralPath $stops -Destination (Join-Path $app 'storage')
& robocopy $photos (Join-Path $private 'storage\Photos') /E /XJ /R:1 /W:1 /NFL /NDL /NJH /NJS /NP
if ($LASTEXITCODE -ge 8) { throw "Photo copy failed, code $LASTEXITCODE" }
$count = @(Get-ChildItem -LiteralPath (Join-Path $private 'storage\Photos') -File -Recurse).Count
Write-Host "PASS staging completed: $root"
Write-Host "Git: $sha; tracked app files: $($include.Count); photo files: $count"
Write-Host "Public files: $public"
Write-Host "Private files: $private"
Write-Host 'No database dump or upload performed. Hosting remains disabled.'
