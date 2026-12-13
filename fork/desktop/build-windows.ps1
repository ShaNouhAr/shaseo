# FORK(desktop-build): builds the Shaseo Windows installer (NSIS, x64) on a Windows machine.
# Same steps as Shaseo's desktop-release workflow (publish-windows job), without signing or the smoke
# runner. Needs git, Python 3.12+, the .NET 8 SDK and Visual Studio C++ build tools on the machine;
# Node 24 is downloaded into the work directory (the system Node is left alone), the Zoom Recorder
# helper is frozen in its own venv (<Root>\zr-venv).
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File build-windows.ps1 [-Root C:\sb] [-Ref main]
#                [-From deps|app|web|server|main|zoom|installer]
#
# -From resumes a failed build at that step on the existing checkout (no fetch, no clean).
#
# Output: <Root>\out\Shaseo-Setup-<version>-x64.exe, its .blockmap and latest.yml (the update
# manifest electron-updater reads from the GitHub release).
param(
  [string]$Root = "C:\sb",
  [string]$Ref = "main",
  [string]$Repo = "https://github.com/ShaNouhAr/shaseo.git",
  [ValidateSet("source", "deps", "app", "web", "server", "main", "zoom", "installer")]
  [string]$From = "source"
)
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"

function Step([string]$Message) { Write-Host "[shaseo-win] $Message" }
$steps = @("source", "deps", "app", "web", "server", "main", "zoom", "installer")
function Wanted([string]$Name) { return $steps.IndexOf($Name) -ge $steps.IndexOf($From) }
function Run([string]$Exe, [string[]]$Arguments) {
  & $Exe @Arguments
  if ($LASTEXITCODE -ne 0) { throw "$Exe $($Arguments -join ' ') failed (exit $LASTEXITCODE)" }
}

New-Item -ItemType Directory -Force -Path $Root | Out-Null
$src = Join-Path $Root "src"
$nodeDir = Join-Path $Root "node24"
$out = Join-Path $Root "out"

# 1. Node 24 (matches the CI setup-node version), verified against nodejs.org's SHASUMS256.
$base = "https://nodejs.org/dist/latest-v24.x"
$sums = (Invoke-WebRequest -UseBasicParsing "$base/SHASUMS256.txt").Content -split "`n"
$line = $sums | Where-Object { $_ -match "node-v24\.[0-9.]+-win-x64\.zip$" } | Select-Object -First 1
$sha, $zip = ($line.Trim() -split "\s+")
$version = $zip -replace "^node-(v[0-9.]+)-win-x64\.zip$", '$1'
if (-not (Test-Path (Join-Path $nodeDir "node.exe")) -or ((& (Join-Path $nodeDir "node.exe") -v) -ne $version)) {
  Step "Node $version"
  $zipPath = Join-Path $Root $zip
  Invoke-WebRequest -UseBasicParsing "$base/$zip" -OutFile $zipPath
  if ((Get-FileHash $zipPath -Algorithm SHA256).Hash.ToLower() -ne $sha.ToLower()) { throw "Node archive checksum mismatch" }
  Remove-Item -Recurse -Force $nodeDir -ErrorAction SilentlyContinue
  Expand-Archive $zipPath -DestinationPath $Root
  Rename-Item (Join-Path $Root ($zip -replace "\.zip$", "")) $nodeDir
  Remove-Item $zipPath
}
$env:Path = "$nodeDir;$env:Path"
Step "node $(node -v), npm $(npm.cmd -v)"

# 2. Source: a shallow checkout of the requested ref, reset to a clean tree.
if (-not (Wanted "source")) {
  # Resuming: keep the checkout and what earlier steps built.
} elseif (-not (Test-Path (Join-Path $src ".git"))) {
  Run git @("clone", "--depth", "1", "--branch", $Ref, "-c", "core.longpaths=true", $Repo, $src)
} else {
  Run git @("-C", $src, "fetch", "--depth", "1", "origin", $Ref)
  Run git @("-C", $src, "reset", "--hard", "FETCH_HEAD")
  Run git @("-C", $src, "clean", "-ffdx", "-e", "node_modules")
}
$commit = (git -C $src rev-parse --short=9 HEAD)
Step "source $Ref at $commit"

# 3. Dependencies and build, as in the workflow.
Push-Location $src
try {
  $env:PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD = "1"
  $env:PUPPETEER_SKIP_DOWNLOAD = "1"
  $env:EP_GH_IGNORE_TIME = "true"
  if (Wanted "deps") {
    Step "npm ci"
    Run npm.cmd @("ci", "--no-audit", "--no-fund")
  }
  if (Wanted "app") {
    Step "app dependencies"
    Run npm.cmd @("run", "build:app-deps:clean")
  }
  if (Wanted "web") {
    Step "web bundle for Electron"
    Push-Location "packages\app"
    $env:PASEO_WEB_PLATFORM = "electron"
    # --clear: Metro's cache would keep the app config of an earlier export (FORK(app-updates)).
    Run npx.cmd @("expo", "export", "--platform", "web", "--clear")
    Remove-Item Env:\PASEO_WEB_PLATFORM
    Pop-Location
  }
  if (Wanted "server") {
    Step "server, CLI and .NET probe"
    Run npm.cmd @("run", "build:server:clean")
  }
  if (Wanted "main") {
    Step "desktop main process"
    Run npm.cmd @("run", "build:main", "--workspace=@getpaseo/desktop")
  }
  if (Wanted "zoom") {
    # Shaseo's after-pack hook refuses an x64 Windows package without this native helper.
    Step "Zoom Recorder helper"
    $venv = Join-Path $Root "zr-venv"
    $requirements = "packages\desktop\resources\zoom-recorder\requirements-build.txt"
    if (-not (Test-Path (Join-Path $venv "Scripts\python.exe"))) { Run py.exe @("-3", "-m", "venv", $venv) }
    Run (Join-Path $venv "Scripts\python.exe") @("-m", "pip", "install", "--disable-pip-version-check", "-q", "-r", $requirements)
    $savedPath = $env:Path
    $env:Path = "$(Join-Path $venv 'Scripts');$env:Path"
    try { Run npm.cmd @("run", "build:zoom-recorder", "--workspace=@getpaseo/desktop") } finally { $env:Path = $savedPath }
  }
  Step "installer"
  Push-Location "packages\desktop"
  # Targets on the command line: electron-builder merges `extends` arrays element by element, so
  # the config alone would keep Shaseo's arm64 build and a combined two-architecture installer.
  Run npx.cmd @("electron-builder", "--config", "electron-builder.yml", "--win", "nsis:x64", "--publish", "never")
  Pop-Location
} finally {
  Pop-Location
}

# 4. Collect the release files.
Remove-Item -Recurse -Force $out -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force -Path $out | Out-Null
$release = Join-Path $src "packages\desktop\release"
Get-ChildItem $release -File | Where-Object { $_.Name -match "^Shaseo-Setup-.*\.(exe|blockmap)$" -or $_.Name -eq "latest.yml" } |
  Copy-Item -Destination $out
Get-ChildItem $out | ForEach-Object { "{0}  {1}  {2}" -f (Get-FileHash $_.FullName -Algorithm SHA256).Hash.ToLower(), $_.Length, $_.Name }
Step "done ($commit)"
