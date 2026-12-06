param([switch]$OpenBrowser)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$appUrl = 'http://127.0.0.1:3000'
$modulesUrl = "$appUrl/modules"
$studioUrl = 'http://127.0.0.1:8765'
$studioRoot = Join-Path $projectRoot 'tools\vico-studio'
$studioProcess = $null
$browserJob = $null

if ($OpenBrowser) {
    try { $runningApp = Invoke-WebRequest -Uri $modulesUrl -UseBasicParsing -TimeoutSec 2 } catch { $runningApp = $null }
    if ($runningApp -and $runningApp.Content -match '<title>DistroNow Marketing OS</title>') {
        Start-Process $modulesUrl
        return
    }
}

Push-Location $projectRoot
try {
    $userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
    if ($userPath) { $env:Path = "$env:Path;$userPath" }
    $npm = Get-Command npm.cmd -ErrorAction SilentlyContinue
    $supabase = Get-Command supabase -ErrorAction SilentlyContinue
    $docker = Get-Command docker -ErrorAction SilentlyContinue
    if (-not $npm -or -not $supabase -or -not $docker) {
        throw 'Install Node.js with npm, the Supabase CLI, and a Docker-compatible runtime before starting DistroNow Local. See docs/local-workspace.md.'
    }

    & $docker.Source info --format '{{.ServerVersion}}' | Out-Null
    if ($LASTEXITCODE) {
        & $docker.Source desktop start --timeout 60
        if ($LASTEXITCODE) { throw 'Start your Docker runtime, then retry.' }
        & $docker.Source info --format '{{.ServerVersion}}' | Out-Null
        if ($LASTEXITCODE) { throw 'Docker is not ready yet. Open Docker Desktop and retry.' }
    }
    if (-not $env:DOCKER_HOST) {
        $dockerEndpoint = & $docker.Source context inspect --format '{{.Endpoints.docker.Host}}'
        if ($LASTEXITCODE -eq 0 -and $dockerEndpoint -match '^npipe:') { $env:DOCKER_HOST = $dockerEndpoint.Trim() }
    }
    if (-not (Test-Path 'supabase/config.toml') -and -not (Test-Path 'supabase/config.jsonc')) {
        & $supabase.Source init
        if ($LASTEXITCODE) { throw 'Could not initialize local Supabase.' }
    }
    & $supabase.Source start | Out-Null
    if ($LASTEXITCODE) { throw 'Could not start local Supabase.' }

    $config = @{}
    $configLines = & $supabase.Source status -o env
    if ($LASTEXITCODE) { throw 'Could not read local Supabase configuration.' }
    foreach ($line in $configLines) {
        if ($line -match '^([A-Z0-9_]+)=(.*)$') { $config[$Matches[1]] = $Matches[2].Trim('"') }
    }
    $publishable = if ($config.PUBLISHABLE_KEY) { $config.PUBLISHABLE_KEY } else { $config.ANON_KEY }
    $serviceRole = if ($config.SECRET_KEY) { $config.SECRET_KEY } else { $config.SERVICE_ROLE_KEY }
    if ($config.API_URL -notmatch '^http://(127\.0\.0\.1|localhost):[1-9][0-9]{0,4}/?$' -or -not $publishable -or -not $serviceRole) {
        throw 'Local Supabase did not report a loopback API and both application keys.'
    }
    $env:NEXT_PUBLIC_SUPABASE_URL = $config.API_URL
    $env:NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = $publishable
    $env:SUPABASE_SERVICE_ROLE_KEY = $serviceRole
    $env:DISTRONOW_LOCAL_MODE = '1'
    $env:DISTRONOW_LOCAL_STUDIO_URL = $studioUrl
    $env:VICO_PARENT_ORIGIN = $appUrl

    if (-not (Test-Path 'node_modules\next\package.json')) {
        & $npm.Source ci
        if ($LASTEXITCODE) { throw 'Could not install the locked DistroNow dependencies.' }
    }

    if (-not $env:VICO_DATA_DIR) {
        $existingData = Join-Path (Split-Path -Parent $projectRoot) 'studio\data'
        $env:VICO_DATA_DIR = if (Test-Path -LiteralPath $existingData -PathType Container) { $existingData } else { Join-Path $env:LOCALAPPDATA 'DistroNow\VicoStudio' }
    }

    try { $studioResponse = Invoke-WebRequest -Uri $studioUrl -UseBasicParsing -TimeoutSec 2 } catch { $studioResponse = $null }
    if (-not $studioResponse) {
        $python = (Get-Command python -ErrorAction SilentlyContinue).Source
        if (-not $python -or $python -like '*\WindowsApps\python.exe') {
            $uvRoot = Join-Path $env:APPDATA 'uv\python'
            $uvPython = Get-ChildItem -LiteralPath $uvRoot -ErrorAction SilentlyContinue -Directory |
                Where-Object { $_.Name -match '^cpython-3\.(1[1-9]|[2-9][0-9])\.' -and (Test-Path -LiteralPath (Join-Path $_.FullName 'python.exe')) } |
                Sort-Object LastWriteTime -Descending |
                Select-Object -First 1
            if ($uvPython) { $python = Join-Path $uvPython.FullName 'python.exe' }
        }
        if (-not $python) { throw 'Install Python 3.11 or newer to start Vico Studio Generation.' }
        $studioProcess = Start-Process -FilePath $python -ArgumentList 'server.py' -WorkingDirectory $studioRoot -WindowStyle Hidden -PassThru
        for ($attempt = 0; $attempt -lt 20; $attempt++) {
            if ($studioProcess.HasExited) { break }
            try { $studioResponse = Invoke-WebRequest -Uri $studioUrl -UseBasicParsing -TimeoutSec 1; break } catch { Start-Sleep -Milliseconds 250 }
        }
    }
    if (-not $studioResponse -or $studioResponse.Content -notmatch '<title>Vico Studio') { throw 'Vico Studio Generation could not start on port 8765.' }
    $env:DISTRONOW_LOCAL_STUDIO_EMBED = if ($studioResponse.Headers['Content-Security-Policy'] -like "*frame-ancestors $appUrl;*") { '1' } else { '0' }

    if ($OpenBrowser) {
        $browserJob = Start-Job -ArgumentList $modulesUrl -ScriptBlock {
            param($url)
            $deadline = [datetime]::UtcNow.AddMinutes(2)
            while ([datetime]::UtcNow -lt $deadline) {
                try {
                    $response = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 2
                    if ($response.Content -match '<title>DistroNow Marketing OS</title>') {
                        Start-Process $url
                        return
                    }
                } catch { }
                Start-Sleep -Milliseconds 500
            }
        }
    }
    Write-Host "Open DistroNow Local at $modulesUrl once Next.js is ready."
    & $npm.Source run dev -- --hostname 127.0.0.1 --port 3000
    if ($LASTEXITCODE) { throw 'DistroNow did not start.' }
} finally {
    if ($browserJob) { Remove-Job -Job $browserJob -Force }
    if ($studioProcess -and -not $studioProcess.HasExited) { Stop-Process -Id $studioProcess.Id }
    Pop-Location
}
