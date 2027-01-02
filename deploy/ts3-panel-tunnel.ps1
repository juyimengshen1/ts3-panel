#Requires -Version 5.1
<#
.SYNOPSIS
    自动建立 SSH 隧道并打开 TS3 面板。

.DESCRIPTION
    TS3 面板（nginx / Express）只监听服务器的回环地址，不能从公网直接访问。
    本脚本在本地执行：
      1. 检查本地端口是否已可用（已有隧道则直接打开浏览器）；
      2. 启动 ssh -N -L <LocalPort>:127.0.0.1:<RemotePort> 建立端口转发，
         若未配置免密登录，会在当前窗口提示输入服务器密码；
      3. 隧道就绪后自动调用默认浏览器打开 http://127.0.0.1:<LocalPort>/。

    按 Ctrl+C 或关闭窗口即可断开隧道。

.PARAMETER Server
    服务器 IP 或域名，例如 your-server.example.com（也可用环境变量 TS3_PANEL_SERVER）。

.PARAMETER User
    SSH 登录用户名，例如 ubuntu（也可用环境变量 TS3_PANEL_USER）。

.PARAMETER SshPort
    SSH 端口，默认 22。

.PARAMETER LocalPort
    本地监听端口，默认 4980。

.PARAMETER RemotePort
    服务器上面板监听的回环端口，默认 4980。

.PARAMETER IdentityFile
    可选，SSH 私钥路径（等价于 ssh -i）。
    默认自动使用免密专用密钥 %LOCALAPPDATA%\TS3Panel\ssh\ts3panel_tunnel（存在时）。

.PARAMETER WaitSeconds
    等待隧道就绪的最长秒数，默认 180。

.PARAMETER NoBrowser
    只建立隧道，不自动打开浏览器。

.PARAMETER DryRun
    只打印将要执行的 ssh 命令并退出，不建立隧道（排查参数用）。

.EXAMPLE
    .\ts3-panel-tunnel.ps1 -Server your-server.example.com -User ubuntu

.EXAMPLE
    .\ts3-panel-tunnel.ps1 -Server your-server.example.com -User ubuntu -LocalPort 4981
#>
[CmdletBinding()]
param(
    [string]$Server = '',
    [string]$User = '',
    [int]$SshPort = 22,
    [int]$LocalPort = 4980,
    [int]$RemotePort = 4980,
    [string]$IdentityFile = '',
    [int]$WaitSeconds = 180,
    [switch]$NoBrowser,
    [switch]$WatchOnly,
    [switch]$DryRun
)

$ErrorActionPreference = 'Stop'

function Test-TcpPort {
    param(
        [string]$Target,
        [int]$Port,
        [int]$TimeoutMs = 600
    )
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $iar = $client.BeginConnect($Target, $Port, $null, $null)
        if (-not $iar.AsyncWaitHandle.WaitOne($TimeoutMs, $false)) { return $false }
        $client.EndConnect($iar)
        return $true
    } catch {
        return $false
    } finally {
        $client.Close()
    }
}

function Test-PanelHealth {
    param(
        [int]$Port,
        [int]$TimeoutMs = 2000
    )
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $iar = $client.BeginConnect('127.0.0.1', $Port, $null, $null)
        if (-not $iar.AsyncWaitHandle.WaitOne($TimeoutMs, $false)) { return $false }
        $client.EndConnect($iar)
        $stream = $client.GetStream()
        $stream.ReadTimeout = $TimeoutMs
        $req = [System.Text.Encoding]::ASCII.GetBytes("GET /api/health HTTP/1.0`r`nHost: 127.0.0.1`r`nConnection: close`r`n`r`n")
        $stream.Write($req, 0, $req.Length)
        $reader = New-Object System.IO.StreamReader($stream, [System.Text.Encoding]::UTF8)
        $text = $reader.ReadToEnd()
        $reader.Close()
        return ($text -match 'HTTP/\d\.\d 200' -and $text -match '"status"\s*:\s*"ok"')
    } catch {
        return $false
    } finally {
        $client.Close()
    }
}

# 后台监视进程：等待隧道端口就绪后打开浏览器
if ($WatchOnly) {
    $deadline = (Get-Date).AddSeconds($WaitSeconds)
    while ((Get-Date) -lt $deadline) {
        if (Test-PanelHealth -Port $LocalPort -TimeoutMs 800) {
            if (-not $NoBrowser) {
                Start-Process ("http://127.0.0.1:{0}/" -f $LocalPort)
            }
            exit 0
        }
        Start-Sleep -Milliseconds 500
    }
    exit 1
}

if ([string]::IsNullOrWhiteSpace($Server)) { $Server = $env:TS3_PANEL_SERVER }
if ([string]::IsNullOrWhiteSpace($User)) { $User = $env:TS3_PANEL_USER }
if ([string]::IsNullOrWhiteSpace($Server) -or [string]::IsNullOrWhiteSpace($User)) {
    Write-Host '缺少参数：请提供 -Server 和 -User（或设置环境变量 TS3_PANEL_SERVER / TS3_PANEL_USER）。' -ForegroundColor Yellow
    Write-Host '示例：.\ts3-panel-tunnel.ps1 -Server your-server.example.com -User ubuntu' -ForegroundColor Yellow
    exit 1
}

if (-not (Get-Command ssh -ErrorAction SilentlyContinue)) {
    Write-Host '找不到 ssh 命令。请先安装 Windows 的 OpenSSH 客户端：' -ForegroundColor Red
    Write-Host '  设置 → 系统 → 可选功能 → 添加可选功能 → OpenSSH 客户端' -ForegroundColor Red
    exit 1
}

