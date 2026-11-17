# DeepSeek 网络诊断（本机排障用，不改任何代码/数据）
#
# 用途：当 Owl 聊天报 “fetch failed / 连不上 DeepSeek” 时，双击桌面的「DS网络诊断」
# 或运行本脚本，把当时网络状态落盘；报告写到桌面 deepseek-netdiag-<时间>.txt。
#
# 会记录：当前 SSID/IP/校园 DNS、api.deepseek.com 在 4 个 DNS 下的解析结果、
# 每个 IP 的 443 建连、公网出口 IP、baidu/qq/知乎/github 对照、DeepSeek 的
# HTTP/TLS/80 端口、到 DeepSeek 与 223.5.5.5 的 traceroute，以及一次带 Key 的
# 最小 chat 调用（只报状态码，不打印 Key）。
#
# 结论怎么看：DNS 正常 + 四个 IP 全 FAIL + 百度/QQ 正常 = 出口按目的地拒绝；
# 只有某几个 IP FAIL = 个别 CDN 节点不可达；public ip 变了 = 校园 NAT 换了出口。

$ErrorActionPreference = 'Continue'
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$out = Join-Path ([Environment]::GetFolderPath('Desktop')) "deepseek-netdiag-$stamp.txt"

function Say([string]$text) {
    Write-Host $text
    Add-Content -Path $out -Value $text -Encoding UTF8
}

Say "== DeepSeek network diagnosis $stamp =="
Say ("local time: " + (Get-Date).ToString('yyyy-MM-dd HH:mm:ss'))

Say "`n-- adapter / wifi --"
try {
    $wifi = netsh wlan show interfaces
    $wifi | Where-Object { $_ -match 'SSID|Signal|State|状态|信号' } | ForEach-Object { Say $_.Trim() }
} catch { Say ("wifi info failed: " + $_.Exception.Message) }

Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway -ne $null } | ForEach-Object {
    Say ("iface: " + $_.InterfaceAlias + "  ip: " + $_.IPv4Address.IPAddress)
}
Get-DnsClientServerAddress -AddressFamily IPv4 | Where-Object { $_.ServerAddresses.Count -gt 0 } | ForEach-Object {
    Say ("dns on " + $_.InterfaceAlias + ": " + ($_.ServerAddresses -join ', '))
}

Say "`n-- DNS resolution --"
$resolvers = @(
    @{ name = 'system'; server = $null },
    @{ name = '223.5.5.5'; server = '223.5.5.5' },
    @{ name = '119.29.29.29'; server = '119.29.29.29' },
    @{ name = '8.8.8.8'; server = '8.8.8.8' }
)
$ips = New-Object System.Collections.Generic.List[string]
foreach ($r in $resolvers) {
    try {
        if ($r.server) { $ans = Resolve-DnsName -Name 'api.deepseek.com' -Server $r.server -Type A -ErrorAction Stop }
        else { $ans = Resolve-DnsName -Name 'api.deepseek.com' -Type A -ErrorAction Stop }
        $list = $ans | Where-Object { $_.IPAddress } | ForEach-Object { $_.IPAddress }
        Say ("dns[" + $r.name + "]: " + ($list -join ', '))
        foreach ($ip in $list) { if (-not $ips.Contains($ip)) { $ips.Add($ip) } }
    } catch {
        Say ("dns[" + $r.name + "]: FAILED - " + $_.Exception.Message)
    }
}
try {
    $aaaa = Resolve-DnsName -Name 'api.deepseek.com' -Type AAAA -ErrorAction Stop | Where-Object { $_.IPAddress }
    if ($aaaa) { Say ("dns[AAAA]: " + (($aaaa | ForEach-Object { $_.IPAddress }) -join ', ')) }
    else { Say "dns[AAAA]: none" }
} catch { Say "dns[AAAA]: none/error" }

