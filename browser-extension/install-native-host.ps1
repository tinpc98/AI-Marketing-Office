param(
  [string]$NodePath
)
$ErrorActionPreference = 'Stop'
$extensionId = 'fpeohihkbhijmaijkakocnojhcbfngph'
$hostName = 'com.aimo.facebook_planner'
$repoRoot = Split-Path -Parent $PSScriptRoot
$bridgeRoot = Join-Path $env:LOCALAPPDATA 'AI Marketing Office\browser-extension-bridge'

if (-not $NodePath) {
  $installedNode = Join-Path $env:LOCALAPPDATA 'Programs\AI Marketing Office\node.exe'
  if (Test-Path -LiteralPath $installedNode) { $NodePath = $installedNode }
  else {
    $nodeCommand = Get-Command node.exe -ErrorAction SilentlyContinue
    if ($nodeCommand) { $NodePath = $nodeCommand.Source }
  }
}
if (-not $NodePath -or -not (Test-Path -LiteralPath $NodePath)) {
  throw 'Không tìm thấy node.exe. Truyền -NodePath tới node.exe của AI Marketing Office.'
}
$NodePath = (Resolve-Path -LiteralPath $NodePath).Path
$desktopTarget = Join-Path $bridgeRoot 'desktop'
$extensionTarget = Join-Path $bridgeRoot 'browser-extension'
New-Item -ItemType Directory -Force -Path $desktopTarget, $extensionTarget | Out-Null
Copy-Item -LiteralPath (Join-Path $repoRoot 'desktop\common.mjs') -Destination $desktopTarget -Force
Copy-Item -LiteralPath (Join-Path $repoRoot 'desktop\protocol.mjs') -Destination $desktopTarget -Force
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'native-host.mjs') -Destination $extensionTarget -Force

$compilerCandidates = @(
  (Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'),
  (Join-Path $env:WINDIR 'Microsoft.NET\Framework\v4.0.30319\csc.exe')
)
$compiler = $compilerCandidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
if (-not $compiler) { throw 'Không tìm thấy .NET Framework csc.exe để tạo native host shim.' }
$launcherSource = Join-Path $PSScriptRoot 'native-host-launcher.cs'
$launcherExe = Join-Path $bridgeRoot 'native-host-launcher.exe'
& $compiler '/nologo' '/target:exe' ('/out:' + $launcherExe) $launcherSource
if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $launcherExe)) {
  throw 'Không biên dịch được native host shim.'
}

$manifestPath = Join-Path $bridgeRoot 'native-host.json'
$hostScript = Join-Path $extensionTarget 'native-host.mjs'
$configPath = Join-Path $bridgeRoot 'native-host-config.txt'
$configText = $NodePath + [Environment]::NewLine + $hostScript + [Environment]::NewLine
[System.IO.File]::WriteAllText($configPath, $configText, [System.Text.UTF8Encoding]::new($false))
$manifest = [ordered]@{
  name = $hostName
  description = 'AI Marketing Office local, read-only Facebook Planner handoff'
  path = $launcherExe
  type = 'stdio'
  allowed_origins = @('chrome-extension://' + $extensionId + '/')
} | ConvertTo-Json -Depth 4
[System.IO.File]::WriteAllText($manifestPath, $manifest, [System.Text.UTF8Encoding]::new($false))

foreach ($browserKey in @(
  'HKCU:\Software\Google\Chrome\NativeMessagingHosts\com.aimo.facebook_planner',
  'HKCU:\Software\Microsoft\Edge\NativeMessagingHosts\com.aimo.facebook_planner'
)) {
  if (Test-Path -LiteralPath $browserKey) {
    $existing = (Get-Item -LiteralPath $browserKey).GetValue('')
    if ($existing -and $existing -ne $manifestPath) {
      throw ('Native host đã đăng ký tới manifest khác: ' + $browserKey + '. Không ghi đè cấu hình hiện có.')
    }
  } else {
    New-Item -Path $browserKey -Force | Out-Null
  }
  Set-Item -LiteralPath $browserKey -Value $manifestPath -Force
}
Write-Output ('Native host đã đăng ký cho Chrome và Edge: ' + $manifestPath)
Write-Output ('Extension ID cố định: ' + $extensionId)
Write-Output 'Tiếp theo: mở chrome://extensions hoặc edge://extensions, bật Developer mode và Load unpacked tới thư mục browser-extension trong repo.'