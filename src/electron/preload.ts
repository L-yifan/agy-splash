import { contextBridge, ipcRenderer } from 'electron';
import type { ResolvedSplashConfig } from '../shared/types';

export interface AgySplashBridge {
  getMode(): Promise<'oneshot' | 'daemon'>;
  getConfig(): Promise<ResolvedSplashConfig>;
  onPlay(handler: (config: ResolvedSplashConfig) => void): () => void;
  notifyDone(skipped: boolean): void;
  notifyPhase(phase: string): void;
}

const api: AgySplashBridge = {
  getMode: () => ipcRenderer.invoke('splash:get-mode'),
  getConfig: () => ipcRenderer.invoke('splash:get-config'),
  onPlay: (handler: (config: ResolvedSplashConfig) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, config: ResolvedSplashConfig) => {
      handler(config);
    };
    ipcRenderer.on('splash:play', listener);
    return () => {
      ipcRenderer.removeListener('splash:play', listener);
    };
  },
  notifyDone: (skipped: boolean) => ipcRenderer.send('splash:done', Boolean(skipped)),
  notifyPhase: (phase: string) => ipcRenderer.send('splash:phase', String(phase)),
};

contextBridge.exposeInMainWorld('agySplash', api);
