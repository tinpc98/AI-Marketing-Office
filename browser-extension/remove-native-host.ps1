$ErrorActionPreference = 'Stop'
foreach ($browserKey in @(
  'HKCU:\Software\Google\Chrome\NativeMessagingHosts\com.aimo.facebook_planner',
  'HKCU:\Software\Microsoft\Edge\NativeMessagingHosts\com.aimo.facebook_planner'
)) {
  if (Test-Path -LiteralPath $browserKey) {
    $manifestPath = (Get-Item -LiteralPath $browserKey).GetValue('')
    if ($manifestPath -and $manifestPath -like (Join-Path $env:LOCALAPPDATA 'AI Marketing Office\browser-extension-bridge\native-host.json')) {
      Remove-Item -LiteralPath $browserKey -Force
    }
  }
}
Write-Output 'Đã gỡ đăng ký Native Messaging host của POC. Tệp trong AppData được giữ lại để tránh xóa dữ liệu ngoài ý muốn.'