<#
.SYNOPSIS
    Starts Hangeul Studio as one ASP.NET Core server and opens the browser.
.DESCRIPTION
    Builds the React frontend into the API's wwwroot directory, starts the API
    in the background, waits for its health endpoint, and opens the application.
    Use -Debug to show backend output in its own console window.
    Use -SkipBuild to reuse the existing frontend and backend build output.
#>
param(
    [switch]$Debug,
    [switch]$SkipBuild,
    [int]$Port = 5161,
    [int]$HealthTimeoutSeconds = 60,
    [int]$PollIntervalSeconds = 1
)

$ErrorActionPreference = 'Stop'
$RepoRoot = $PSScriptRoot
$FrontendDir = Join-Path $RepoRoot 'frontend'
$BackendProject = Join-Path $RepoRoot 'backend\KoreanLearning.Api\KoreanLearning.Api.csproj'
$BackendDir = Split-Path -Parent $BackendProject
$AppUrl = "http://localhost:$Port"
$ComposerUrl = "$AppUrl/composer"
$HealthUrl = "$AppUrl/api/health"

function Write-Status([string]$Message) {
    Write-Host "  $Message" -ForegroundColor Cyan
}

function Write-Ok([string]$Message) {
    Write-Host "  [OK] $Message" -ForegroundColor Green
}

function Write-Failure([string]$Message) {
    Write-Host "  [FAIL] $Message" -ForegroundColor Red
}

function Assert-Command([string]$Name) {
    if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) {
        throw "Required command '$Name' was not found on PATH."
    }
}

function Stop-ExistingHangeulStudio([int]$ListenPort) {
    $connections = Get-NetTCPConnection -LocalPort $ListenPort -State Listen -ErrorAction SilentlyContinue
    if (-not $connections) {
        return
    }

    $processIds = $connections | Select-Object -ExpandProperty OwningProcess -Unique
    foreach ($processId in $processIds) {
        $processInfo = Get-CimInstance Win32_Process -Filter "ProcessId = $processId"
        $commandLine = $processInfo.CommandLine
        if ($commandLine -notlike '*KoreanLearning.Api*') {
            throw "Port $ListenPort is already used by PID $processId and does not appear to be Hangeul Studio."
        }

        Write-Status "Stopping the existing Hangeul Studio process (PID $processId)..."
        Stop-Process -Id $processId
    }

    $deadline = (Get-Date).AddSeconds(10)
    while ((Get-Date) -lt $deadline) {
        if (-not (Get-NetTCPConnection -LocalPort $ListenPort -State Listen -ErrorAction SilentlyContinue)) {
            return
        }
        Start-Sleep -Milliseconds 250
    }

    throw "Port $ListenPort did not become available after stopping the existing app."
}

function Wait-ForHealth(
    [string]$Url,
    [int]$TimeoutSeconds,
    [int]$IntervalSeconds
) {
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        try {
            $response = Invoke-RestMethod -Uri $Url -TimeoutSec 5
            if ($response.status -eq 'ok') {
                return $true
            }
        }
        catch {
            # Startup commonly refuses connections until Kestrel is listening.
        }

        Start-Sleep -Seconds $IntervalSeconds
    }

    return $false
}

Write-Host ''
Write-Host '  Hangeul Studio Launcher' -ForegroundColor White
Write-Host '  =======================' -ForegroundColor DarkGray
if ($Debug) {
    Write-Host '  [DEBUG MODE] Backend output opens in a visible console.' -ForegroundColor Magenta
}
Write-Host ''

Assert-Command 'dotnet'
Assert-Command 'npm'

if (-not $SkipBuild) {
    Write-Host '  [Build]' -ForegroundColor Yellow
    $nodeModules = Join-Path $FrontendDir 'node_modules'
    if (-not (Test-Path $nodeModules)) {
        Write-Status 'Installing frontend dependencies...'
        Push-Location $FrontendDir
        try {
            & npm ci
            if ($LASTEXITCODE -ne 0) {
                throw 'npm ci failed.'
            }
        }
        finally {
            Pop-Location
        }
        Write-Ok 'Frontend dependencies installed.'
    }

    Write-Status 'Building the frontend into the API wwwroot directory...'
    Push-Location $FrontendDir
    try {
        & npm run build
        if ($LASTEXITCODE -ne 0) {
            throw 'Frontend build failed.'
        }
    }
    finally {
        Pop-Location
    }

    Write-Status 'Building the backend...'
    & dotnet build $BackendProject --nologo
    if ($LASTEXITCODE -ne 0) {
        throw 'Backend build failed.'
    }
    Write-Ok 'Application build complete.'
}
else {
    $indexFile = Join-Path $BackendDir 'wwwroot\index.html'
    $backendAssembly = Join-Path $BackendDir 'bin\Debug\net10.0\KoreanLearning.Api.dll'
    if (-not (Test-Path $indexFile) -or -not (Test-Path $backendAssembly)) {
        throw '-SkipBuild requires existing frontend and backend build output.'
    }
    Write-Status 'Build skipped; using existing output.'
}

Write-Host ''
Write-Host '  [Server]' -ForegroundColor Yellow
Stop-ExistingHangeulStudio $Port

$LogDir = Join-Path $RepoRoot '.logs'
New-Item -ItemType Directory -Path $LogDir -Force | Out-Null
$Timestamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$BackendLog = Join-Path $LogDir "hangeul-studio-$Timestamp.log"
$BackendErrorLog = Join-Path $LogDir "hangeul-studio-$Timestamp-error.log"

Write-Status "Starting the server at $AppUrl..."
$startArguments = @{
    FilePath = 'dotnet'
    ArgumentList = @(
        'run',
        '--project', $BackendProject,
        '--no-build',
        '--no-launch-profile',
        '--',
        '--urls', $AppUrl
    )
    WorkingDirectory = $BackendDir
    PassThru = $true
}

if ($Debug) {
    $startArguments.WindowStyle = 'Normal'
}
else {
    $startArguments.WindowStyle = 'Hidden'
    $startArguments.RedirectStandardOutput = $BackendLog
    $startArguments.RedirectStandardError = $BackendErrorLog
}

$backendProcess = Start-Process @startArguments
Write-Status "Server started as PID $($backendProcess.Id); waiting for health..."

if (-not (Wait-ForHealth $HealthUrl $HealthTimeoutSeconds $PollIntervalSeconds)) {
    if (-not $backendProcess.HasExited) {
        Stop-Process -Id $backendProcess.Id
    }
    Write-Failure "Health check timed out after $HealthTimeoutSeconds seconds."
    if (-not $Debug) {
        Write-Failure "Review $BackendLog and $BackendErrorLog."
    }
    exit 1
}

Write-Ok "Hangeul Studio is healthy at $AppUrl."
$listener = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
    Select-Object -First 1
$serverProcessId = if ($listener) { $listener.OwningProcess } else { $backendProcess.Id }
Write-Status 'Opening the browser...'
Start-Process $ComposerUrl

Write-Host ''
Write-Ok 'Hangeul Studio is running.'
Write-Host "  App:    $ComposerUrl" -ForegroundColor DarkGray
Write-Host "  Health: $HealthUrl" -ForegroundColor DarkGray
Write-Host "  PID:    $serverProcessId" -ForegroundColor DarkGray
if (-not $Debug) {
    Write-Host "  Logs:   $BackendLog" -ForegroundColor DarkGray
}
Write-Host ''
