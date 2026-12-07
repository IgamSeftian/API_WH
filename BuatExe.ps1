param(
  [string]$NodeVersion = 'v22.12.0'
)

$ErrorActionPreference = 'Stop'
$builder = Join-Path $PSScriptRoot 'installer\build-exe.ps1'

if (-not (Test-Path -LiteralPath $builder -PathType Leaf)) {
  throw "Skrip builder installer tidak ditemukan: $builder"
}

& $builder -NodeVersion $NodeVersion
