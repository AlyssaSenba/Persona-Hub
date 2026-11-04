param(
    [string]$Exe,
    [string]$Resources,
    [int]$WaitSeconds = 25,
    [switch]$Keep
)

# 桌宠气泡 Windows E2E：
# - 用临时 PERSONA_HUB_HOME 启动 release exe（不会碰 %LOCALAPPDATA% 里的真实聊天/记忆/Key）
# - 主窗口用 --autostart 隐藏，桌宠可见
# - 通过 /api/chat 排两条 10/11 秒后的提醒，走 scheduled -> proactive -> SSE -> show_bubble
# - 枚举 Win32 窗口，确认气泡窗口从隐藏变为可见，且高度能容纳两条消息
# 需要先：npm run tauri build -- --no-bundle（或已安装版 exe + 对应 resources/app）

$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
if (-not $Exe) {
    $candidates = @(
        (Join-Path $root 'src-tauri\target\release\persona-hub.exe'),
        (Join-Path $env:LOCALAPPDATA 'PersonaHub\build\release\persona-hub.exe'),
        (Join-Path $env:LOCALAPPDATA 'PersonaHub\app\persona-hub.exe')
    )
    $Exe = $candidates | Where-Object { Test-Path $_ } | Select-Object -First 1
}
if (-not $Exe -or -not (Test-Path $Exe)) {
    throw "找不到 release exe。先运行：`$env:CARGO_TARGET_DIR='$env:LOCALAPPDATA\PersonaHub\build'; npm run tauri build -- --no-bundle"
}
if (-not $Resources) {
    $Resources = Join-Path $root 'src-tauri\resources\app'
}
if (-not (Test-Path (Join-Path $Resources 'server\index.mts'))) {
    throw "找不到打包资源：$Resources。先运行 npm run build:app。"
}

$running = Get-Process persona-hub -ErrorAction SilentlyContinue
if ($running) {
    throw "Persona Hub 已在运行（PID $($running.Id -join ', ')）。E2E 需要独占启动，请先从托盘退出。"
}

Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class PersonaE2EWin32 {
    public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
    [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc callback, IntPtr lParam);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int maxCount);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);
    public struct RECT { public int Left, Top, Right, Bottom; }
}
'@

function Get-PersonaWindows([int]$processId) {
    $result = New-Object System.Collections.Generic.List[object]
    $callback = [PersonaE2EWin32+EnumWindowsProc]{
        param([IntPtr]$handle, [IntPtr]$param)
        $windowPid = [uint32]0
        [PersonaE2EWin32]::GetWindowThreadProcessId($handle, [ref]$windowPid) | Out-Null
        if ($windowPid -eq $processId) {
            $title = New-Object System.Text.StringBuilder 256
            [PersonaE2EWin32]::GetWindowText($handle, $title, 256) | Out-Null
            $rect = New-Object PersonaE2EWin32+RECT
            [PersonaE2EWin32]::GetWindowRect($handle, [ref]$rect) | Out-Null
            $result.Add([pscustomobject]@{
                Handle = $handle
                Title = $title.ToString()
                Visible = [PersonaE2EWin32]::IsWindowVisible($handle)
                Width = $rect.Right - $rect.Left
                Height = $rect.Bottom - $rect.Top
                Left = $rect.Left
                Top = $rect.Top
            })
        }
        return $true
    }
    [PersonaE2EWin32]::EnumWindows($callback, [IntPtr]::Zero) | Out-Null
    return $result
}

function Wait-Api([string]$testHome) {
    $log = Join-Path $testHome 'data\logs\sidecar.log'
    $deadline = (Get-Date).AddSeconds(30)
    while ((Get-Date) -lt $deadline) {
        if (Test-Path $log) {
            $text = Get-Content $log -Raw
            $match = [regex]::Match($text, 'Persona Lab \(web\) is running at (http://127\.0\.0\.1:\d+)')
            if ($match.Success) {
                $api = $match.Groups[1].Value
                try {
                    $health = Invoke-RestMethod -Uri "$api/api/health" -TimeoutSec 2
                    if ($health.ok) { return $api }
                } catch {
                    # 端口刚写入日志，服务可能还在初始化。
                }
            }
        }
        Start-Sleep -Milliseconds 250
    }
    throw 'sidecar 没有在 30 秒内启动；看临时目录下的 data\logs\sidecar.log。'
}

