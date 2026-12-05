import { Capacitor, registerPlugin } from '@capacitor/core';
import { App } from '@capacitor/app';

export const android = Capacitor.getPlatform() === 'android';
const windowPlugin = registerPlugin<{ keepScreenOn(options: { enabled: boolean }): Promise<void> }>('WorkshopWindow');

export function keepScreenOn(enabled: boolean) {
  if (android) void windowPlugin.keepScreenOn({ enabled }).catch(error => console.error(error));
}

export function minimizeApp() {
  if (android) void App.minimizeApp().catch(error => console.error(error));
}

export function bindAndroid(signal: AbortSignal) {
  if (!android) return;
  const listeners = [
    App.addListener('backButton', () => window.dispatchEvent(new Event('workshop-back'))),
    App.addListener('appStateChange', ({ isActive }) => window.dispatchEvent(new CustomEvent('workshop-app-state', { detail: isActive }))),
  ];
  for (const listener of listeners) {
    void listener.then(handle => {
      if (signal.aborted) return handle.remove();
      signal.addEventListener('abort', () => { void handle.remove(); }, { once: true });
    }).catch(error => console.error(error));
  }
}
