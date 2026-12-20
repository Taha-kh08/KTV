# Downloads the bundled warp-plus (Psiphon mode sidecar) into bin\.
#   powershell -File tools\fetch-warpplus.ps1
# Pinned release: bepass-org/warp-plus v1.2.6 (windows-amd64)

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$version = 'v1.2.6'
$url = "https://github.com/bepass-org/warp-plus/releases/download/$version/warp-plus_windows-amd64.zip"
$sha256 = 'ef7b1f9b9b019d0518eee08bd160ef89ee8401df448d5ed3c6a47de0ff28280c'

$root = Split-Path -Parent $PSScriptRoot
$zip = Join-Path $env:TEMP 'warp-plus.zip'
$outDir = Join-Path $env:TEMP 'warp-plus-x'

Write-Host "downloading $url"
Invoke-WebRequest -Uri $url -OutFile $zip -UseBasicParsing
$actual = (Get-FileHash $zip -Algorithm SHA256).Hash.ToLower()
if ($actual -ne $sha256) { throw "checksum mismatch: $actual" }

if (Test-Path $outDir) { Remove-Item -Recurse -Force $outDir }
Expand-Archive -Path $zip -DestinationPath $outDir -Force
Copy-Item (Join-Path $outDir 'warp-plus.exe') (Join-Path $root 'bin\warp-plus.exe') -Force
Copy-Item (Join-Path $outDir 'LICENSE') (Join-Path $root 'bin\warp-plus-LICENSE') -Force
Write-Host 'bin\warp-plus.exe ready'
