# Crea (o repara) el usuario y la base de datos de desarrollo en un PostgreSQL instalado en Windows (sin Docker).
# Se puede ejecutar las veces que sea necesario:
#   - si el usuario no existe, lo crea; si ya existe, le pone la clave que esta en .env;
#   - si la base no existe, la crea; si ya existe, la deja como esta (no borra datos).
# Lee POSTGRES_USER, POSTGRES_PASSWORD y POSTGRES_DB del .env; pide la clave del superusuario 'postgres'.
#
# Uso:  powershell -ExecutionPolicy Bypass -File scripts\crear_base_local.ps1
#       (opcional) -Psql "C:\Program Files\PostgreSQL\18\bin\psql.exe"
param(
    [string]$Psql = ""
)
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")

if (-not (Test-Path ".env")) { Write-Host "Falta .env. Ejecute primero scripts\setup.ps1"; exit 1 }

function Get-ValorEnv([string]$nombre) {
    $m = Select-String -Path ".env" -Pattern "^$nombre=(.*)$"
    if (-not $m) { throw "No se encontro $nombre en .env" }
    return $m.Matches[0].Groups[1].Value.Trim()
}

if (-not $Psql) {
    $candidato = Get-ChildItem "C:\Program Files\PostgreSQL\*\bin\psql.exe" -ErrorAction SilentlyContinue |
        Sort-Object FullName -Descending | Select-Object -First 1
    if (-not $candidato) { throw "No se encontro psql.exe. Indique la ruta con -Psql." }
    $Psql = $candidato.FullName
}

$usuario = Get-ValorEnv "POSTGRES_USER"
$clave = Get-ValorEnv "POSTGRES_PASSWORD"
$base = Get-ValorEnv "POSTGRES_DB"

if ($usuario -notmatch '^[a-z_][a-z0-9_]*$' -or $base -notmatch '^[a-z_][a-z0-9_]*$') {
    throw "POSTGRES_USER y POSTGRES_DB deben ser identificadores simples (minusculas, numeros, _)."
}
if ($clave -match "'") { throw "POSTGRES_PASSWORD no puede contener comillas simples." }

# SQL idempotente. Se envia por la entrada estandar para no dejar la clave escrita en ningun archivo.
$sql = @"
\set ON_ERROR_STOP on
SELECT format('CREATE ROLE %I LOGIN CREATEDB', '$usuario')
 WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '$usuario') \gexec
ALTER ROLE $usuario WITH LOGIN CREATEDB PASSWORD '$clave';
SELECT format('CREATE DATABASE %I OWNER %I', '$base', '$usuario')
 WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = '$base') \gexec
ALTER DATABASE $base OWNER TO $usuario;
"@

Write-Host ">> Se preparara el usuario '$usuario' (con permiso CREATEDB, necesario para las pruebas) y la base '$base'."
Write-Host ">> Escriba la clave del usuario 'postgres' (la que eligio al instalar PostgreSQL). No se vera al escribir."
$sql | & $Psql -U postgres -h localhost -d postgres -q -f -
if ($LASTEXITCODE) {
    Write-Host ""
    Write-Host "ERROR: no se pudo preparar la base. Si dice 'la autentificacion password fallo para el usuario postgres',"
    Write-Host "la clave de 'postgres' no es correcta."
    exit $LASTEXITCODE
}
Write-Host ">> Listo: usuario '$usuario' y base '$base' preparados. Ahora ejecute: scripts\setup.ps1"
