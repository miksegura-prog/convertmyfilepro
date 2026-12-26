$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$compat = 'import sys; sys.exit(0 if (3,10) <= sys.version_info[:2] < (3,15) else 1)'
if (-not (Test-Path '.venv/Scripts/python.exe')) {
  $created = $false
  if (Get-Command py -ErrorAction SilentlyContinue) {
    foreach ($version in @('-3.11','-3.12','-3.13','-3.10','-3.14')) {
      try {
        & py $version -c $compat 2>$null
        if ($LASTEXITCODE -eq 0) {
          & py $version -m venv .venv
          if ($LASTEXITCODE -ne 0) { throw 'No se pudo crear el entorno virtual.' }
          $created = $true
          break
        }
      } catch {
        if (Test-Path '.venv/Scripts/python.exe') { throw }
      }
    }
  }
  if (-not $created -and (Get-Command python -ErrorAction SilentlyContinue)) {
    & python -c $compat
    if ($LASTEXITCODE -eq 0) {
      & python -m venv .venv
      if ($LASTEXITCODE -ne 0) { throw 'No se pudo crear el entorno virtual.' }
      $created = $true
    }
  }
  if (-not $created) { throw 'Instala Python 3.11 o 3.12 y vuelve a ejecutar.' }
}
$python = '.venv/Scripts/python.exe'
& $python --version
& $python -c $compat
if ($LASTEXITCODE -ne 0) {
  throw 'El entorno .venv requiere Python 3.10-3.14. Recrea solo .venv con py -3.11 -m venv .venv tras eliminar el entorno incompatible.'
}
& $python -m pip install -r requirements.txt
if ($LASTEXITCODE -ne 0) { throw 'Fallo la instalacion. No se ha tocado el proyecto principal.' }
& $python -m pip check
if ($LASTEXITCODE -ne 0) { throw 'Hay dependencias incompatibles.' }
& $python -c "import tokenizers; assert hasattr(tokenizers.Tokenizer, 'get_vocab_size'), 'Incompatible tokenizers API'"
if ($LASTEXITCODE -ne 0) { throw 'Version de tokenizers incompatible.' }
& $python -m unittest -v
if ($LASTEXITCODE -ne 0) { throw 'Fallaron los tests locales.' }
Write-Host 'Voice Lab listo. Ejecuta .\start.ps1 -Language spanish (o english).'
