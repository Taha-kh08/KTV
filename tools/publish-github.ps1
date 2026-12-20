# One-shot GitHub publisher for KTG (no git required - pure REST API).
#
# Usage:
#   powershell -File tools\publish-github.ps1 -Owner <github-username> -Token <ghp_...> [-Repo KTV]
# or put the token in a .gh-token file next to package.json and omit -Token.
#
# Steps: fix publish owner in package.json -> build -> create public repo (if
# missing) -> upload source files -> create release v<version> -> upload
# installer/portable/latest.yml/blockmaps as release assets.

param(
  [Parameter(Mandatory = $true)][string]$Owner,
  [string]$Token = '',
  [string]$Repo = 'KTV',
  [switch]$SkipBuild
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

if (-not $Token) {
  $tokenFile = Join-Path $root '.gh-token'
  if (Test-Path $tokenFile) { $Token = (Get-Content $tokenFile -Raw).Trim() }
}
if (-not $Token) { throw 'No token: pass -Token or create .gh-token' }

$headers = @{
  Authorization = "Bearer $Token"
  Accept        = 'application/vnd.github+json'
}

# --- 1. bake the real owner into package.json publish config ---------------
$pkgPath = Join-Path $root 'package.json'
$pkg = Get-Content $pkgPath -Raw | ConvertFrom-Json
if ($pkg.build.publish.owner -ne $Owner) {
  $pkg.build.publish.owner = $Owner
  $pkg | ConvertTo-Json -Depth 20 | Set-Content $pkgPath -Encoding UTF8
  Write-Host "package.json publish owner set to $Owner"
}
$version = $pkg.version
Write-Host "version: $version"

# --- 2. build ---------------------------------------------------------------
if ($SkipBuild) {
  Write-Host 'build skipped (-SkipBuild); using existing dist artifacts'
} else {
  $env:PATH = "$env:TEMP\dsh-gate-shims;C:\Users\taha\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin;$env:PATH"
  & node .\node_modules\electron-builder\cli.js --win 2>&1 | Select-Object -Last 4
  if ($LASTEXITCODE -ne 0) { throw "electron-builder failed ($LASTEXITCODE)" }
}

# --- 3. ensure public repo --------------------------------------------------
try {
  Invoke-RestMethod -Uri 'https://api.github.com/user/repos' -Method Post -Headers $headers `
    -ContentType 'application/json' -Body (@{ name = $Repo; private = $false; auto_init = $false; description = 'Simple Windows VPN client powered by sing-box' } | ConvertTo-Json) | Out-Null
  Write-Host "repo created: $Owner/$Repo"
} catch {
  $msg = $_.ErrorDetails.Message
  if ($msg -match 'already exists') { Write-Host "repo already exists: $Owner/$Repo" }
  else { throw }
}

# --- 4. upload source files (contents API) ----------------------------------
# bin/ holds ~140 MB of third-party runtime binaries (sing-box, xray, warp,
# wintun) that tools/fetch-singbox.ps1 downloads; they do not belong in the
# source repo (the contents API also rejects files over 100 MB).
$skipDirs = @('node_modules', 'dist', '.downloads', '.git', 'New folder', 'bin')
$skipFiles = @('.gh-token')
$skipExts = @('.log', '.zip', '.rar', '.7z', '.tmp')
$files = Get-ChildItem $root -Recurse -File | Where-Object {
  $rel = $_.FullName.Substring($root.Length + 1)
  $parts = $rel -split '\\'
  -not ($parts | Where-Object { $skipDirs -contains $_ }) -and
  -not ($skipFiles -contains $_.Name) -and
  -not ($skipExts -contains $_.Extension.ToLowerInvariant())
}
function Get-GitBlobSha([byte[]]$bytes) {
  $sha1 = [Security.Cryptography.SHA1]::Create()
  $header = [Text.Encoding]::ASCII.GetBytes("blob $($bytes.Length)`0")
  $all = New-Object byte[] ($header.Length + $bytes.Length)
  [Array]::Copy($header, 0, $all, 0, $header.Length)
  [Array]::Copy($bytes, 0, $all, $header.Length, $bytes.Length)
  return ([BitConverter]::ToString($sha1.ComputeHash($all)) -replace '-', '').ToLowerInvariant()
}
$i = 0
$uploaded = 0
foreach ($f in $files) {
  $i++
  $rel = $f.FullName.Substring($root.Length + 1) -replace '\\', '/'
  $bytes = [IO.File]::ReadAllBytes($f.FullName)
  $localSha = Get-GitBlobSha $bytes
  $sha = $null
  try {
    $existing = Invoke-RestMethod -Uri "https://api.github.com/repos/$Owner/$Repo/contents/$rel" -Headers $headers
    if ($existing.sha) { $sha = $existing.sha }
  } catch { }
  if ($sha -and $sha -eq $localSha) {
    Write-Host "[$i/$($files.Count)] unchanged $rel"
    continue
  }
  $body = @{
    message = "chore: sync $rel"
    content = [Convert]::ToBase64String($bytes)
  }
  if ($sha) { $body.sha = $sha }
  try {
    Invoke-RestMethod -Uri "https://api.github.com/repos/$Owner/$Repo/contents/$rel" -Method Put -Headers $headers `
      -ContentType 'application/json' -Body ($body | ConvertTo-Json) -TimeoutSec 600 | Out-Null
    $uploaded++
    Write-Host "[$i/$($files.Count)] $rel"
  } catch {
    Write-Warning "upload failed: $rel -> $($_.ErrorDetails.Message)"
  }
}
Write-Host "source sync done: $($files.Count) files, $uploaded uploaded"

# --- 4.1 remove a stray latest.yml pushed to the repo root (wrong place;
#        electron-updater reads latest.yml from release assets only) -----------
try {
  $stray = Invoke-RestMethod -Uri "https://api.github.com/repos/$Owner/$Repo/contents/latest.yml" -Headers $headers
  if ($stray.sha) {
    Invoke-RestMethod -Uri "https://api.github.com/repos/$Owner/$Repo/contents/latest.yml" -Method Delete -Headers $headers `
      -ContentType 'application/json' -Body (@{ message = 'chore: remove latest.yml from repo root (belongs in release assets)'; sha = $stray.sha } | ConvertTo-Json) | Out-Null
    Write-Host 'removed stray latest.yml from repo root'
  }
} catch { }

# --- 5. create release -------------------------------------------------------
$tag = "v$version"
$releaseBody = @"
KTG ${tag} - installer and portable build.

What's new in ${tag}:
- Windows startup fixes: the app now starts as a normal user (proxy mode needs no administrator rights), which avoids the Electron 45 elevated-sandbox crash that silently closed the app on some Windows 10/11 setups
- System-wide TUN and per-app VPN ask for administrator rights only when needed, with a "Run as administrator" button in Settings and in the Apps view
- Automatic compatibility relaunch when the GPU/renderer cannot start (for example machines with virtual display adapters), with the reason recorded in startup-fallback.log
- More reliable elevation detection (whoami integrity level instead of net session), fixing TUN/per-app on systems with the Server service disabled
- Hardened Windows proxy helper: timeout, non-interactive PowerShell, and the WinINET refresh notification no longer fails the proxy operation
- Online speed test with selectable server, fixed VPN-mode speed test and corrected 1024-based speed units
- Faster update downloader (parallel connections with resume), release notes in the update panel, and faster update checks
- Per-app VPN (Discord, YouTube, Twitch, Steam, Riot, Epic) with working "Run as administrator" restart
- Server management improvements, app-wide bug-fix round and performance optimizations

Notes:
- Requirements: Windows 10 (x64, 22H2 recommended) or Windows 11 x64. Windows 10 32-bit, Windows 10 on ARM and Windows 7/8 are not supported by the x64 Electron runtime.
- SmartScreen: first run, choose More info then Run anyway.
- Auto-update: installed 0.1.x apps check this release feed automatically and offer this 2.0.0 update.
"@
$release = $null
try {
  $release = Invoke-RestMethod -Uri "https://api.github.com/repos/$Owner/$Repo/releases" -Method Post -Headers $headers `
    -ContentType 'application/json' -Body (@{
      tag_name    = $tag
      name        = "KTG $tag"
      body        = $releaseBody
      draft       = $false
      prerelease  = $false
    } | ConvertTo-Json)
  Write-Host "release created: $tag"
} catch {
  $msg = $_.ErrorDetails.Message
  if ($msg -match 'already_exists') {
    $all = Invoke-RestMethod -Uri "https://api.github.com/repos/$Owner/$Repo/releases" -Headers $headers
    $release = $all | Where-Object { $_.tag_name -eq $tag } | Select-Object -First 1
    Write-Host "release exists: $tag"
  } else { throw }
}
if ($release) {
  # keep the release notes in sync when re-running the publisher for the same tag
  Invoke-RestMethod -Uri "https://api.github.com/repos/$Owner/$Repo/releases/$($release.id)" -Method Patch -Headers $headers `
    -ContentType 'application/json' -Body (@{ name = "KTG $tag"; body = $releaseBody } | ConvertTo-Json) | Out-Null
} else {
  throw "could not create or find release $tag"
}

# --- 6. upload release assets ------------------------------------------------
$assetNames = @(
  "KTG-Setup-$version.exe",
  "KTG-Setup-$version.exe.blockmap",
  "KTG-Portable-$version.exe",
  "KTG-Portable-$version.exe.blockmap",
  'latest.yml'
)
foreach ($name in $assetNames) {
  $path = Join-Path $root (Join-Path 'dist' $name)
  if (-not (Test-Path $path)) { Write-Warning "missing asset: $name"; continue }
  $existing = $release.assets | Where-Object { $_.name -eq $name }
  if ($existing) {
    Invoke-RestMethod -Uri "https://api.github.com/repos/$Owner/$Repo/releases/assets/$($existing.id)" -Method Delete -Headers $headers | Out-Null
    Write-Host "replacing asset: $name"
  }
  # Windows PowerShell 5.x Invoke-RestMethod drops the connection on large
  # binary uploads ("underlying connection was closed"), so use the system
  # curl.exe that ships with Windows 10 1803+ and retry on transient errors.
  $uploadUrl = "https://uploads.github.com/repos/$Owner/$Repo/releases/$($release.id)/assets?name=$name"
  $ok = $false
  for ($attempt = 1; $attempt -le 3 -and -not $ok; $attempt++) {
    $respFile = [IO.Path]::GetTempFileName()
    try {
      & curl.exe -sS -L --connect-timeout 30 --max-time 1800 `
        -X POST -H "Authorization: Bearer $Token" -H 'Accept: application/vnd.github+json' `
        -H 'Content-Type: application/octet-stream' -H 'Expect:' `
        --data-binary "@$path" -o $respFile -w '%{http_code}' $uploadUrl | Out-Null
      $code = $LASTEXITCODE
      $respText = ''
      if (Test-Path $respFile) { $respText = Get-Content $respFile -Raw -ErrorAction SilentlyContinue }
      if ($code -eq 0 -and $respText -match '"state"\s*:\s*"(uploaded|starter)"') {
        $ok = $true
      } else {
        Write-Warning "upload attempt $attempt failed for $name (curl=$code): $($respText.Substring(0, [Math]::Min(300, $respText.Length)))"
        Start-Sleep -Seconds (3 * $attempt)
      }
    } finally {
      Remove-Item $respFile -Force -ErrorAction SilentlyContinue
    }
  }
  if (-not $ok) { throw "asset upload failed: $name" }
  Write-Host "uploaded asset: $name ($([math]::Round((Get-Item $path).Length / 1MB, 1)) MB)"
}

Write-Host ""
Write-Host "DONE - release: $($release.html_url)"
Write-Host "update feed: https://github.com/$Owner/$Repo/releases/latest"
