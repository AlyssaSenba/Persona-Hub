@echo off
setlocal
cd /d "%~dp0"

rem This workspace is marked low integrity by the Windows sandbox on this
rem machine. An exe built inside it would also run at low integrity, and
rem WebView2 could not create its data directory under %LOCALAPPDATA%.
rem Building outside the workspace keeps the exe at medium integrity.
if "%CARGO_TARGET_DIR%"=="" set "CARGO_TARGET_DIR=%LOCALAPPDATA%\PersonaHub\build"

rem Make cargo available when the script is launched from Explorer.
set "PATH=%USERPROFILE%\.cargo\bin;%PATH%"

if not exist "node_modules" (
  echo Installing dependencies...
  call npm install
  if errorlevel 1 (
    echo npm install failed.
    pause
    exit /b 1
  )
)

if not exist "out\renderer\index.html" (
  echo Building frontend...
  call npm run build
  if errorlevel 1 (
    echo Frontend build failed.
    pause
    exit /b 1
  )
)

rem Start the local Node service if it is not already listening on 4173.
powershell -NoProfile -Command "try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 1 http://127.0.0.1:4173/api/settings | Out-Null; exit 0 } catch { exit 1 }"
if errorlevel 1 (
  echo Starting Persona Lab server...
  start "Persona Lab server" cmd /c "set NO_OPEN=1&& npm start"
  powershell -NoProfile -Command "$ok = $false; for ($i = 0; $i -lt 40; $i++) { try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 1 http://127.0.0.1:4173/api/settings | Out-Null; $ok = $true; break } catch { Start-Sleep -Milliseconds 500 } }; if (-not $ok) { exit 1 }"
  if errorlevel 1 (
    echo Failed to start the local server on 127.0.0.1:4173.
    pause
    exit /b 1
  )
)

call npm run tauri dev
