param(
    [ValidateSet("start", "stop", "status", "rebuild")]
    [string]$Action = "status",
    [switch]$WithFrp,
    [switch]$NoFrp,
    [switch]$NoOpenBrowser
)

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$AppDir = $PSScriptRoot
$RootDir = Split-Path -Parent $AppDir
$ServerJs = Join-Path $AppDir "server.mjs"
$ConfigPath = Join-Path $AppDir "server_config.json"
$DistIndex = Join-Path $AppDir "dist\index.html"
$LogDir = Join-Path $AppDir "logs"
$ServerLog = Join-Path $LogDir "server.log"
$ServerErrLog = Join-Path $LogDir "server.err.log"
$FrpDir = Join-Path $RootDir "frp_client"
$FrpcExe = Join-Path $FrpDir "frpc.exe"
$FrpcToml = Join-Path $FrpDir "frpc.toml"
$FrpcLog = Join-Path $LogDir "frpc.log"
$FrpcErrLog = Join-Path $LogDir "frpc.err.log"

$NodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $NodeCmd) {
    Write-Error "未找到 node.exe，请先安装 Node.js (v18+)。"
    exit 1
}
$NodeExe = $NodeCmd.Source

function Get-ManagedProcesses {
    $all = Get-CimInstance Win32_Process -ErrorAction SilentlyContinue
    $web = @()
    $frp = @()
    foreach ($p in $all) {
        $cmd = [string]$p.CommandLine
        if ($p.Name -like "node*" -and $cmd -match "health_diet_app[\\/]server\.mjs") {
            $web += $p
        } elseif ($p.Name -ieq "frpc.exe" -and $cmd -match "frpc\.toml") {
            $frp += $p
        }
    }
    return [PSCustomObject]@{
        Web = $web
        Frp = $frp
    }
}

function Stop-ManagedProcesses {
    $procs = Get-ManagedProcesses
    $killedWeb = @()
    $killedFrp = @()
    foreach ($p in $procs.Frp) {
        Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue
        $killedFrp += $p.ProcessId
    }
    foreach ($p in $procs.Web) {
        Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue
        $killedWeb += $p.ProcessId
    }
    if ($killedWeb.Count -gt 0 -or $killedFrp.Count -gt 0) {
        for ($i = 0; $i -lt 25; $i++) {
            $rem = Get-ManagedProcesses
            if ($rem.Web.Count -eq 0 -and $rem.Frp.Count -eq 0) { break }
            Start-Sleep -Milliseconds 150
        }
    }
    return [PSCustomObject]@{
        WebPids = $killedWeb
        FrpPids = $killedFrp
    }
}

function Get-LanIps {
    $ips = @()
    try {
        $addrs = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object {
            $_.IPAddress -notlike "127.*" -and
            $_.IPAddress -notlike "169.254.*" -and
            $_.AddressState -eq "Preferred"
        }
        foreach ($a in $addrs) {
            if ($ips -notcontains $a.IPAddress) { $ips += $a.IPAddress }
        }
    } catch {}
    return $ips
}

function Get-ConfigSummary {
    $port = 5180
    $externalPort = 5181
    $password = "(首次启动后自动生成)"
    $localBypass = $true
    $lanBypass = $false

    if (Test-Path $ConfigPath) {
        try {
            $cfg = Get-Content $ConfigPath -Raw -Encoding UTF8 | ConvertFrom-Json
            if ($cfg.port) { $port = [int]$cfg.port }
            if ($null -ne $cfg.externalPort) { $externalPort = [int]$cfg.externalPort }
            if ($cfg.accessPassword) { $password = [string]$cfg.accessPassword }
            if ($null -ne $cfg.localBypass) { $localBypass = [bool]$cfg.localBypass }
            if ($null -ne $cfg.lanBypass) { $lanBypass = [bool]$cfg.lanBypass }
        } catch {}
    }

    $serverAddr = ""
    $remotePort = ""
    $localFrpPort = ""
    $frpConfigured = $false
    if (Test-Path $FrpcToml) {
        $toml = Get-Content $FrpcToml -Raw -Encoding UTF8
        if ($toml -match '(?m)^\s*serverAddr\s*=\s*"([^"]+)"') { $serverAddr = $matches[1] }
        if ($toml -match '(?m)^\s*remotePort\s*=\s*(\d+)') { $remotePort = $matches[1] }
        if ($toml -match '(?m)^\s*localPort\s*=\s*(\d+)') { $localFrpPort = $matches[1] }
        if ($serverAddr -and $serverAddr -ne "XXX.XXX.XXX.XXX" -and $remotePort) {
            $frpConfigured = $true
        }
    }

    return [PSCustomObject]@{
        Port          = $port
        ExternalPort  = $externalPort
        Password      = $password
        LocalBypass   = $localBypass
        LanBypass     = $lanBypass
        ServerAddr    = $serverAddr
        RemotePort    = $remotePort
        LocalFrpPort  = $localFrpPort
        FrpConfigured = $frpConfigured
    }
}

