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

$shell = New-Object -ComObject WScript.Shell
$links = @(
    (Join-Path ([Environment]::GetFolderPath('Desktop')) 'Persona Hub.lnk'),
    (Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\Persona Hub.lnk')
)
foreach ($link in $links) {
    $shortcut = $shell.CreateShortcut($link)
    $shortcut.TargetPath = (Join-Path $install 'persona-hub.exe')
    $shortcut.WorkingDirectory = $install
    $shortcut.IconLocation = (Join-Path $install 'pet.ico')
    $shortcut.Description = 'Persona Hub - 本地 AI 伙伴'
    $shortcut.Save()
    Write-Host "Shortcut: $link"
}

Write-Host "Installed to: $install"

if ($Launch) {
    Start-Process (Join-Path $install 'persona-hub.exe')
}