Say "`n-- TCP 443 per resolved IP --"
if ($ips.Count -eq 0) { Say "(no ip resolved)" }
foreach ($ip in $ips) {
    $sw = [Diagnostics.Stopwatch]::StartNew()
    $ok = $false
    try {
        $client = New-Object Net.Sockets.TcpClient
        $task = $client.BeginConnect($ip, 443, $null, $null)
        if ($task.AsyncWaitHandle.WaitOne(6000)) {
            $client.EndConnect($task)
            $ok = $true
        }
        $client.Close()
    } catch { }
    $sw.Stop()
    Say ("tcp " + $ip + ":443 -> " + $(if ($ok) { 'OK' } else { 'FAIL' }) + " (" + $sw.ElapsedMilliseconds + " ms)")
}

Say "`n-- public egress ip (campus NAT can rotate) --"
# ip-api 只回纯 IP（英文），避开中文编码问题；失败再退到 ipip。
$pub = & curl.exe -sS --max-time 8 "http://ip-api.com/line?fields=query" 2>&1
if (($pub -join ' ') -match 'curl:') {
    $pub = & curl.exe -sS --max-time 8 "https://myip.ipip.net" 2>&1
}
$pubText = (($pub -join ' ') -replace '\s+', ' ').Trim()
if ($pubText -match '(\d{1,3}(\.\d{1,3}){3})') { $pubText = $Matches[1] }
Say ("public ip: " + $pubText)

Say "`n-- control hosts (whitelisted + non-whitelisted) --"
foreach ($u in @('https://www.baidu.com', 'https://www.qq.com', 'https://www.zhihu.com', 'https://github.com')) {
    $r = & curl.exe -sS -o NUL -w "%{http_code} %{time_total}s" --max-time 15 $u 2>&1
    Say ("curl " + $u + " -> " + ($r -join ' '))
}

Say "`n-- deepseek HTTP/TLS --"
$r = & curl.exe -sS -o NUL -w "%{http_code} %{time_total}s" --max-time 20 "https://api.deepseek.com/" 2>&1
Say ("curl https://api.deepseek.com/ -> " + ($r -join ' '))
Say "-- curl verbose (last 25 lines) --"
$v = & curl.exe -v -o NUL --max-time 20 "https://api.deepseek.com/" 2>&1
$v | Select-Object -Last 25 | ForEach-Object { Say ("  " + $_) }

Say "`n-- plain http (portal check) --"
$h = & curl.exe -sS -I --max-time 10 "http://api.deepseek.com/" 2>&1
$h | Select-Object -First 12 | ForEach-Object { Say ("  " + $_) }

Say "`n-- traceroute to first ip --"
if ($ips.Count -gt 0) {
    $t = & tracert.exe -d -h 12 -w 600 $ips[0] 2>&1
    $t | ForEach-Object { Say ("  " + $_) }
}

Say "`n-- traceroute to 223.5.5.5 (compare the campus exit path) --"
$t2 = & tracert.exe -d -h 8 -w 600 "223.5.5.5" 2>&1
$t2 | ForEach-Object { Say ("  " + $_) }

Say "`n-- model API call (same as the app, key stays local) --"
$envFile = Join-Path $env:LOCALAPPDATA 'PersonaHub\data\.env'
if (Test-Path $envFile) {
    $key = (Get-Content $envFile -Encoding UTF8 | Where-Object { $_ -match '^\s*DEEPSEEK_API_KEY\s*=' }) -replace '^\s*DEEPSEEK_API_KEY\s*=\s*', ''
    if ($key) {
        $body = '{"model":"deepseek-flash","messages":[{"role":"user","content":"ping"}],"max_tokens":4,"thinking":{"type":"disabled"}}'
        $sw = [Diagnostics.Stopwatch]::StartNew()
        try {
            $resp = Invoke-WebRequest -Uri 'https://api.deepseek.com/chat/completions' -Method Post -Headers @{ Authorization = "Bearer $key"; 'Content-Type' = 'application/json' } -Body $body -UseBasicParsing -TimeoutSec 25
            Say ("api chat -> HTTP " + $resp.StatusCode + " (" + $sw.ElapsedMilliseconds + " ms)")
        } catch {
            Say ("api chat -> FAILED: " + $_.Exception.Message + " (" + $sw.ElapsedMilliseconds + " ms)")
        }
    } else {
        Say "api chat -> skipped (no key)"
    }
} else {
    Say "api chat -> skipped (no .env)"
}

Say "`n== done =="
Say ("report: " + $out)
