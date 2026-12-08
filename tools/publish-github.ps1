# One-shot GitHub publisher for TahaVPN (no git required - pure REST API).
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
$skipDirs = @('node_modules', 'dist', '.downloads', '.git', 'New folder')
$skipFiles = @('.gh-token')
$files = Get-ChildItem $root -Recurse -File | Where-Object {
  $rel = $_.FullName.Substring($root.Length + 1)
  $parts = $rel -split '\\'
  -not ($parts | Where-Object { $skipDirs -contains $_ }) -and
  -not ($skipFiles -contains $_.Name) -and
  $_.Extension -ne '.log'
}
$i = 0
foreach ($f in $files) {
  $i++
  $rel = $f.FullName.Substring($root.Length + 1) -replace '\\', '/'
  $sha = $null
  try {
    $existing = Invoke-RestMethod -Uri "https://api.github.com/repos/$Owner/$Repo/contents/$rel" -Headers $headers
    if ($existing.sha) { $sha = $existing.sha }
  } catch { }
  $body = @{
    message = "chore: sync $rel"
    content = [Convert]::ToBase64String([IO.File]::ReadAllBytes($f.FullName))
  }
  if ($sha) { $body.sha = $sha }
  try {
    Invoke-RestMethod -Uri "https://api.github.com/repos/$Owner/$Repo/contents/$rel" -Method Put -Headers $headers `
      -ContentType 'application/json' -Body ($body | ConvertTo-Json) -TimeoutSec 600 | Out-Null
    Write-Host "[$i/$($files.Count)] $rel"
  } catch {
    Write-Warning "upload failed: $rel -> $($_.ErrorDetails.Message)"
  }
}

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
TahaVPN ${tag} - installer and portable build.

What's new in ${tag}:
- Cloudflare Warp mode: one switch registers a Warp config and connects through it (also reconnects live)
- Application themes in Settings: blue/black, red/black, purple/black
- Fixed 1024x640 window (not resizable)
- Config backup: download/upload your servers and subscriptions as JSON
- App version shown at the bottom of Settings
- Faster, wider two-column layout

Notes:
- SmartScreen: first run, choose More info then Run anyway.
- Auto-update: installed 0.1.x apps check this release feed automatically and offer the new version.
"@
$release = $null
try {
  $release = Invoke-RestMethod -Uri "https://api.github.com/repos/$Owner/$Repo/releases" -Method Post -Headers $headers `
    -ContentType 'application/json' -Body (@{
      tag_name    = $tag
      name        = "TahaVPN $tag"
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

# --- 6. upload release assets ------------------------------------------------
$assetNames = @(
  "TahaVPN-Setup-$version.exe",
  "TahaVPN-Setup-$version.exe.blockmap",
  "TahaVPN-Portable-$version.exe",
  "TahaVPN-Portable-$version.exe.blockmap",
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
  Invoke-RestMethod -Uri "https://uploads.github.com/repos/$Owner/$Repo/releases/$($release.id)/assets?name=$name" `
    -Method Post -Headers $headers -ContentType 'application/octet-stream' -InFile $path -TimeoutSec 3600 | Out-Null
  Write-Host "uploaded asset: $name ($([math]::Round((Get-Item $path).Length / 1MB, 1)) MB)"
}

Write-Host ""
Write-Host "DONE - release: $($release.html_url)"
Write-Host "update feed: https://github.com/$Owner/$Repo/releases/latest"
