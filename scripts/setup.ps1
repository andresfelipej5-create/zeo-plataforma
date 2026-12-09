# Instalación del entorno de desarrollo en Windows (PowerShell).
# Requisitos previos: Python 3.12+, Node.js 22+, PostgreSQL 16+ (local o Docker). Ver README.md.
# Con PostgreSQL instalado en Windows, ejecute antes scripts\crear_base_local.ps1.
# Si PowerShell bloquea el script: Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")

# Los programas externos (python, npm) no detienen el script por si solos: se revisa su código de salida.
function Test-Paso([string]$descripcion) {
    if ($LASTEXITCODE) {
        Write-Host ""
        Write-Host "ERROR en: $descripcion. Revise el mensaje de arriba; la instalacion NO termino." -ForegroundColor Red
        exit 1
    }
}

if (-not (Test-Path ".env")) {
    Copy-Item ".env.example" ".env"
    Write-Host ">> Se creo .env a partir de .env.example."
    Write-Host ">> Editelo (DJANGO_SECRET_KEY, POSTGRES_PASSWORD y DATABASE_URL) y vuelva a ejecutar este script."
    exit 1
}

Write-Host ">> Backend: entorno virtual y dependencias"
Set-Location backend
if (-not (Test-Path ".venv")) { python -m venv .venv; Test-Paso "crear el entorno virtual" }
& .\.venv\Scripts\python.exe -m pip install --upgrade pip -q; Test-Paso "actualizar pip"
& .\.venv\Scripts\python.exe -m pip install -q -r requirements\dev.txt; Test-Paso "instalar dependencias de Python"

Write-Host ">> Base de datos: migraciones y roles"
& .\.venv\Scripts\python.exe manage.py migrate
if ($LASTEXITCODE) {
    Write-Host ""
    Write-Host "ERROR: no se pudo conectar o migrar la base de datos." -ForegroundColor Red
    Write-Host "Si dice 'la autentificacion password fallo para el usuario zeo', ejecute primero:"
    Write-Host "   powershell -ExecutionPolicy Bypass -File scripts\crear_base_local.ps1"
    exit 1
}
& .\.venv\Scripts\python.exe manage.py configurar_roles; Test-Paso "configurar roles"
Set-Location ..

Write-Host ">> Frontend: dependencias"
Set-Location frontend
npm install; Test-Paso "instalar dependencias del frontend"
Set-Location ..

Write-Host ""
Write-Host "Listo. Siguientes pasos:" -ForegroundColor Green
Write-Host "  1) Usuario administrador:  cd backend; .\.venv\Scripts\Activate.ps1; python manage.py createsuperuser"
Write-Host "  2) Backend:   cd backend; .\.venv\Scripts\Activate.ps1; python manage.py runserver"
Write-Host "  3) Frontend:  cd frontend; npm run dev   ->  http://localhost:5173"
