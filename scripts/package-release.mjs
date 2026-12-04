import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const RELEASE_DIR = path.join(ROOT_DIR, 'release');
const STAGE_DIR = path.join(RELEASE_DIR, '_staging');

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function copyDir(src, dest, filterFn) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (filterFn && !filterFn(srcPath, entry)) {
      continue;
    }
    if (entry.isDirectory()) {
      copyDir(srcPath, destPath, filterFn);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function copyIfExists(src, dest) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
}

function zipDirectory(sourceDir, outZipPath) {
  if (fs.existsSync(outZipPath)) {
    fs.unlinkSync(outZipPath);
  }
  // Build the archive entry-by-entry so entry names always use forward slashes
  // (ZIP spec); Windows PowerShell's CreateFromDirectory may emit backslashes.
  const psScript = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$src = (Resolve-Path '${sourceDir.replace(/'/g, "''")}').Path.TrimEnd('\\')
$dest = '${outZipPath.replace(/'/g, "''")}'
$fs = [System.IO.File]::Open($dest, [System.IO.FileMode]::Create)
$zip = New-Object System.IO.Compression.ZipArchive($fs, [System.IO.Compression.ZipArchiveMode]::Create)
try {
  Get-ChildItem -Path $src -Recurse -File -Force | ForEach-Object {
    $rel = $_.FullName.Substring($src.Length + 1).Replace('\\', '/')
    [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
      $zip, $_.FullName, $rel, [System.IO.Compression.CompressionLevel]::Optimal)
  }
} finally {
  $zip.Dispose()
  $fs.Dispose()
}
`;
  execFileSync(
    'powershell.exe',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', psScript],
    { stdio: 'inherit', windowsHide: true }
  );
}

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  const data = fs.readFileSync(filePath);
  hash.update(data);
  return hash.digest('hex');
}

function writeBatchWrappers(targetDir) {
  const installBat = [
    '@echo off',
    'chcp 65001 >nul',
    'cd /d "%~dp0"',
    'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\\install-portable.ps1"',
    'pause',
    '',
  ].join('\r\n');

  const uninstallBat = [
    '@echo off',
    'chcp 65001 >nul',
    'cd /d "%~dp0"',
    'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\\uninstall-portable.ps1"',
    'pause',
    '',
  ].join('\r\n');

  fs.writeFileSync(path.join(targetDir, 'install.bat'), installBat, 'utf8');
  fs.writeFileSync(path.join(targetDir, 'uninstall.bat'), uninstallBat, 'utf8');
}

function populateCorePayload(targetDir) {
  copyDir(path.join(ROOT_DIR, 'dist'), path.join(targetDir, 'dist'), (srcPath) => {
    return !srcPath.includes(`${path.sep}_studio_tmp`);
  });
  copyDir(path.join(ROOT_DIR, 'plugin-template'), path.join(targetDir, 'plugin-template'));

  const runtimeScripts = [
    'manage-watcher.ps1',
    'create-shortcut.ps1',
    'install-portable.ps1',
    'uninstall-portable.ps1',
  ];
  for (const scriptName of runtimeScripts) {
    copyIfExists(
      path.join(ROOT_DIR, 'scripts', scriptName),
      path.join(targetDir, 'scripts', scriptName)
    );
  }

  copyIfExists(path.join(ROOT_DIR, 'LICENSE'), path.join(targetDir, 'LICENSE'));
  copyIfExists(
    path.join(ROOT_DIR, 'THIRD_PARTY_LICENSES.md'),
    path.join(targetDir, 'THIRD_PARTY_LICENSES.md')
  );
  copyIfExists(path.join(ROOT_DIR, 'README.md'), path.join(targetDir, 'README.md'));
  writeBatchWrappers(targetDir);
}

function populatePluginPackage(targetDir) {
  copyDir(path.join(ROOT_DIR, 'plugin-template'), targetDir);
  copyIfExists(
    path.join(ROOT_DIR, 'dist', 'mcp', 'server.js'),
    path.join(targetDir, 'dist', 'server.js')
  );
  copyIfExists(
    path.join(ROOT_DIR, 'dist', 'mcp', 'studio.html'),
    path.join(targetDir, 'dist', 'studio.html')
  );
  copyDir(path.join(ROOT_DIR, 'dist'), path.join(targetDir, 'dist'), (srcPath) => {
    return !srcPath.includes(`${path.sep}_studio_tmp`);
  });

  const runtimeScripts = [
    'manage-watcher.ps1',
    'create-shortcut.ps1',
    'install-portable.ps1',
    'uninstall-portable.ps1',
  ];
  for (const scriptName of runtimeScripts) {
    copyIfExists(
      path.join(ROOT_DIR, 'scripts', scriptName),
      path.join(targetDir, 'scripts', scriptName)
    );
  }

  copyIfExists(path.join(ROOT_DIR, 'LICENSE'), path.join(targetDir, 'LICENSE'));
  copyIfExists(
    path.join(ROOT_DIR, 'THIRD_PARTY_LICENSES.md'),
    path.join(targetDir, 'THIRD_PARTY_LICENSES.md')
  );
  copyIfExists(path.join(ROOT_DIR, 'README.md'), path.join(targetDir, 'README.md'));
}

function buildGuiInstaller(payloadZipPath, outExePath, appVersion, electronVersion) {
  const winDir = process.env.SystemRoot || 'C:\\Windows';
  const cscCandidates = [
    path.join(winDir, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'),
    path.join(winDir, 'Microsoft.NET', 'Framework', 'v4.0.30319', 'csc.exe'),
  ];
  const cscPath = cscCandidates.find((p) => fs.existsSync(p));
  if (!cscPath) {
    throw new Error('csc.exe not found; cannot compile agy-splash-installer.exe');
  }

  const csSrcPath = path.join(ROOT_DIR, 'src', 'installer', 'AgySplashInstaller.cs');
  let csCode = fs.readFileSync(csSrcPath, 'utf8');
  csCode = csCode.replace(
    /private const string AppVersion = "[^"]+";/,
    `private const string AppVersion = "${appVersion}";`
  );
  csCode = csCode.replace(
    /private const string ElectronVersion = "[^"]+";/,
    `private const string ElectronVersion = "${electronVersion}";`
  );

  const patchedCsPath = path.join(STAGE_DIR, 'AgySplashInstaller.patched.cs');
  fs.writeFileSync(patchedCsPath, csCode, 'utf8');

  execFileSync(
    cscPath,
    [
      '/nologo',
      '/optimize+',
      '/target:winexe',
      '/utf8output',
      '/reference:System.Windows.Forms.dll',
      '/reference:System.Drawing.dll',
      '/reference:System.IO.Compression.dll',
      '/reference:System.IO.Compression.FileSystem.dll',
      `/resource:${payloadZipPath},agy-splash-payload.zip`,
      `/out:${outExePath}`,
      patchedCsPath,
    ],
    { stdio: 'inherit', windowsHide: true }
  );
}

function formatSize(filePath) {
  const bytes = fs.statSync(filePath).size;
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function main() {
  if (process.platform !== 'win32') {
    throw new Error('scripts/package-release.mjs must be run on Windows.');
  }

  const pkg = readJson(path.join(ROOT_DIR, 'package.json'));
  const electronPkg = readJson(
    path.join(ROOT_DIR, 'node_modules', 'electron', 'package.json')
  );
  const version = pkg.version;
  const electronVersion = electronPkg.version;

  if (!fs.existsSync(path.join(ROOT_DIR, 'dist', 'electron', 'win-helper.exe'))) {
    throw new Error('Missing dist/electron/win-helper.exe. Run "npm run build" first.');
  }

  fs.rmSync(RELEASE_DIR, { recursive: true, force: true });
  fs.mkdirSync(STAGE_DIR, { recursive: true });

  // 1. Build core payload zip (embedded into GUI installer)
  const payloadDir = path.join(STAGE_DIR, 'payload');
  populateCorePayload(payloadDir);
  const payloadZipPath = path.join(STAGE_DIR, 'agy-splash-payload.zip');
  zipDirectory(payloadDir, payloadZipPath);

  // 2. Build standalone AGY plugin zip
  const pluginStageDir = path.join(STAGE_DIR, 'plugin');
  populatePluginPackage(pluginStageDir);
  const pluginZipName = `agy-splash-v${version}-plugin.zip`;
  const pluginZipPath = path.join(RELEASE_DIR, pluginZipName);
  zipDirectory(pluginStageDir, pluginZipPath);
  console.log(`[OK] ${pluginZipName} (${formatSize(pluginZipPath)})`);

  // 3. Build Windows GUI installer (.exe)
  const installerExeName = 'agy-splash-installer.exe';
  const installerExePath = path.join(RELEASE_DIR, installerExeName);
  buildGuiInstaller(payloadZipPath, installerExePath, version, electronVersion);
  console.log(`[OK] ${installerExeName} (${formatSize(installerExePath)})`);

  // 4. Build zero-dependency Windows portable zip (with trimmed Electron runtime)
  const portableStageDir = path.join(STAGE_DIR, 'portable');
  populateCorePayload(portableStageDir);

  const electronDistDir = path.join(ROOT_DIR, 'node_modules', 'electron', 'dist');
  const keepLocales = new Set(['en-US.pak', 'zh-CN.pak']);
  copyDir(electronDistDir, path.join(portableStageDir, 'runtime', 'electron'), (srcPath, entry) => {
    const parentName = path.basename(path.dirname(srcPath));
    if (parentName === 'locales' && entry.isFile()) {
      return keepLocales.has(entry.name);
    }
    return true;
  });

  const portableZipName = `agy-splash-v${version}-windows-portable.zip`;
  const portableZipPath = path.join(RELEASE_DIR, portableZipName);
  zipDirectory(portableStageDir, portableZipPath);
  console.log(`[OK] ${portableZipName} (${formatSize(portableZipPath)})`);

  // 5. Generate SHA256SUMS.txt
  const assetNames = [installerExeName, portableZipName, pluginZipName];
  const checksumLines = assetNames.map((name) => {
    const hash = sha256File(path.join(RELEASE_DIR, name));
    return `${hash}  ${name}`;
  });
  const checksumPath = path.join(RELEASE_DIR, 'SHA256SUMS.txt');
  fs.writeFileSync(checksumPath, `${checksumLines.join('\n')}\n`, 'utf8');
  console.log(`[OK] SHA256SUMS.txt`);

  // Clean staging directory
  fs.rmSync(STAGE_DIR, { recursive: true, force: true });
  console.log(`\nRelease artifacts ready in: ${RELEASE_DIR}`);
}

main();
