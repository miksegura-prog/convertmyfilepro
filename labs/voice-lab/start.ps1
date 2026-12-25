param(
  [ValidateSet('spanish','english')] [string]$Language = 'spanish',
  [string]$OwnVoice,
  [switch]$Consent
)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
$exe = Join-Path $PSScriptRoot '.venv/Scripts/pocket-tts.exe'
if (-not (Test-Path $exe)) { throw 'Ejecuta setup.ps1 primero.' }
$arguments = @('serve','--host','127.0.0.1','--port','5187','--language',$Language)
if ($OwnVoice) {
  if (-not $Consent) { throw 'Para clonar una voz propia o expresamente autorizada, confirma con -Consent.' }
  $voicePath = (Resolve-Path -LiteralPath $OwnVoice).Path
  if ([IO.Path]::GetExtension($voicePath) -ne '.wav') { throw 'Utiliza una muestra WAV limpia de 8–10 segundos.' }
  $arguments += @('--default-voice',$voicePath)
}
Write-Host 'Solo uso local: http://127.0.0.1:5187. No uses voces de terceros sin autorización.'
& $exe @arguments
