[CmdletBinding()]
param(
    [switch]$Install,
    [switch]$ExternalServices
)

$ErrorActionPreference = 'Stop'

if ($env:OS -ne 'Windows_NT') {
    throw 'Este script es para Windows nativo. En GNU/Linux y WSL, segui el arranque del README.'
}

$packages = @()
if (-not (Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue)) {
    $packages += 'OpenJS.NodeJS.22'
}
if (-not $ExternalServices -and -not (Get-Command docker.exe -CommandType Application -ErrorAction SilentlyContinue)) {
    $packages += 'Docker.DockerDesktop'
}

if ($packages.Count -gt 0) {
    if (-not $Install) {
        throw "Faltan requisitos en PATH: $($packages -join ', '). Reabri PowerShell si ya los instalaste o ejecuta el script con -Install."
    }
    if (-not (Get-Command winget.exe -CommandType Application -ErrorAction SilentlyContinue)) {
        throw 'WinGet no esta disponible. Consulta los instaladores oficiales enlazados en el README.'
    }
    foreach ($package in $packages) {
        & winget.exe install --id $package --exact --source winget
        if ($LASTEXITCODE -ne 0) {
            throw "WinGet no pudo instalar $package (codigo $LASTEXITCODE)."
        }
    }
    Write-Host 'Instalacion terminada. Abri otra terminal y ejecuta el script sin -Install para validar el entorno.'
    return
}

$nodeVersionText = & node.exe -p 'process.versions.node'
$nodeVersion = $null
if ($LASTEXITCODE -ne 0 -or -not [version]::TryParse($nodeVersionText, [ref]$nodeVersion)) {
    throw 'No se pudo consultar la version de Node.js.'
}
if (-not (($nodeVersion.Major -eq 22 -and $nodeVersion.Minor -ge 12) -or $nodeVersion.Major -eq 24 -or $nodeVersion.Major -ge 26)) {
    throw "Node.js $nodeVersion no es compatible con las dependencias del proyecto. Usa Node.js 22 LTS desde 22.12 y volve a validar."
}
if (-not (Get-Command npm.cmd -CommandType Application -ErrorAction SilentlyContinue)) {
    throw 'No se encontro npm.cmd. Repara la instalacion de Node.js con npm y abri otra terminal.'
}
$npmVersion = & npm.cmd --version
if ($LASTEXITCODE -ne 0) {
    throw 'npm.cmd --version fallo. Revisa la instalacion de npm.'
}

if (-not $ExternalServices) {
    & docker.exe compose version | Out-Null
    if ($LASTEXITCODE -ne 0) {
        throw 'Docker Compose no esta disponible. Revisa la instalacion de Docker Desktop.'
    }
    $containerOS = & docker.exe info --format '{{.OSType}}'
    if ($LASTEXITCODE -ne 0) {
        throw 'No se pudo conectar a Docker. Abri Docker Desktop y espera a que arranque.'
    }
    if ($containerOS -ne 'linux') {
        throw 'Este proyecto usa imagenes de contenedores Linux. Cambia Docker Desktop al modo Linux y volve a validar.'
    }
}

Write-Host "Entorno validado. Node.js $nodeVersion, npm $npmVersion."