$url = "http://127.0.0.1:{0}/" -f $LocalPort

if (Test-TcpPort -Target '127.0.0.1' -Port $LocalPort) {
    if (Test-PanelHealth -Port $LocalPort) {
        Write-Host "面板已在运行：$url，正在打开浏览器……" -ForegroundColor Green
        if (-not $NoBrowser) { Start-Process $url }
        exit 0
    }
    Write-Host "本地端口 $LocalPort 已被其他程序占用，请换一个本地端口，例如 -LocalPort 4981。" -ForegroundColor Red
    exit 1
}

# ---------- 组装 ssh 参数（先组装；-DryRun 只打印不执行）----------
$sshArgs = @(
    '-N',
    '-L', ("{0}:127.0.0.1:{1}" -f $LocalPort, $RemotePort),
    '-p', $SshPort,
    '-o', 'ExitOnForwardFailure=yes',
    '-o', 'ServerAliveInterval=30',
    '-o', 'ServerAliveCountMax=3',
    '-o', 'ConnectTimeout=10'
)
# 未显式指定密钥时，自动使用本机免密专用密钥（%LOCALAPPDATA% 缺失时安全跳过）
if ([string]::IsNullOrWhiteSpace($IdentityFile) -and -not [string]::IsNullOrWhiteSpace($env:LOCALAPPDATA)) {
    $defaultKey = Join-Path (Join-Path $env:LOCALAPPDATA 'TS3Panel\ssh') 'ts3panel_tunnel'
    if (Test-Path -LiteralPath $defaultKey) { $IdentityFile = $defaultKey }
}

$usingKey = $false
if (-not [string]::IsNullOrWhiteSpace($IdentityFile)) {
    if (-not (Test-Path -LiteralPath $IdentityFile)) {
        Write-Host ("指定的私钥不存在：{0}" -f $IdentityFile) -ForegroundColor Red
        exit 1
    }
    # 归一化为绝对路径，避免裸相对文件名让 Split-Path -Parent 返回空串
    $IdentityFile = (Resolve-Path -LiteralPath $IdentityFile).ProviderPath
    $usingKey = $true
    $sshArgs += @('-i', $IdentityFile, '-o', 'IdentitiesOnly=yes')
    # 同目录下若存在已固定指纹的 known_hosts，则强制校验，避免首次连接的 yes/no 询问
    $keyDir = Split-Path -Parent $IdentityFile
    if (-not [string]::IsNullOrWhiteSpace($keyDir)) {
        $knownHosts = Join-Path $keyDir 'known_hosts'
        if (Test-Path -LiteralPath $knownHosts) {
            # OpenSSH 对非 22 端口在 known_hosts 中写作 [host]:port，22 端口为裸 host
            if ($SshPort -eq 22) { $hostKey = $Server } else { $hostKey = '[' + $Server + ']:' + $SshPort }
            $hostPattern = '(?m)^' + [regex]::Escape($hostKey) + '([\s,]|$)'
            $pinned = (Get-Content -LiteralPath $knownHosts -Raw) -match $hostPattern
            if ($pinned) {
                $sshArgs += @('-o', ("UserKnownHostsFile={0}" -f $knownHosts))
                $sshArgs += @('-o', 'StrictHostKeyChecking=yes')
            }
        }
    }
}
$sshArgs += ("{0}@{1}" -f $User, $Server)

if ($usingKey) {
    Write-Host ("已找到免密密钥：{0}" -f $IdentityFile) -ForegroundColor DarkGray
} else {
    Write-Host '未找到免密密钥，本次使用密码登录（按 README 配置一次即可免密）。' -ForegroundColor DarkYellow
}

if ($DryRun) {
    $printArgs = $sshArgs | ForEach-Object { if ($_ -match '\s') { '"' + $_ + '"' } else { $_ } }
    Write-Host ('ssh ' + ($printArgs -join ' ')) -ForegroundColor Cyan
    exit 0
}

# ---------- 后台看门狗：隧道就绪后自动打开浏览器 ----------
$psExe = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
if (-not (Test-Path -LiteralPath $psExe)) { $psExe = 'powershell.exe' }
$quotedScript = '"' + $PSCommandPath + '"'
$watchArgs = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', $quotedScript, '-WatchOnly', '-LocalPort', $LocalPort, '-WaitSeconds', $WaitSeconds)
if ($NoBrowser) { $watchArgs += '-NoBrowser' }
$watcher = Start-Process -FilePath $psExe -ArgumentList $watchArgs -PassThru -WindowStyle Hidden

Write-Host ("正在建立 SSH 隧道：本地 127.0.0.1:{0}  →  {1}@{2} 的 127.0.0.1:{3}" -f $LocalPort, $User, $Server, $RemotePort) -ForegroundColor Cyan
Write-Host '如果提示输入密码，请输入服务器登录密码；连接成功后会自动打开浏览器。' -ForegroundColor DarkGray
Write-Host '按 Ctrl+C 或关闭此窗口即可断开隧道。' -ForegroundColor DarkGray

$sshExit = 0
try {
    & ssh @sshArgs
    $sshExit = $LASTEXITCODE
} finally {
    if ($watcher -and -not $watcher.HasExited) {
        Stop-Process -Id $watcher.Id -Force -ErrorAction SilentlyContinue
    }
}

if ($sshExit -ne 0) {
    Write-Host "SSH 连接失败（退出码 $sshExit），请检查服务器地址、端口与账号密码。" -ForegroundColor Red
} else {
    Write-Host 'SSH 隧道已关闭。' -ForegroundColor Yellow
}
exit $sshExit
