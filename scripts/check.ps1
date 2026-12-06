# Verificacion completa (Windows). Ver scripts/check.sh.
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")
Set-Location backend
$py = ".\.venv\Scripts\python.exe"
& $py -m ruff check .;                                   if ($LASTEXITCODE) { exit 1 }
& $py -m ruff format --check .;                          if ($LASTEXITCODE) { exit 1 }
& $py manage.py makemigrations --check --dry-run;        if ($LASTEXITCODE) { exit 1 }
& $py manage.py check;                                   if ($LASTEXITCODE) { exit 1 }
& $py -m pytest;                                         if ($LASTEXITCODE) { exit 1 }
Set-Location ..\frontend
npm run typecheck; if ($LASTEXITCODE) { exit 1 }
npm run lint;      if ($LASTEXITCODE) { exit 1 }
npm test;          if ($LASTEXITCODE) { exit 1 }
npm run build;     if ($LASTEXITCODE) { exit 1 }
Write-Host ">> Todo OK"
