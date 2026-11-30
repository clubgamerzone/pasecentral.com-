param([string]$Sdk = "$env:LOCALAPPDATA\Android\Sdk", [string]$BaseUrl = "http://192.168.1.15:3000")
$ErrorActionPreference = 'Stop'
$sourceRoot = $PSScriptRoot
$workspace = [IO.Path]::GetFullPath((Join-Path $sourceRoot '..\..'))
$outputRoot = Join-Path $workspace '.local\android-terminal'
$targetUrl = [Uri]$BaseUrl
if ($targetUrl.Scheme -ne 'http' -or $targetUrl.Host -ne '192.168.1.15' -or $targetUrl.Port -ne 3000) { throw 'Esta compilación de ensayo solo admite el servidor LAN de desarrollo.' }
$tools = Join-Path $Sdk 'build-tools\35.0.0'
$platform = Join-Path $Sdk 'platforms\android-35\android.jar'
foreach ($directory in @('classes','dex','res\xml','generated\app\pasecentral\terminal')) { New-Item -ItemType Directory -Path (Join-Path $outputRoot $directory) -Force | Out-Null }
$encoding = New-Object Text.UTF8Encoding($false)
[IO.File]::WriteAllText((Join-Path $outputRoot 'res\xml\network_security_config.xml'), '<network-security-config><base-config cleartextTrafficPermitted="false"/><domain-config cleartextTrafficPermitted="true"><domain includeSubdomains="false">192.168.1.15</domain></domain-config></network-security-config>', $encoding)
[IO.File]::WriteAllText((Join-Path $outputRoot 'generated\app\pasecentral\terminal\BuildConfig.java'), ('package app.pasecentral.terminal; public final class BuildConfig { public static final String BASE_URL="'+$BaseUrl+'"; public static final String ENVIRONMENT="DESARROLLO / SANDBOX"; }'), $encoding)
& (Join-Path $tools 'aapt.exe') package -f -M (Join-Path $sourceRoot 'AndroidManifest.xml') -S (Join-Path $outputRoot 'res') -I $platform -F (Join-Path $outputRoot 'unsigned.apk')
if ($LASTEXITCODE -ne 0) { throw 'Falló empaquetado Android' }
$javaSources = @((Join-Path $sourceRoot 'src\app\pasecentral\terminal\MainActivity.java'), (Join-Path $outputRoot 'generated\app\pasecentral\terminal\BuildConfig.java'))
& javac -encoding UTF-8 --release 8 -classpath $platform -d (Join-Path $outputRoot 'classes') @javaSources
if ($LASTEXITCODE -ne 0) { throw 'Falló compilación Java' }
$classFiles = @(Get-ChildItem -LiteralPath (Join-Path $outputRoot 'classes') -Filter '*.class' -Recurse | ForEach-Object FullName)
& (Join-Path $tools 'd8.bat') --lib $platform --min-api 27 --output (Join-Path $outputRoot 'dex') @classFiles
if ($LASTEXITCODE -ne 0) { throw 'Falló compilación DEX' }
& jar uf (Join-Path $outputRoot 'unsigned.apk') -C (Join-Path $outputRoot 'dex') classes.dex
if ($LASTEXITCODE -ne 0) { throw 'Falló agregado DEX' }
& (Join-Path $tools 'zipalign.exe') -f 4 (Join-Path $outputRoot 'unsigned.apk') (Join-Path $outputRoot 'aligned.apk')
if ($LASTEXITCODE -ne 0) { throw 'Falló alineación APK' }
$key = Join-Path $outputRoot 'development.keystore'
if (-not (Test-Path -LiteralPath $key)) {
  & keytool -genkeypair -keystore $key -storepass android -keypass android -alias androiddebugkey -dname 'CN=Pase Central Development,O=Development,C=CO' -keyalg RSA -keysize 2048 -validity 3650 -noprompt
  if ($LASTEXITCODE -ne 0) { throw 'Falló firma de desarrollo' }
}
$apk = Join-Path $outputRoot 'pasecentral-terminal-dev.apk'
& (Join-Path $tools 'apksigner.bat') sign --ks $key --ks-pass pass:android --key-pass pass:android --out $apk (Join-Path $outputRoot 'aligned.apk')
if ($LASTEXITCODE -ne 0) { throw 'Falló firma APK' }
& (Join-Path $tools 'apksigner.bat') verify --verbose $apk
if ($LASTEXITCODE -ne 0) { throw 'Firma APK inválida' }
Write-Output "APK de desarrollo: $apk"
