@echo off
setlocal DisableDelayedExpansion
set "MML_LAUNCHER=%~f0"
pushd "%~dp0" || (
    echo Fehler: Der Projektordner konnte nicht geoeffnet werden.
    pause
    exit /b 1
)
if not exist "%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" (
    echo Fehler: Windows PowerShell fehlt.
    popd
    pause
    exit /b 1
)
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -Command "$source = Get-Content -Raw -Encoding UTF8 -LiteralPath $env:MML_LAUNCHER; & ([scriptblock]::Create(($source -split '(?m)^# PowerShell\r?$', 2)[1]))"
set "MML_EXIT=%ERRORLEVEL%"
popd
echo(
pause
exit /b %MML_EXIT%
# PowerShell
$ErrorActionPreference = 'Stop'
$port = 3000
$url = "http://localhost:$port"
$server = $null

function Assert-PortFree {
    $listeners = [Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners()
    if ($listeners.Port -contains $port) {
        throw "Port $port ist bereits belegt. Beende die andere Anwendung und starte diese Datei erneut."
    }
}

try {
    Assert-PortFree
    $node = Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue
    $npm = Get-Command npm.cmd -CommandType Application -ErrorAction SilentlyContinue
    if (!$node -or !$npm -or [int](& $node.Source -p "process.versions.node.split('.')[0]") -lt 22) {
        throw 'Node.js 22 oder neuer mit npm wird benötigt. Installiere Node.js und prüfe den PATH.'
    }

    $jdkPaths = @(
        if ($env:JAVA_HOME) { Join-Path $env:JAVA_HOME bin }
        Get-Command javac.exe -All -CommandType Application -ErrorAction SilentlyContinue |
            ForEach-Object { Split-Path -Parent $_.Source }
        Get-ChildItem -LiteralPath (Join-Path $env:USERPROFILE '.jdks') -Directory -ErrorAction SilentlyContinue |
            Sort-Object LastWriteTime -Descending | ForEach-Object { Join-Path $_.FullName bin }
    )
    $java = $null
    foreach ($jdkPath in $jdkPaths) {
        $compiler = Join-Path $jdkPath javac.exe
        $runtime = Join-Path $jdkPath java.exe
        if ((Test-Path -LiteralPath $compiler -PathType Leaf) -and (Test-Path -LiteralPath $runtime -PathType Leaf) -and
            ((& $compiler -version 2>$null) -match '^javac (\d+)') -and [int]$Matches[1] -ge 21) {
            $java = $runtime
            $env:Path = "$jdkPath;$env:Path"
            break
        }
    }
    if (!$java) { throw 'Ein Java-JDK ab Version 21 wird benötigt. Installiere es und setze JAVA_HOME oder den PATH.' }

    $git = Get-Command git.exe -CommandType Application -ErrorAction SilentlyContinue
    $bashPaths = @(
        if ($git) { Join-Path (& $git.Source --exec-path) '..\..\..\bin\bash.exe' }
        Join-Path $env:ProgramFiles 'Git\bin\bash.exe'
        Join-Path $env:LOCALAPPDATA 'Programs\Git\bin\bash.exe'
    )
    $bash = $bashPaths | Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
    if (!$bash) { throw 'Git Bash fehlt. Installiere Git für Windows und prüfe den PATH.' }

    Remove-Item Env:APCA_API_KEY_ID, Env:APCA_API_SECRET_KEY -ErrorAction SilentlyContinue
    $installedLock = Get-Item -LiteralPath 'web\node_modules\.package-lock.json' -Force -ErrorAction SilentlyContinue
    $manifests = Get-Item -LiteralPath 'web\package.json', 'web\package-lock.json'
    if (!$installedLock -or ($manifests.LastWriteTimeUtc | Where-Object { $_ -gt $installedLock.LastWriteTimeUtc }) -or
        !(Test-Path -LiteralPath 'web\node_modules\.bin\vite.cmd') -or !(Test-Path -LiteralPath 'web\node_modules\.bin\tsc.cmd')) {
        Write-Host 'Installiere Frontend-Abhängigkeiten ...'
        & $npm.Source --prefix web ci
        if ($LASTEXITCODE -ne 0) { throw 'npm ci ist fehlgeschlagen. Prüfe die npm-Ausgabe und die Internetverbindung.' }
    }

    Write-Host 'Baue das Frontend ...'
    & $npm.Source --prefix web run build
    if ($LASTEXITCODE -ne 0) { throw 'Der Frontend-Build ist fehlgeschlagen. Details stehen in der Build-Ausgabe.' }

    Write-Host 'Baue die Java-Engine ...'
    $env:JAVAC = 'javac'
    # Git for Windows can check out shell scripts with CRLF line endings.
    & $bash --noprofile --norc -c "set -o pipefail; tr -d '\r' < scripts/build-engine | bash --noprofile --norc -c 'source /dev/stdin' ./scripts/build-engine"
    if ($LASTEXITCODE -ne 0) { throw 'Der Java-Build ist fehlgeschlagen. Details stehen in der Build-Ausgabe.' }

    Assert-PortFree
    Write-Host 'Starte Market Making Lab im Offline-Modus. Zum Stoppen Strg+C drücken.'
    Write-Host 'Bei der Windows-Rückfrage N wählen, damit das Fenster offen bleibt.'
    $server = Start-Process -FilePath $java -ArgumentList '-cp', 'build/engine', 'lab.Server' -NoNewWindow -PassThru
    $null = $server.Handle
    $deadline = [Diagnostics.Stopwatch]::StartNew()
    $ready = $false
    while (!$server.HasExited -and $deadline.Elapsed.TotalSeconds -lt 30) {
        if (Get-NetTCPConnection -State Listen -LocalPort $port -OwningProcess $server.Id -ErrorAction SilentlyContinue) {
            try {
                $page = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 2
                if ($page.StatusCode -eq 200 -and $page.Content -match '<title>Market Making Lab</title>') {
                    $ready = $true
                    break
                }
            } catch [System.Net.WebException] {
                # Retry while the server is starting.
            }
        }
        Start-Sleep -Milliseconds 300
    }
    if ($server.HasExited) {
        Assert-PortFree
        throw "Der Java-Server wurde beim Start mit Code $($server.ExitCode) beendet. Prüfe die Java-Ausgabe."
    }
    if (!$ready) { throw "Die App hat unter $url nicht rechtzeitig geantwortet. Prüfe die Java-Ausgabe." }

    Write-Host "Die App ist erreichbar. Öffne $url ..."
    try { Start-Process $url } catch { Write-Warning "Öffne $url im Browser." }
    $server.WaitForExit()
    if ($server.ExitCode -notin 0, 130, -1073741510) {
        throw "Der Java-Server wurde mit Fehlercode $($server.ExitCode) beendet."
    }
    Write-Host 'Der Server wurde gestoppt.'
} catch {
    Write-Host "Fehler: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
} finally {
    if ($server -and !$server.HasExited) { Stop-Process -InputObject $server -ErrorAction SilentlyContinue }
}
