# Downloads sing-box into bin/ (for building from source; published
# installers already bundle it).
#   powershell -File tools\fetch-singbox.ps1 [-Version 1.14.7]

param([string]$Version = '1.14.7')

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

New-Item -ItemType Directory -Force -Path .downloads, bin | Out-Null
$zip = ".downloads\sing-box-$Version-windows-amd64.zip"
Invoke-WebRequest -Uri "https://github.com/SagerNet/sing-box/releases/download/v$Version/sing-box-$Version-windows-amd64.zip" -OutFile $zip -UseBasicParsing
Expand-Archive -Path $zip -DestinationPath .downloads\sbx -Force
$exe = Get-ChildItem .downloads\sbx -Recurse -Filter 'sing-box.exe' | Select-Object -First 1
Copy-Item $exe.FullName .\bin\sing-box.exe -Force
& .\bin\sing-box.exe version
