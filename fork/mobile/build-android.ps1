# FORK(mobile-build): builds the Shaseo Android APK (APP_VARIANT=production, package fr.shanouhar.shaseo)
# on a Windows machine, after fork/desktop/build-windows.ps1 (it reuses that checkout, its Node 24
# and its node_modules). Same Gradle steps as Shaseo's android-apk-release workflow: the JS bundle and
# Hermes pass in their own Gradle run, then assembleRelease, signed with the fork's own key.
# Needs JDK 17 and the Android SDK (Gradle downloads the NDK and platforms it is missing).
#
#   powershell -NoProfile -ExecutionPolicy Bypass -File build-android.ps1 [-Root C:\sb] [-Abis arm64-v8a]
#
# Signing key: <Root>\keys\shaseo-release.jks, created on the first run with a random password kept
# beside it (shaseo-release.properties, readable by this user only). Every update must be signed
# with that same key, so keep a copy of both files somewhere safe.
# Output: <Root>\out\Shaseo-<version>-<abis>.apk
param(
  [string]$Root = "C:\sb",
  [string]$Abis = "arm64-v8a",
  # Move the existing checkout to this ref first (no clean: node_modules and builds stay). Rerun
  # build-windows.ps1 instead when package-lock.json changed.
  [string]$Ref = ""
)
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"

function Step([string]$Message) { Write-Host "[shaseo-android] $Message" }
function Run([string]$Exe, [string[]]$Arguments) {
  & $Exe @Arguments
  if ($LASTEXITCODE -ne 0) { throw "$Exe $($Arguments -join ' ') failed (exit $LASTEXITCODE)" }
}

$src = Join-Path $Root "src"
$nodeDir = Join-Path $Root "node24"
$keys = Join-Path $Root "keys"
$out = Join-Path $Root "out"
if (-not (Test-Path (Join-Path $src "node_modules"))) { throw "Run build-windows.ps1 first (checkout and npm ci)" }
$env:Path = "$nodeDir;$env:Path"
if ($Ref) {
  Run git @("-C", $src, "fetch", "--depth", "1", "origin", $Ref)
  Run git @("-C", $src, "reset", "--hard", "FETCH_HEAD")
}
Step "source at $(git -C $src rev-parse --short=9 HEAD)"
if (-not $env:JAVA_HOME) { throw "JAVA_HOME (JDK 17) is not set" }
if (-not $env:ANDROID_HOME) { $env:ANDROID_HOME = Join-Path $env:LOCALAPPDATA "Android\Sdk" }
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
Step "node $(node -v), JAVA_HOME $env:JAVA_HOME, ANDROID_HOME $env:ANDROID_HOME"

# 1. Signing key, once.
$jks = Join-Path $keys "shaseo-release.jks"
$props = Join-Path $keys "shaseo-release.properties"
if (-not (Test-Path $jks)) {
  Step "new signing key"
  New-Item -ItemType Directory -Force -Path $keys | Out-Null
  & icacls $keys /inheritance:r /grant:r "$($env:USERDOMAIN)\$($env:USERNAME):(OI)(CI)F" | Out-Null
  $bytes = New-Object byte[] 24
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  $password = [Convert]::ToBase64String($bytes) -replace "[+/=]", "x"
  Run (Join-Path $env:JAVA_HOME "bin\keytool.exe") @(
    "-genkeypair", "-v", "-storetype", "JKS", "-keystore", $jks, "-alias", "shaseo",
    "-keyalg", "RSA", "-keysize", "4096", "-validity", "36500",
    "-storepass", $password, "-keypass", $password,
    "-dname", "CN=Shaseo, O=ShaNouhAr")
  Set-Content -Path $props -Value "password=$password" -Encoding ASCII
}
$password = ((Get-Content $props) -replace "^password=", "").Trim()

Push-Location $src
try {
  $env:PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD = "1"
  $env:PUPPETEER_SKIP_DOWNLOAD = "1"
  # 2. Workspace dependencies and the editor webview, as EAS's post-install did.
  Step "workspace dependencies and webview bundles"
  Run npm.cmd @("run", "eas-build-post-install", "--workspace=@getpaseo/app")
  # 3. Native project for the Shaseo variant.
  Push-Location "packages\app"
  $env:APP_VARIANT = "production"
  Step "expo prebuild (APP_VARIANT=production)"
  Run npx.cmd @("expo", "prebuild", "--platform", "android", "--clean", "--non-interactive")
  Pop-Location
  # 4. Gradle, in two runs (the Hermes pass is the memory peak), native code for $Abis only.
  Push-Location "packages\app\android"
  $gradleArgs = @("--no-parallel", "--max-workers=4", "-PreactNativeArchitectures=$Abis")
  Step "JS bundle and Hermes bytecode"
  Run ".\gradlew.bat" (@(":app:createBundleReleaseJsAndAssets") + $gradleArgs)
  Run ".\gradlew.bat" @("--stop")
  Step "assembleRelease"
  Run ".\gradlew.bat" (@(":app:assembleRelease") + $gradleArgs + @(
    "-x", "lint", "-x", "lintVitalAnalyzeRelease", "-x", "lintVitalRelease",
    "-x", "generateReleaseLintModel", "-x", "generateReleaseLintVitalModel",
    "-Pandroid.injected.signing.store.file=$jks",
    "-Pandroid.injected.signing.store.password=$password",
    "-Pandroid.injected.signing.key.alias=shaseo",
    "-Pandroid.injected.signing.key.password=$password"))
  Run ".\gradlew.bat" @("--stop")
  Pop-Location
} finally {
  Remove-Item Env:\APP_VARIANT -ErrorAction SilentlyContinue
  Pop-Location
}

# 5. Collect the APK.
$version = (Get-Content (Join-Path $src "packages\app\package.json") -Raw | ConvertFrom-Json).version
$apk = Join-Path $src "packages\app\android\app\build\outputs\apk\release\app-release.apk"
New-Item -ItemType Directory -Force -Path $out | Out-Null
$target = Join-Path $out "Shaseo-$version-$($Abis -replace ',', '+').apk"
Copy-Item $apk $target -Force
"{0}  {1}  {2}" -f (Get-FileHash $target -Algorithm SHA256).Hash.ToLower(), (Get-Item $target).Length, (Split-Path $target -Leaf)
Step "done"
