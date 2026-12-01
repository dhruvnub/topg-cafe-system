<#
.SYNOPSIS
    Builds and packages Top G Gaming Cafe release binaries into dist/server and dist/client.
.DESCRIPTION
    1. Runs dotnet test on tests/Server.Tests/
    2. Publishes self-contained win-x64 binaries into dist/server and dist/client
    3. Excludes/strips any local development .db / wallpaper runtime files
    4. Copies all installer scripts, cleanup scripts, and local static assets cleanly
#>
param(
    [string]$Version = "1.0.0",
    [switch]$SkipTests
)

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

Write-Host "=== Top G Gaming Cafe Release Build (v$Version) ===" -ForegroundColor Cyan

# 1. Run test suite
if (-not $SkipTests) {
    Write-Host "`n[1/4] Running Server.Tests..." -ForegroundColor Cyan
    $runtimes = (& dotnet --list-runtimes 2>$null) -join "`n"
    if ($runtimes -notmatch "Microsoft\.NETCore\.App 8\.") {
        Write-Host "  Notice: .NET 8.0 runtime not installed; enabling DOTNET_ROLL_FORWARD=Major for test host." -ForegroundColor Yellow
        $env:DOTNET_ROLL_FORWARD = "Major"
    }
    dotnet test tests\Server.Tests\Server.Tests.csproj -c Release --nologo
    if ($LASTEXITCODE -ne 0) { throw "dotnet test failed." }
}

# 2. Prepare clean dist/ layout
Write-Host "`n[2/4] Preparing dist/ directory..." -ForegroundColor Cyan
if (Test-Path dist) { Remove-Item dist -Recurse -Force }
New-Item -ItemType Directory -Force dist\server, dist\client | Out-Null

# 3. Publish self-contained win-x64 binaries
Write-Host "`n[3/4] Publishing self-contained win-x64 Server & Client..." -ForegroundColor Cyan
dotnet publish server\TopG.Server.csproj -c Release -r win-x64 --self-contained true -p:Version=$Version -o dist\server --nologo
if ($LASTEXITCODE -ne 0) { throw "Server publish failed." }

dotnet publish client\TopG.Client.csproj -c Release -r win-x64 --self-contained true -p:Version=$Version -o dist\client --nologo
if ($LASTEXITCODE -ne 0) { throw "Client publish failed." }

# Strip any local dev database or runtime wallpaper artifacts from dist/
Get-ChildItem -Path dist -Recurse -File -Include *.db,*.db-wal,*.db-shm,wallpaper.bin,wallpaper.type -ErrorAction SilentlyContinue |
    Remove-Item -Force

# 4. Copy installer scripts and ensure local static assets & cleanup scripts are present
Write-Host "`n[4/4] Copying installer scripts and local assets..." -ForegroundColor Cyan
Copy-Item installer\* dist\ -Recurse -Force

# Ensure wwwroot local assets (topg_logo.png, portal) are present in dist/server/wwwroot
if (Test-Path server\wwwroot) {
    New-Item -ItemType Directory -Force dist\server\wwwroot | Out-Null
    Copy-Item server\wwwroot\* dist\server\wwwroot\ -Recurse -Force
}

# Ensure post-session cleanup scripts and client assets are present in dist/client
New-Item -ItemType Directory -Force dist\client\scripts | Out-Null
Copy-Item scripts\Reset-Session.ps1, scripts\reset-session.config.json dist\client\scripts\ -Force
if (Test-Path client\Ui\Assets) {
    New-Item -ItemType Directory -Force dist\client\Assets | Out-Null
    Copy-Item client\Ui\Assets\* dist\client\Assets\ -Recurse -Force
}
if (Test-Path client\Ui\wwwroot) {
    New-Item -ItemType Directory -Force dist\client\Ui\wwwroot | Out-Null
    Copy-Item client\Ui\wwwroot\* dist\client\Ui\wwwroot\ -Recurse -Force
}

if (Test-Path README.md) { Copy-Item README.md dist\ -Force }
if (Test-Path LICENSE)   { Copy-Item LICENSE dist\ -Force }

# Verification summary
$dbLeft = Get-ChildItem -Path dist -Recurse -File -Include *.db,*.db-wal,*.db-shm -ErrorAction SilentlyContinue
if ($dbLeft) { throw "Unexpected .db files found in dist/: $($dbLeft.FullName -join ', ')" }

$mustExist = @(
    "dist\server\TopG.Server.exe",
    "dist\server\wwwroot\index.html",
    "dist\server\wwwroot\portal\index.html",
    "dist\server\wwwroot\assets\topg_logo.png",
    "dist\client\TopG.Client.exe",
    "dist\client\Ui\wwwroot\index.html",
    "dist\client\Ui\wwwroot\assets\topg_logo.png",
    "dist\client\Ui\wwwroot\assets\topg_wallpaper.png",
    "dist\client\launcher-config.json",
    "dist\client\scripts\Reset-Session.ps1",
    "dist\client\scripts\reset-session.config.json",
    "dist\client\Assets\topg_logo.png",
    "dist\client\Assets\topg_wallpaper.png",
    "dist\install-server.ps1",
    "dist\install-client.ps1",
    "dist\uninstall.ps1"
)
foreach ($req in $mustExist) {
    if (-not (Test-Path $req)) { throw "Missing expected release file: $req" }
}

Write-Host "`nRelease build complete in .\dist\" -ForegroundColor Green
Get-ChildItem dist | Select-Object Name, Mode | Format-Table -AutoSize
