$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
if (-not (Test-Path '.venv/Scripts/python.exe')) {
  if (Get-Command py -ErrorAction SilentlyContinue) { py -3 -m venv .venv }
  elseif (Get-Command python -ErrorAction SilentlyContinue) { python -m venv .venv }
  else { throw 'Instala Python 3.10-3.14 (preferible 3.12) y vuelve a ejecutar.' }
  if ($LASTEXITCODE -ne 0) { throw 'No se pudo crear el entorno virtual.' }
}
$python = '.venv/Scripts/python.exe'
& $python --version
& $python -m pip install -r requirements.txt
if ($LASTEXITCODE -ne 0) { throw 'Falló la instalación. No se ha tocado el proyecto principal.' }
& $python -m unittest -v
if ($LASTEXITCODE -ne 0) { throw 'Fallaron los tests locales.' }
Write-Host 'Voice Lab listo. Ejecuta .\start.ps1 -Language spanish (o english).'
