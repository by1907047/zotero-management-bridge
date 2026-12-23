$ErrorActionPreference='Stop'
$root=Join-Path ([IO.Path]::GetTempPath()) ('zmb-tray-test-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $root|Out-Null
$script=Join-Path $root 'tray.js'
$binary=Join-Path $root 'packaged.exe'
$copy=Join-Path $root 'Zotero Management Bridge.exe'
$version=(Get-Content plugin/manifest.json -Raw|ConvertFrom-Json).version
$zip=[IO.Compression.ZipFile]::OpenRead((Resolve-Path "dist/zotero-management-bridge-$version.xpi"))
try {
 [IO.Compression.ZipFileExtensions]::ExtractToFile($zip.GetEntry('windows/BridgeTray.exe'),$binary)
 [IO.Compression.ZipFileExtensions]::ExtractToFile($zip.GetEntry('src/tray.js'),$script)
} finally { $zip.Dispose() }
node tests/test_tray_files.js $script $binary $root
if ($LASTEXITCODE) {throw 'read-only tests failed'}
$handle=[IO.File]::Open($copy,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read)
try {
 node tests/test_tray_files.js $script $binary $root locked
 if ($LASTEXITCODE) {throw 'locked test failed'}
} finally { $handle.Dispose() }
if((Get-FileHash $copy).Hash -ne (Get-FileHash $binary).Hash){throw 'file mismatch'}
foreach($file in @($copy,$binary,$script)) {
 if ([IO.Path]::GetDirectoryName($file) -ne $root){throw 'unexpected path'}
 Remove-Item -LiteralPath $file -Force
}
[IO.Directory]::Delete($root)
