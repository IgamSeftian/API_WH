# push.ps1 - commit semua perubahan lalu push ke remote git.
# Pakai: powershell -NoProfile -ExecutionPolicy Bypass -File .\push.ps1
#        powershell -NoProfile -ExecutionPolicy Bypass -File .\push.ps1 -Message "pesan commit"
param(
  [string]$Message = ''
)

$ErrorActionPreference = 'Stop'

$root = $PSScriptRoot
Set-Location -LiteralPath $root

function Invoke-Git {
  param([Parameter(ValueFromRemainingArguments = $true)][string[]]$GitArgs)
  & git @GitArgs
  if ($LASTEXITCODE -ne 0) {
    throw "git $($GitArgs -join ' ') gagal (exit code $LASTEXITCODE)."
  }
}

if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
  Write-Host '[X] git tidak ditemukan di PATH.' -ForegroundColor Red
  exit 1
}
if (-not (Test-Path -LiteralPath (Join-Path $root '.git'))) {
  Write-Host '[X] Folder ini bukan repository git.' -ForegroundColor Red
  exit 1
}

try {
  # branch --show-current tidak menulis stderr di repo baru (belum ada commit).
  $branch = (& git branch --show-current).Trim()
  $changes = @(& git status --porcelain)
  if ($changes.Count -gt 0) {
    if (-not $Message) {
      $Message = "Update $branch $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')"
    }
    Invoke-Git add -A
    Invoke-Git commit -m $Message
    Write-Host "Commit dibuat: $Message" -ForegroundColor Green
  } else {
    Write-Host 'Tidak ada perubahan untuk di-commit.' -ForegroundColor Yellow
  }

  # Cek upstream lewat git config (tanpa stderr, aman dengan $ErrorActionPreference = 'Stop').
  $hasUpstream = $false
  if ($branch) {
    & git config --get "branch.$branch.remote" | Out-Null
    $hasUpstream = ($LASTEXITCODE -eq 0)
  }
  if ($hasUpstream) {
    Invoke-Git push
  } else {
    Invoke-Git push -u origin HEAD
  }
  Write-Host 'Push selesai.' -ForegroundColor Green
} catch {
  Write-Host "[X] $($_.Exception.Message)" -ForegroundColor Red
  exit 1
}