function Post-Chat([string]$api, [string]$text) {
    $body = @{ requestId = [guid]::NewGuid().ToString('N'); text = $text; history = @() } | ConvertTo-Json -Depth 4
    $response = Invoke-WebRequest -UseBasicParsing -Method Post -Uri "$api/api/chat" `
        -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($body)) -TimeoutSec 20
    if ($response.StatusCode -ne 200) { throw "POST /api/chat 返回 $($response.StatusCode)" }
}

# 注意：DSH/沙箱的 %TEMP% 可能被重定向到带 ACL 限制的目录，WebView2 会以
# E_UNEXPECTED 创建失败。E2E 数据放到仓库 out/（已 gitignore）下的临时目录。
$outRoot = Join-Path $root 'out'
New-Item -ItemType Directory -Force -Path $outRoot | Out-Null
$temp = Join-Path $outRoot ("e2e-bubble-" + [guid]::NewGuid().ToString('N'))
$testHome = Join-Path $temp 'home'
$harness = Join-Path $temp 'harness'
$process = $null
$oldHome = $env:PERSONA_HUB_HOME

try {
    New-Item -ItemType Directory -Force -Path $harness, (Join-Path $testHome 'data\config') | Out-Null
    Set-Content -Path (Join-Path $testHome 'data\config\autostart') -Value '0' -NoNewline
    Copy-Item $Exe (Join-Path $harness 'persona-hub.exe')
    New-Item -ItemType Junction -Path (Join-Path $harness 'app') -Target (Resolve-Path $Resources) | Out-Null

    $env:PERSONA_HUB_HOME = $testHome
    $process = Start-Process -FilePath (Join-Path $harness 'persona-hub.exe') `
        -ArgumentList '--autostart' -PassThru

    $api = Wait-Api $testHome
    Start-Sleep -Seconds 2
    $process.Refresh()
    if ($process.HasExited) {
        $startup = Join-Path $testHome 'data\logs\startup.log'
        $sidecar = Join-Path $testHome 'data\logs\sidecar.log'
        if (Test-Path $startup) { Get-Content $startup -Tail 20 | Write-Host }
        if (Test-Path $sidecar) { Get-Content $sidecar -Tail 20 | Write-Host }
        throw "Persona Hub 启动后退出（exit code $($process.ExitCode)）；见 $temp 下的日志。"
    }

    $windows = Get-PersonaWindows $process.Id
    $bubble = $windows | Where-Object { $_.Title -eq 'Persona Hub Bubble' } | Select-Object -First 1
    if (-not $bubble) {
        # WebView2 首次创建/页面标题可能比 sidecar 慢，再等几秒。
        $windowDeadline = (Get-Date).AddSeconds(10)
        while (-not $bubble -and (Get-Date) -lt $windowDeadline) {
            Start-Sleep -Milliseconds 300
            $windows = Get-PersonaWindows $process.Id
            $bubble = $windows | Where-Object { $_.Title -eq 'Persona Hub Bubble' } | Select-Object -First 1
        }
    }
    if (-not $bubble) {
        $titles = ($windows | ForEach-Object { "[$($_.Title)] vis=$($_.Visible)" }) -join '; '
        throw "启动后没有找到 Persona Hub Bubble 窗口。当前窗口：$titles"
    }
    if ($bubble.Visible) { throw '启动时气泡窗口不应可见。' }
    Write-Host "OK 启动：主窗口隐藏，气泡初始隐藏（$($bubble.Width)x$($bubble.Height)）。"

    Post-Chat $api '10 秒后提醒我喝水'
    Post-Chat $api '11 秒后提醒我休息'
    Write-Host '已排两条提醒，等待 scheduler/SSE/气泡渲染...'

    $deadline = (Get-Date).AddSeconds($WaitSeconds)
    $visible = $null
    while ((Get-Date) -lt $deadline) {
        Start-Sleep -Milliseconds 500
        $windows = Get-PersonaWindows $process.Id
        $bubble = $windows | Where-Object { $_.Title -eq 'Persona Hub Bubble' } | Select-Object -First 1
        if ($bubble -and $bubble.Visible -and $bubble.Height -ge 100) {
            $visible = $bubble
            break
        }
    }
    if (-not $visible) {
        $bubble = (Get-PersonaWindows $process.Id) | Where-Object { $_.Title -eq 'Persona Hub Bubble' } | Select-Object -First 1
        throw "气泡没有在 $WaitSeconds 秒内显示两条消息（当前: $($bubble | ConvertTo-Json -Compress)）。"
    }

    if ($visible.Width -lt 200 -or $visible.Width -gt 500) {
        throw "气泡宽度异常：$($visible.Width)"
    }
    if ($visible.Height -lt 100 -or $visible.Height -gt 500) {
        throw "气泡高度异常：$($visible.Height)"
    }
    Write-Host "OK 气泡：可见 $($visible.Width)x$($visible.Height)，位置 $($visible.Left),$($visible.Top)，高度足以容纳两条消息。"

    $pet = (Get-PersonaWindows $process.Id) | Where-Object { $_.Title -eq 'Persona Hub Pet' } | Select-Object -First 1
    if (-not $pet -or -not $pet.Visible) { throw '桌宠窗口不可见。' }
    if ($visible.Top -ge $pet.Top) { throw "气泡没有在桌宠上方（bubble top=$($visible.Top), pet top=$($pet.Top)）。" }
    Write-Host "OK 位置：气泡在桌宠上方（bubble bottom=$($visible.Top + $visible.Height), pet top=$($pet.Top)）。"

    if (-not $Keep) {
        Write-Host 'E2E 通过。'
    } else {
        Write-Host "E2E 通过；保留进程 PID $($process.Id) 和临时目录：$temp"
    }
} finally {
    $env:PERSONA_HUB_HOME = $oldHome
    if ($process -and -not $process.HasExited) {
        # /T 连 WebView2 子进程一起结束；只杀主进程会留下 msedgewebview2，
        # 下一次启动可能因用户数据目录被占用而 WebView2 E_UNEXPECTED。
        & taskkill /PID $process.Id /T /F 2>$null | Out-Null
    }
    if (-not $Keep) {
        Start-Sleep -Seconds 2
        if (Test-Path (Join-Path $harness 'app')) {
            # 只删 junction 本身，不能递归删进仓库的 resources/app。
            [System.IO.Directory]::Delete((Join-Path $harness 'app')) | Out-Null
        }
        for ($attempt = 0; $attempt -lt 10; $attempt++) {
            try {
                Remove-Item $temp -Recurse -Force -ErrorAction Stop
                break
            } catch {
                Start-Sleep -Milliseconds 500
            }
        }
    }
}
