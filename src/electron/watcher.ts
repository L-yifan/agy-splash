import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

function resolveElectronBinary(): string {
  const envPath = process.env.ELECTRON_PATH?.trim();
  if (envPath && fs.existsSync(envPath)) {
    return envPath;
  }

  const projectRoot = path.resolve(__dirname, '../..');
  const electronPkgDir = path.join(projectRoot, 'node_modules', 'electron');
  const pathTxt = path.join(electronPkgDir, 'path.txt');
  if (fs.existsSync(pathTxt)) {
    const relBin = fs.readFileSync(pathTxt, 'utf8').trim();
    if (relBin) {
      const candidate = path.join(electronPkgDir, 'dist', relBin);
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    }
  }

  const fallback =
    process.platform === 'win32'
      ? path.join(electronPkgDir, 'dist', 'electron.exe')
      : process.platform === 'darwin'
        ? path.join(electronPkgDir, 'dist', 'Electron.app', 'Contents', 'MacOS', 'Electron')
        : path.join(electronPkgDir, 'dist', 'electron');

  if (fs.existsSync(fallback)) {
    return fallback;
  }

  throw new Error('Unable to locate Electron binary. Please run "npm install" first.');
}

function main(): void {
  const electronBin = resolveElectronBinary();
  const mainJs = path.join(__dirname, 'main.js');
  const childEnv: NodeJS.ProcessEnv = { ...process.env };
  delete childEnv.ELECTRON_RUN_AS_NODE;

  const child = spawn(electronBin, [mainJs, '--watcher-daemon'], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
    env: childEnv,
  });
  child.unref();
}

main();
