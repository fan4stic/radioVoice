$ErrorActionPreference = "Continue"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $root

# Load optional .env values
$port = 8000
$inviteCode = "friends2026"
$envFile = Join-Path $root ".env"
if (Test-Path $envFile) {
    foreach ($line in Get-Content $envFile -Encoding UTF8) {
        if ($line -match '^\s*PORT\s*=\s*(\d+)') { $port = [int]$Matches[1] }
        if ($line -match '^\s*INVITE_CODE\s*=\s*(.+?)\s*$') { $inviteCode = $Matches[1].Trim('"', "'") }
    }
}

# Locate cloudflared
$cfExe = $null
$cmd = Get-Command cloudflared -ErrorAction SilentlyContinue
if ($cmd) {
    $cfExe = $cmd.Source
} else {
    foreach ($candidate in @(
        "C:\Program Files (x86)\cloudflared\cloudflared.exe",
        "C:\Program Files\cloudflared\cloudflared.exe",
        "$env:LOCALAPPDATA\Microsoft\WinGet\Links\cloudflared.exe"
    )) {
        if (Test-Path $candidate) { $cfExe = $candidate; break }
    }
}

if (-not $cfExe) {
    Write-Host "cloudflared не найден. Установите его командой:" -ForegroundColor Red
    Write-Host "  winget install --id Cloudflare.cloudflared" -ForegroundColor Yellow
    exit 1
}

$pythonExe = Join-Path $root ".venv\Scripts\python.exe"
if (-not (Test-Path $pythonExe)) {
    Write-Host "Не найдено виртуальное окружение .venv." -ForegroundColor Red
    exit 1
}

function Test-LocalHealth([int]$p) {
    try {
        $r = Invoke-WebRequest -Uri "http://127.0.0.1:$p/health" -UseBasicParsing -TimeoutSec 2 -ErrorAction Stop
        return ($r.StatusCode -eq 200)
    } catch {
        return $false
    }
}

$serverProc = $null
$cfProc = $null
$cfLog = Join-Path $env:TEMP ("voicehub_cf_" + $PID + ".log")
$alreadyRunning = Test-LocalHealth $port

try {
    if (-not $alreadyRunning) {
        Write-Host "Запуск сервера VoiceHub на порту $port..." -ForegroundColor Cyan
        $serverProc = Start-Process -FilePath $pythonExe -ArgumentList "-m", "server.main" -WorkingDirectory $root -NoNewWindow -PassThru
        $ready = $false
        for ($i = 0; $i -lt 20; $i++) {
            Start-Sleep -Milliseconds 500
            if (Test-LocalHealth $port) { $ready = $true; break }
        }
        if (-not $ready) {
            Write-Host "Не удалось дождаться запуска сервера на порту $port." -ForegroundColor Red
            exit 1
        }
        Write-Host "Сервер VoiceHub запущен." -ForegroundColor Green
    } else {
        Write-Host "Сервер VoiceHub уже запущен на порту $port." -ForegroundColor Green
    }

    $publicUrl = $null
    $live = $false

    for ($tunnelTry = 1; $tunnelTry -le 3; $tunnelTry++) {
        if ($cfProc -and -not $cfProc.HasExited) {
            Stop-Process -Id $cfProc.Id -Force -ErrorAction SilentlyContinue
        }
        if (Test-Path $cfLog) { Remove-Item $cfLog -Force -ErrorAction SilentlyContinue }

        Write-Host "Открытие HTTPS-туннеля Cloudflare (попытка $tunnelTry из 3)..." -ForegroundColor Cyan
        $cfProc = Start-Process -FilePath $cfExe `
            -ArgumentList "tunnel", "--url", "http://127.0.0.1:$port", "--protocol", "http2", "--no-autoupdate" `
            -RedirectStandardError $cfLog `
            -NoNewWindow -PassThru

        $publicUrl = $null
        for ($wait = 0; $wait -lt 36; $wait++) {
            if ($cfProc.HasExited) { break }
            if (Test-Path $cfLog) {
                $logText = Get-Content $cfLog -Raw -ErrorAction SilentlyContinue
                if (-not $publicUrl -and $logText -match 'https://[a-z0-9.-]+\.trycloudflare\.com') {
                    $publicUrl = $Matches[0]
                }
                if ($publicUrl -and $logText -match 'Registered tunnel connection') {
                    break
                }
            }
            Start-Sleep -Milliseconds 500
        }

        if (-not $publicUrl) {
            Write-Host "Не получили адрес от Cloudflare, пробуем ещё раз..." -ForegroundColor Yellow
            continue
        }

        Write-Host "Проверяем доступность $publicUrl ..." -ForegroundColor DarkGray
        $hostName = ([System.Uri]$publicUrl).Host
        for ($dnsTry = 0; $dnsTry -lt 8; $dnsTry++) {
            $dnsOk = Resolve-DnsName $hostName -Server 1.1.1.1 -DnsOnly -ErrorAction SilentlyContinue
            if ($dnsOk) { break }
            Start-Sleep -Seconds 1
        }

        $live = $false
        for ($attempt = 0; $attempt -lt 6; $attempt++) {
            try {
                $resp = Invoke-WebRequest -Uri "$publicUrl/health" -UseBasicParsing -TimeoutSec 4 -ErrorAction Stop
                if ($resp.StatusCode -eq 200) { $live = $true; break }
            } catch {
                Start-Sleep -Seconds 1
            }
        }

        if ($live) { break }
        Write-Host "Узел Cloudflare не ответил 200 OK, переподключаемся..." -ForegroundColor Yellow
    }

    if (-not $publicUrl -or -not $live) {
        Write-Host "Не удалось открыть рабочий туннель Cloudflare. Попробуйте запустить скрипт ещё раз." -ForegroundColor Red
        exit 1
    }

    $inviteUrl = if ($inviteCode) { "$publicUrl/?code=$inviteCode" } else { $publicUrl }
    try { Set-Clipboard -Value $inviteUrl } catch {}

    Write-Host ""
    Write-Host "============================================================" -ForegroundColor Green
    Write-Host "  VoiceHub готов и проверен! Отправьте эту ссылку друзьям:" -ForegroundColor Green
    Write-Host "  $inviteUrl" -ForegroundColor White
    Write-Host ""
    Write-Host "  (Ссылка уже скопирована в буфер обмена)" -ForegroundColor DarkGray
    Write-Host "  Код приглашения: $inviteCode" -ForegroundColor Yellow
    Write-Host "  НЕ закрывайте это окно (просто сверните). Ctrl+C - выход." -ForegroundColor DarkGray
    Write-Host "============================================================" -ForegroundColor Green
    Write-Host ""

    Wait-Process -Id $cfProc.Id
} finally {
    if ($cfProc -and -not $cfProc.HasExited) {
        Stop-Process -Id $cfProc.Id -Force -ErrorAction SilentlyContinue
    }
    if (Test-Path $cfLog) {
        Remove-Item $cfLog -Force -ErrorAction SilentlyContinue
    }
    if ($serverProc -and -not $serverProc.HasExited) {
        Write-Host ""
        Write-Host "Остановка сервера VoiceHub..." -ForegroundColor Yellow
        Stop-Process -Id $serverProc.Id -Force -ErrorAction SilentlyContinue
    }
}
