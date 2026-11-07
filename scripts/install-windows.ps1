param(
    [switch]$Launch
)

$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$localRoot = Join-Path $env:LOCALAPPDATA 'PersonaHub'
$install = Join-Path $localRoot 'app'
$resources = Join-Path $root 'src-tauri\resources\app'
$icon = Join-Path $root 'src-tauri\icons\icon.ico'
$data = Join-Path $localRoot 'data'

# Accept either cargo output location: the workspace-external build dir or the
# repository's default src-tauri\target.
$releaseCandidates = @(
    (Join-Path $root 'src-tauri\target\release\persona-hub.exe'),
    (Join-Path $localRoot 'build\release\persona-hub.exe')
)
# 两处都可能留有旧构建；安装最新的那个，避免把刚构建的 exe 换成旧文件。
$releaseExe = $null
$newestWrite = [datetime]::MinValue
foreach ($candidate in $releaseCandidates) {
    if (-not (Test-Path $candidate)) { continue }
    $item = Get-Item $candidate
    if ($item.LastWriteTimeUtc -gt $newestWrite) {
        $newestWrite = $item.LastWriteTimeUtc
        $releaseExe = $candidate
    }
}
if (-not $releaseExe) {
    throw "Release exe not found. Tried: $($releaseCandidates -join '; '). Run: npm run tauri build -- --no-bundle"
}

if (-not (Test-Path (Join-Path $resources 'server\index.mts'))) {
    throw "Packaged resources not found: $resources. Run the release build first."
}
if (-not (Test-Path $icon)) {
    throw "Shortcut icon not found: $icon"
}

$running = Get-Process persona-hub -ErrorAction SilentlyContinue
if ($running) {
    $running | Stop-Process -Force
    Write-Host 'Stopped the running Persona Hub process.'
}

if (Test-Path $install) {
    # Refuse to remove anything that is not the PersonaHub install directory.
    $expectedPath = [System.IO.Path]::GetFullPath($install)
    $localPath = [System.IO.Path]::GetFullPath($localRoot)
    if (-not $expectedPath.StartsWith($localPath, [System.StringComparison]::OrdinalIgnoreCase)) {
        throw "Refusing to remove unexpected path: $expectedPath"
    }
    $hasMarker = ((Test-Path (Join-Path $install 'persona-hub.exe')) -or
        (Test-Path (Join-Path $install 'app\server\index.mts')))
    if (-not $hasMarker) {
        throw "Refusing to remove ${install}: Persona Hub marker files are missing."
    }

    # The sidecar has a 2-second parent watchdog; do not rely on a fixed sleep.
    # Retry the delete for up to ~7.5 seconds while node.exe releases the files.
    $removed = $false
    for ($attempt = 0; $attempt -lt 15; $attempt++) {
        try {
            Remove-Item $install -Recurse -Force -ErrorAction Stop
            $removed = $true
            break
        } catch {
            Start-Sleep -Milliseconds 500
        }
    }
    if (-not $removed) {
        throw "Could not remove $install. Close Persona Hub / node.exe and run the installer again."
    }
}

New-Item -ItemType Directory -Force -Path $install | Out-Null
Copy-Item $releaseExe (Join-Path $install 'persona-hub.exe')
Copy-Item $resources (Join-Path $install 'app') -Recurse
Copy-Item $icon (Join-Path $install 'pet.ico')
# Separate icon file with a path Explorer has not cached. Windows caches the
# old exe/icon by path; using a fresh file makes the new orb show immediately.
$shortcutIcon = Join-Path $install 'PersonaHub.ico'
Copy-Item $icon $shortcutIcon

# First install only: carry the repository .env/settings into app data.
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
    # Use the dedicated PersonaHub.ico copy; Explorer's icon cache is keyed by
    # path, and the old exe path may keep the previous icon for a long time.
    $shortcut.IconLocation = "$shortcutIcon,0"
    $shortcut.Description = 'Persona Hub - local AI companion'
    $shortcut.Save()
    # The DSH sandbox can leave the Desktop at Low integrity, which makes
    # Explorer show a generic icon; set this shortcut back to Medium.
    & icacls $link /setintegritylevel Medium | Out-Null
    if ($LASTEXITCODE -ne 0) {
        Write-Warning "Could not set Medium integrity on $link (icacls exit $LASTEXITCODE); icon/warning may persist."
    }
    Write-Host "Shortcut: $link"
}

# Refresh Explorer's icon cache; a failure here does not affect the install.
$windowsDir = if ($env:WINDIR) { $env:WINDIR } else { [Environment]::GetFolderPath('Windows') }
$ie4uinit = if ($windowsDir) { Join-Path $windowsDir 'System32\ie4uinit.exe' } else { $null }
if ($ie4uinit -and (Test-Path $ie4uinit)) {
    Start-Process $ie4uinit -ArgumentList '-show' -NoNewWindow -Wait
}

Write-Host "Installed to: $install"

if ($Launch) {
    Start-Process (Join-Path $install 'persona-hub.exe')
}
