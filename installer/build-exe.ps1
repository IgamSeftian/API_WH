param(
  [string]$NodeVersion = 'v22.12.0'
)

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$installerDir = $PSScriptRoot
$root = Split-Path -Parent $installerDir
$build = Join-Path $root '.build'
$stage = Join-Path $build 'stage'
$payload = Join-Path $build 'payload'
$dist = Join-Path $root 'dist'
$setupExe = Join-Path $dist 'API_WH_Setup.exe'

Write-Host '=== Builder Installer ScanWH API ==='

$required = @('package.json', 'src\app.js', 'public\index.html', 'start-api.cmd', 'stop-api.bat', '.env')
foreach ($item in $required) {
  if (-not (Test-Path (Join-Path $root $item))) { throw "File wajib tidak ditemukan: $item" }
}
if (-not (Test-Path (Join-Path $root 'node_modules\express'))) {
  throw 'node_modules belum ada. Jalankan "npm install" di folder API_WH dulu.'
}

$iexpress = Join-Path $env:WINDIR 'System32\iexpress.exe'
if (-not (Test-Path $iexpress)) { throw 'IExpress tidak ditemukan di Windows ini.' }

Remove-Item $build -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Path $stage, $payload, $dist -Force | Out-Null

# --- Payload aplikasi (satu zip, termasuk node_modules) ---
$items = @(
  'src', 'public', 'node_modules', 'package.json', 'package-lock.json',
  'README.md', 'NoteForAi.md', 'start-api.cmd', 'stop-api.bat'
)
foreach ($item in $items) {
  Copy-Item (Join-Path $root $item) (Join-Path $payload $item) -Recurse -Force
}
Copy-Item (Join-Path $root '.env') (Join-Path $payload '.env.default') -Force
Copy-Item (Join-Path $installerDir 'uninstall.bat') (Join-Path $payload 'uninstall.bat') -Force

Write-Host 'Membuat payload.zip...'
$payloadZip = Join-Path $build 'payload.zip'
Compress-Archive -Path (Join-Path $payload '*') -DestinationPath $payloadZip -CompressionLevel Optimal

# --- Node portable (di-cache di %TEMP%) ---
$nodeZipName = "node-$NodeVersion-win-x64.zip"
$nodeZip = Join-Path $env:TEMP "scanwh-$nodeZipName"
if (-not (Test-Path $nodeZip)) {
  Write-Host "Mengunduh Node $NodeVersion..."
  Invoke-WebRequest -Uri "https://nodejs.org/dist/$NodeVersion/$nodeZipName" -OutFile $nodeZip -UseBasicParsing
} else {
  Write-Host "Memakai cache Node: $nodeZip"
}

Copy-Item (Join-Path $installerDir 'install.bat') (Join-Path $stage 'install.bat') -Force
Copy-Item $payloadZip (Join-Path $stage 'payload.zip') -Force
Copy-Item $nodeZip (Join-Path $stage 'node.zip') -Force

# --- SED untuk IExpress ---
$sedPath = Join-Path $build 'package.sed'
$sedContent = @"
[Version]
Class=IEXPRESS
SEDVersion=3
[Options]
PackagePurpose=InstallApp
ShowInstallProgramWindow=1
HideExtractAnimation=0
UseLongFileName=1
InsideCompressed=0
CAB_FixedSize=0
CAB_ResvCodeSigning=0
RebootMode=N
InstallPrompt=%InstallPrompt%
DisplayLicense=%DisplayLicense%
FinishMessage=%FinishMessage%
TargetName=%TargetName%
FriendlyName=%FriendlyName%
AppLaunched=%AppLaunched%
PostInstallCmd=%PostInstallCmd%
AdminQuietInstCmd=%AdminQuietInstCmd%
UserQuietInstCmd=%UserQuietInstCmd%
SourceFiles=SourceFiles
[Strings]
InstallPrompt=
DisplayLicense=
FinishMessage=
TargetName=$setupExe
FriendlyName=ScanWH API
AppLaunched=install.bat
PostInstallCmd=<None>
AdminQuietInstCmd=
UserQuietInstCmd=
FILE0="install.bat"
FILE1="payload.zip"
FILE2="node.zip"
[SourceFiles]
SourceFiles0=$stage\
[SourceFiles0]
%FILE0%=
%FILE1%=
%FILE2%=
"@
# IExpress hanya menerima SED dengan akhir baris CRLF.
$sedCrlf = ($sedContent -replace "`r`n", "`n") -replace "`n", "`r`n"
[IO.File]::WriteAllText($sedPath, $sedCrlf, [Text.Encoding]::ASCII)

Write-Host 'Membangun exe dengan IExpress...'
if (Test-Path $setupExe) { Remove-Item $setupExe -Force }
# iexpress adalah GUI-subsystem: harus ditunggu; jangan bungkus path SED dengan tanda kutip.
$process = Start-Process -FilePath $iexpress -ArgumentList '/N', '/Q', '/M', $sedPath -Wait -PassThru -NoNewWindow
if (-not (Test-Path $setupExe)) {
  throw "IExpress gagal (exit $($process.ExitCode)): exe tidak dihasilkan. Periksa .build\package.sed."
}
if ($process.ExitCode -ne 0) {
  Write-Warning "IExpress melaporkan exit $($process.ExitCode), tetapi exe sudah terbentuk."
}

$sizeMb = [math]::Round((Get-Item $setupExe).Length / 1MB, 1)
Write-Host ''
Write-Host "Selesai: $setupExe ($sizeMb MB)"
