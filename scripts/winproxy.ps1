param(
  [switch]$Enable,
  [int]$Port = 2080
)

$ErrorActionPreference = 'Stop'
$basePath = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Internet Settings'

try {
  if ($Enable) {
    Set-ItemProperty -Path $basePath -Name ProxyEnable -Value 1 -Type DWord
    Set-ItemProperty -Path $basePath -Name ProxyServer -Value "127.0.0.1:$Port" -Type String
    Set-ItemProperty -Path $basePath -Name ProxyOverride -Value 'localhost;127.*;192.168.*;10.*;172.*;<local>' -Type String
    $message = "proxy-on:127.0.0.1:$Port"
  } else {
    Set-ItemProperty -Path $basePath -Name ProxyEnable -Value 0 -Type DWord
    $message = 'proxy-off'
  }
} catch {
  [Console]::Error.WriteLine($_.Exception.Message)
  exit 1
}
Write-Output $message

# Broadcast WM_SETTINGCHANGE so running apps reload WinINET settings. This is
# best-effort: Add-Type needs csc.exe and can be blocked by policy or AV, but
# the registry change above is already applied and still reaches new
# processes, so never fail the proxy operation because of the notification.
try {
  $sig = '[DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Auto)] public static extern IntPtr SendMessageTimeout(IntPtr hWnd, uint Msg, UIntPtr wParam, string lParam, uint fuFlags, uint uTimeout, out UIntPtr lpdwResult);'
  $type = Add-Type -MemberDefinition $sig -Name Win32ProxyNotify -Namespace Win32 -PassThru -ErrorAction Stop
  $result = [UIntPtr]::Zero
  [void]$type::SendMessageTimeout([IntPtr]0xFFFF, 0x001A, [UIntPtr]::Zero, 'Internet Settings', 2, 5000, [ref]$result)
} catch { }
exit 0
