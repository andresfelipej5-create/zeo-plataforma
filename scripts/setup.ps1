# Instalación del entorno de desarrollo en Windows (PowerShell).
# Requisitos previos: Python 3.12+, Node.js 22+, PostgreSQL 16 (local o Docker). Ver README.md.
# Si PowerShell bloquea el script: Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")

if (-not (Test-Path ".env")) {
    Copy-Item ".env.example" ".env"
    Write-Host ">> Se creo .env a partir de .env.example."
    Write-Host ">> Editelo (DJANGO_SECRET_KEY, POSTGRES_PASSWORD y DATABASE_URL) y vuelva a ejecutar este script."
    exit 1
}

Write-Host ">> Backend: entorno virtual y dependencias"
Set-Location backend
python -m venv .venv
& .\.venv\Scripts\python.exe -m pip install --upgrade pip | Out-Null
& .\.venv\Scripts\python.exe -m pip install -r requirements\dev.txt

Write-Host ">> Base de datos: migraciones y roles"
& .\.venv\Scripts\python.exe manage.py migrate
& .\.venv\Scripts\python.exe manage.py configurar_roles
Set-Location ..

Write-Host ">> Frontend: dependencias"
Set-Location frontend
npm install
Set-Location ..

Write-Host ""
Write-Host "Listo. Siguientes pasos:"
Write-Host "  1) Usuario administrador:  cd backend; .\.venv\Scripts\Activate.ps1; python manage.py createsuperuser"
Write-Host "  2) Backend:   cd backend; .\.venv\Scripts\Activate.ps1; python manage.py runserver"
Write-Host "  3) Frontend:  cd frontend; npm run dev   ->  http://localhost:5173"