function Wait-HttpReady {
    param([string]$Url, [int]$TimeoutMs = 10000)
    $sw = [System.Diagnostics.Stopwatch]::StartNew()
    while ($sw.ElapsedMilliseconds -lt $TimeoutMs) {
        try {
            $resp = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 2
            if ($resp.StatusCode -eq 200) { return $true }
        } catch {}
        Start-Sleep -Milliseconds 250
    }
    return $false
}

function Ensure-Build {
    param([switch]$ForceBuild)
    Push-Location $AppDir
    try {
        if (-not (Test-Path (Join-Path $AppDir "node_modules"))) {
            Write-Host "[衡膳健康饮食系统] 正在安装依赖..."
            & npm install
            if ($LASTEXITCODE -ne 0) { throw "npm install 失败" }
        }
        if ($ForceBuild -or -not (Test-Path $DistIndex)) {
            Write-Host "[衡膳健康饮食系统] 正在构建前端资源..."
            & npm run build
            if ($LASTEXITCODE -ne 0) { throw "npm run build 失败" }
        }
    } finally {
        Pop-Location
    }
}

function Show-Status {
    $procs = Get-ManagedProcesses
    $cfg = Get-ConfigSummary
    $lanIps = Get-LanIps

    Write-Host "============================================================================"
    Write-Host "  衡膳 · 家庭健康饮食系统 — 运行状态总览"
    Write-Host "============================================================================"

    if ($procs.Web.Count -gt 0) {
        $wpids = ($procs.Web | ForEach-Object { $_.ProcessId }) -join ", "
        Write-Host "[Web 服务]  运行中 (PID: $wpids)" -ForegroundColor Green
    } else {
        Write-Host "[Web 服务]  未运行" -ForegroundColor Red
    }

    if ($procs.Frp.Count -gt 0) {
        $fpids = ($procs.Frp | ForEach-Object { $_.ProcessId }) -join ", "
        Write-Host "[FRP 穿透]  运行中 (PID: $fpids)" -ForegroundColor Green
    } else {
        Write-Host "[FRP 穿透]  未运行" -ForegroundColor Yellow
    }

    Write-Host ""
    Write-Host "  本机访问:     http://localhost:$($cfg.Port)"
    foreach ($ip in $lanIps) {
        Write-Host "  局域网手机:   http://${ip}:$($cfg.Port)"
    }
    if ($cfg.ExternalPort -gt 0) {
        Write-Host "  FRP隔离端口:  http://127.0.0.1:$($cfg.ExternalPort) (强制口令校验)"
    }
    if ($cfg.FrpConfigured) {
        Write-Host "  外网 FRP 访问: http://$($cfg.ServerAddr):$($cfg.RemotePort) (映射到本机 :$($cfg.LocalFrpPort))"
    }
    Write-Host "  访问密码:     $($cfg.Password)"
    Write-Host "  免密策略:     本机免密=$($cfg.LocalBypass) | 局域网免密=$($cfg.LanBypass)"
    Write-Host ""

    $listeners = netstat -ano | Select-String ":($($cfg.Port)|$($cfg.ExternalPort))\s+" | Where-Object { $_ -match "LISTENING" }
    if ($listeners) {
        Write-Host "[端口监听详情]"
        foreach ($l in $listeners) {
            Write-Host ("  " + $l.ToString().Trim())
        }
    }
    if (Test-Path $FrpcLog) {
        Write-Host ""
        Write-Host "[frpc 最近日志]"
        Get-Content $FrpcLog -Tail 6 -Encoding UTF8 -ErrorAction SilentlyContinue | ForEach-Object { Write-Host "  $_" }
    }
    Write-Host "============================================================================"
}

