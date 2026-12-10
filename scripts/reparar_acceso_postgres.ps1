# Para cuando NO se recuerda la clave del usuario 'postgres' (PostgreSQL instalado en Windows).
# Debe ejecutarse en PowerShell COMO ADMINISTRADOR.
#
# Que hace (y deshace):
#   1. Copia de seguridad de pg_hba.conf.
#   2. Permite entrar SIN clave solo desde este mismo computador (127.0.0.1 y ::1), de forma temporal.
#   3. Opcional: le pone una clave nueva al usuario 'postgres'.
#   4. Ejecuta scripts\crear_base_local.ps1 (usuario 'zeo' y base 'zeo_dev' con la clave del .env).
#   5. SIEMPRE restaura pg_hba.conf original y reinicia PostgreSQL, aunque algo falle.
#
# Uso (PowerShell como administrador, en la carpeta zeo-plataforma):
#   powershell -ExecutionPolicy Bypass -File scripts\reparar_acceso_postgres.ps1
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")

$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
    [Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) {
    Write-Host "Este script necesita permisos de administrador." -ForegroundColor Red
    Write-Host "Cierre esta ventana, busque 'PowerShell' en Inicio, clic derecho > 'Ejecutar como administrador',"
    Write-Host "vaya a la carpeta del proyecto y vuelva a ejecutarlo."
    exit 1
}

# --- Ubicar el servicio y la carpeta de datos de PostgreSQL ---
$servicio = Get-CimInstance Win32_Service | Where-Object { $_.Name -like "postgresql*" } |
    Sort-Object Name -Descending | Select-Object -First 1
if (-not $servicio) { throw "No se encontro el servicio de PostgreSQL." }
if ($servicio.PathName -notmatch '-D\s+"([^"]+)"') { throw "No se pudo leer la carpeta de datos del servicio." }
$datos = $Matches[1]
$hba = Join-Path $datos "pg_hba.conf"
$respaldo = "$hba.respaldo-zeo"
$binPsql = Join-Path (Split-Path ($servicio.PathName -replace '^"([^"]+)".*$', '$1')) "psql.exe"
Write-Host ">> Servicio: $($servicio.Name)  |  Datos: $datos"

$original = [IO.File]::ReadAllText($hba)
Copy-Item $hba $respaldo -Force
Write-Host ">> Copia de seguridad: $respaldo"

try {
    $temporal = "# TEMPORAL (scripts\reparar_acceso_postgres.ps1) - se quita automaticamente`r`n" +
        "host    all    all    127.0.0.1/32    trust`r`n" +
        "host    all    all    ::1/128         trust`r`n" + $original
    [IO.File]::WriteAllText($hba, $temporal, (New-Object System.Text.UTF8Encoding($false)))
    Restart-Service $servicio.Name
    Start-Sleep -Seconds 3
    Write-Host ">> Acceso temporal sin clave activado (solo desde este computador)."

    $respuesta = Read-Host "Quiere ponerle una clave NUEVA al usuario 'postgres'? (s/n)"
    if ($respuesta -match '^[sS]') {
        $segura = Read-Host "Escriba la nueva clave de 'postgres' (guardela en un lugar seguro)" -AsSecureString
        $nueva = [Runtime.InteropServices.Marshal]::PtrToStringAuto(
            [Runtime.InteropServices.Marshal]::SecureStringToBSTR($segura))
        if (-not $nueva -or $nueva -match "'") { throw "Clave vacia o con comillas simples: no se cambio." }
        "ALTER ROLE postgres WITH PASSWORD '$nueva';" | & $binPsql -U postgres -h localhost -d postgres -q -w -f -
        if ($LASTEXITCODE) { throw "No se pudo cambiar la clave de 'postgres'." }
        Write-Host ">> Clave de 'postgres' cambiada." -ForegroundColor Green
    }

    & (Join-Path $PSScriptRoot "crear_base_local.ps1") -Psql $binPsql
    if ($LASTEXITCODE) { throw "crear_base_local.ps1 fallo." }
}
finally {
    Copy-Item $respaldo $hba -Force
    Restart-Service $servicio.Name
    Write-Host ">> pg_hba.conf original restaurado y PostgreSQL reiniciado (vuelve a pedir clave)."
}

Write-Host ""
Write-Host "Listo. Ahora, en una terminal normal, ejecute:" -ForegroundColor Green
Write-Host "   powershell -ExecutionPolicy Bypass -File scripts\setup.ps1"
