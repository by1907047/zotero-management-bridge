param(
  [string]$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path,
  [string]$Version = ''
)

$ErrorActionPreference = 'Stop'

$pluginRoot = Join-Path $RepoRoot 'plugin'
$manifestPath = Join-Path $pluginRoot 'manifest.json'
$manifest = Get-Content -Path $manifestPath -Raw | ConvertFrom-Json
if (-not $Version) {
  $Version = $manifest.version
}

$dist = Join-Path $RepoRoot 'dist'
New-Item -ItemType Directory -Force -Path $dist | Out-Null

$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$tray = Join-Path $dist 'BridgeTray.exe'
& $compiler /nologo /target:winexe /codepage:65001 /optimize+ "/out:$tray" /reference:System.Windows.Forms.dll /reference:System.Drawing.dll (Join-Path $RepoRoot 'windows/BridgeTray.cs')
if ($LASTEXITCODE -ne 0) { throw 'Tray helper compilation failed' }

$safeVersion = $Version -replace '[^A-Za-z0-9._-]', '-'
$xpiPath = Join-Path $dist "zotero-management-bridge-$safeVersion.xpi"

if (Test-Path $xpiPath) { Remove-Item -LiteralPath $xpiPath -Force }

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::Open($xpiPath, [System.IO.Compression.ZipArchiveMode]::Create)
try {
  [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $tray, 'windows/BridgeTray.exe') | Out-Null
  $rootPath = (Resolve-Path -LiteralPath $pluginRoot).Path.TrimEnd('\', '/')
  $rootPrefix = $rootPath + [System.IO.Path]::DirectorySeparatorChar
  Get-ChildItem -LiteralPath $pluginRoot -Recurse -File | Sort-Object FullName | ForEach-Object {
    $relative = $_.FullName.Substring($rootPrefix.Length).Replace('\', '/')
    [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
      $zip,
      $_.FullName,
      $relative,
      [System.IO.Compression.CompressionLevel]::Optimal
    ) | Out-Null
  }
}
finally {
  $zip.Dispose()
}

Write-Output $xpiPath