if ($Action -eq "stop") {
    $stopped = Stop-ManagedProcesses
    if ($stopped.WebPids.Count -eq 0 -and $stopped.FrpPids.Count -eq 0) {
        Write-Host "[提示] 当前没有正在运行的健康饮食系统或 frpc 客户端。"
    } else {
        if ($stopped.WebPids.Count -gt 0) {
            Write-Host "[已停止] 健康饮食 Web 服务 (PID: $($stopped.WebPids -join ', '))"
        }
        if ($stopped.FrpPids.Count -gt 0) {
            Write-Host "[已停止] frpc 外网穿透客户端 (PID: $($stopped.FrpPids -join ', '))"
        }
    }
    exit 0
}

if ($Action -eq "status") {
    Show-Status
    exit 0
}

if ($Action -eq "rebuild") {
    $null = Stop-ManagedProcesses
    Ensure-Build -ForceBuild
}

if ($Action -eq "start" -or $Action -eq "rebuild") {
    Ensure-Build
    $null = Stop-ManagedProcesses
    if (-not (Test-Path $LogDir)) {
        New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
    }

    Start-Process -FilePath $NodeExe `
        -ArgumentList "`"$ServerJs`"" `
        -WorkingDirectory $AppDir `
        -WindowStyle Hidden `
        -RedirectStandardOutput $ServerLog `
        -RedirectStandardError $ServerErrLog | Out-Null

    $cfgCheck = Get-ConfigSummary
    if (-not (Wait-HttpReady -Url "http://127.0.0.1:$($cfgCheck.Port)/health" -TimeoutMs 10000)) {
        Write-Host "[错误] Web 服务端口 $($cfgCheck.Port) 启动失败，请查看日志: $ServerErrLog" -ForegroundColor Red
        if (Test-Path $ServerErrLog) { Get-Content $ServerErrLog -Tail 12 -Encoding UTF8 }
        exit 1
    }
    if ($cfgCheck.ExternalPort -gt 0) {
        if (-not (Wait-HttpReady -Url "http://127.0.0.1:$($cfgCheck.ExternalPort)/health" -TimeoutMs 5000)) {
            Write-Host "[错误] 外网隔离端口 $($cfgCheck.ExternalPort) 未能就绪，请检查 $ServerErrLog" -ForegroundColor Red
            exit 1
        }
    }

    $shouldStartFrp = ($WithFrp -or ($cfgCheck.FrpConfigured -and $cfgCheck.LocalFrpPort -eq [string]$cfgCheck.ExternalPort)) -and (-not $NoFrp)
    if ($shouldStartFrp) {
        if (-not (Test-Path $FrpcExe)) {
            Write-Host "[提示] 未检测到 $FrpcExe，本次仅启动本机与局域网服务。" -ForegroundColor Yellow
        } elseif (-not $cfgCheck.FrpConfigured) {
            Write-Host "[提示] frpc.toml 尚未填写公网 serverAddr/remotePort，本次暂不启动 frpc。" -ForegroundColor Yellow
        } else {
            if (Test-Path $FrpcLog) { Remove-Item $FrpcLog -Force -ErrorAction SilentlyContinue }
            $frpProc = Start-Process -FilePath $FrpcExe `
                -ArgumentList @("-c", "frpc.toml") `
                -WorkingDirectory $FrpDir `
                -WindowStyle Hidden `
                -RedirectStandardOutput $FrpcLog `
                -RedirectStandardError $FrpcErrLog `
                -PassThru

            $frpReady = $false
            for ($i = 0; $i -lt 24; $i++) {
                if (Test-Path $FrpcLog) {
                    $content = Get-Content $FrpcLog -Raw -Encoding UTF8 -ErrorAction SilentlyContinue
                    if ($content -match "start proxy success") {
                        $frpReady = $true
                        break
                    }
                }
                Start-Sleep -Milliseconds 250
            }
            if (-not $frpReady) {
                Write-Host "[提示] frpc 已启动 (PID: $($frpProc.Id))，暂未检测到隧道连接成功（可能是服务器端口或代理干扰），请查看下方日志。" -ForegroundColor Yellow
            }
        }
    }

    Show-Status
    if (-not $NoOpenBrowser) {
        Start-Process "http://localhost:$($cfgCheck.Port)" | Out-Null
    }
}
