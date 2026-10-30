param(
    [switch]$Launch
)

$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$local = Join-Path $env:LOCALAPPDATA 'PersonaHub'
$release = Join-Path $local 'build\release'
$install = Join-Path $local 'app'
$releaseExe = Join-Path $release 'persona-hub.exe'
$resources = Join-Path $root 'src-tauri\resources\app'
$icon = Join-Path $root 'src-tauri\icons\pet.ico'
$data = Join-Path $local 'data'

if (-not (Test-Path $releaseExe)) {
    throw "Release exe not found: $releaseExe. Run: npm run tauri build -- --no-bundle"
}
if (-not (Test-Path (Join-Path $resources 'server\index.mts'))) {
    throw "Packaged resources not found: $resources. Run the release build first."
}
if (-not (Test-Path $icon)) {
    throw "Shortcut icon not found: $icon"
}

Get-Process persona-hub -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Seconds 2

if (Test-Path $install) {
    Remove-Item $install -Recurse -Force
}
New-Item -ItemType Directory -Force -Path $install | Out-Null
Copy-Item $releaseExe (Join-Path $install 'persona-hub.exe')
Copy-Item $resources (Join-Path $install 'app') -Recurse
Copy-Item $icon (Join-Path $install 'pet.ico')

# 首次安装时把仓库里的 Key/设置带过去；已有数据不覆盖。
New-Item -ItemType Directory -Force -Path $data | Out-Null
$repoEnv = Join-Path $root '.env'
$dataEnv = Join-Path $data '.env'
if ((Test-Path $repoEnv) -and -not (Test-Path $dataEnv)) {
    Copy-Item $repoEnv $dataEnv
    Write-Host 'Copied .env into app data'
}
$repoSettings = Join-Path $root 'config\web-settings.json'
$dataSettings = Join-Path $data 'config\web-settings.json'
if ((Test-Path $repoSettings) -and -not (Test-Path $dataSettings)) {
    New-Item -ItemType Directory -Force -Path (Split-Path $dataSettings) | Out-Null
    Copy-Item $repoSettings $dataSettings
    $repoPatches = Join-Path $root 'config\persona-patches'
    if (Test-Path $repoPatches) {
        Copy-Item $repoPatches (Join-Path $data 'config\persona-patches') -Recurse -Force
    }
    Write-Host 'Copied web settings into app data'
}

$shell = New-Object -ComObject WScript.Shell
$links = @(
    (Join-Path ([Environment]::GetFolderPath('Desktop')) 'Persona Hub.lnk'),
    (Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\Persona Hub.lnk')
)
foreach ($link in $links) {
    $shortcut = $shell.CreateShortcut($link)
    $shortcut.TargetPath = (Join-Path $install 'persona-hub.exe')
    $shortcut.WorkingDirectory = $install
    # 用 exe 内嵌图标，避免 pet.ico 被资源管理器图标缓存当成未知文件。
    $shortcut.IconLocation = "$(Join-Path $install 'persona-hub.exe'),0"
    $shortcut.Description = 'Persona Hub - 本地 AI 伙伴'
    $shortcut.Save()
    # DSH 工作区/桌面的 Low 完整性会让资源管理器读不到快捷方式图标；显式设为 Medium。
    & icacls $link /setintegritylevel Medium | Out-Null
    Write-Host "Shortcut: $link"
}

# 重建快捷方式后刷新一次资源管理器图标缓存；失败不影响安装。
$windowsDir = if ($env:WINDIR) { $env:WINDIR } else { [Environment]::GetFolderPath('Windows') }
$ie4uinit = if ($windowsDir) { Join-Path $windowsDir 'System32\ie4uinit.exe' } else { $null }
if ($ie4uinit -and (Test-Path $ie4uinit)) {
    Start-Process $ie4uinit -ArgumentList '-show' -NoNewWindow -Wait
}

Write-Host "Installed to: $install"

if ($Launch) {
    Start-Process (Join-Path $install 'persona-hub.exe')
}
