import { Capacitor, registerPlugin, SystemBars, SystemBarType } from '@capacitor/core';
import { App } from '@capacitor/app';

export const android = Capacitor.getPlatform() === 'android';
export const ios = Capacitor.getPlatform() === 'ios';
/** Running inside the Android or iOS app rather than a browser. */
export const nativeApp = android || ios;
const windowPlugin = registerPlugin<{ keepScreenOn(options: { enabled: boolean }): Promise<void> }>('WorkshopWindow');

export function keepScreenOn(enabled: boolean) {
  if (nativeApp) void windowPlugin.keepScreenOn({ enabled }).catch(error => console.error(error));
}

/** iOS has no way for an app to send itself to the background, so only Android leaves on Back. */
export function minimizeApp() {
  if (android) void App.minimizeApp().catch(error => console.error(error));
}

export function bindNative(signal: AbortSignal) {
  if (!nativeApp) return;
  // The status bar is hidden by the iOS view controller; the home bar can only be hidden from here.
  if (ios) void SystemBars.hide({ bar: SystemBarType.NavigationBar }).catch(error => console.error(error));
  const listeners = [
    App.addListener('appStateChange', ({ isActive }) => window.dispatchEvent(new CustomEvent('workshop-app-state', { detail: isActive }))),
  ];
  if (android) listeners.push(App.addListener('backButton', () => window.dispatchEvent(new Event('workshop-back'))));
  for (const listener of listeners) {
    void listener.then(handle => {
      if (signal.aborted) return handle.remove();
      signal.addEventListener('abort', () => { void handle.remove(); }, { once: true });
    }).catch(error => console.error(error));
  }
}
