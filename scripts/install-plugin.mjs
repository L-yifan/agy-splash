import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const PLUGIN_SRC_DIR = path.join(ROOT_DIR, 'plugin-template');
const PLUGIN_DEST_DIR = path.join(
  os.homedir(),
  '.gemini',
  'config',
  'plugins',
  'agy-splash'
);

function copyDirRecursive(srcDir, destDir) {
  if (!fs.existsSync(srcDir)) {
    return;
  }
  fs.mkdirSync(destDir, { recursive: true });
  const entries = fs.readdirSync(srcDir, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function copyRequiredFile(srcRelPath, destRelPath = srcRelPath) {
  const srcPath = path.join(ROOT_DIR, srcRelPath);
  const destPath = path.join(PLUGIN_DEST_DIR, destRelPath);
  if (!fs.existsSync(srcPath)) {
    throw new Error(
      `Missing built artifact: ${srcPath}. Run "npm run build" first.`
    );
  }
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  fs.copyFileSync(srcPath, destPath);
}

function main() {
  fs.mkdirSync(PLUGIN_DEST_DIR, { recursive: true });

  if (fs.existsSync(PLUGIN_SRC_DIR)) {
    copyDirRecursive(PLUGIN_SRC_DIR, PLUGIN_DEST_DIR);
  } else {
    console.warn(
      `Warning: plugin-template directory not found at ${PLUGIN_SRC_DIR}.`
    );
  }

  copyRequiredFile(path.join('dist', 'mcp', 'server.js'));
  copyRequiredFile(path.join('dist', 'mcp', 'studio.html'));
  copyRequiredFile(
    path.join('dist', 'mcp', 'server.js'),
    path.join('dist', 'server.js')
  );
  copyRequiredFile(
    path.join('dist', 'mcp', 'studio.html'),
    path.join('dist', 'studio.html')
  );

  const meta = {
    name: 'agy-splash',
    projectRoot: ROOT_DIR,
    launcherPath: path.join(ROOT_DIR, 'dist', 'electron', 'launcher.js'),
    watcherPath: path.join(ROOT_DIR, 'dist', 'electron', 'watcher.js'),
    createShortcutScript: path.join(ROOT_DIR, 'scripts', 'create-shortcut.ps1'),
    manageWatcherScript: path.join(ROOT_DIR, 'scripts', 'manage-watcher.ps1'),
    installedAt: new Date().toISOString(),
  };

  fs.writeFileSync(
    path.join(PLUGIN_DEST_DIR, 'plugin-meta.json'),
    `${JSON.stringify(meta, null, 2)}\n`,
    'utf8'
  );

  console.log(`Installed agy-splash plugin to ${PLUGIN_DEST_DIR}`);
}

try {
  main();
} catch (err) {
  console.error('Plugin installation failed:', err.message || err);
  process.exit(1);
}
