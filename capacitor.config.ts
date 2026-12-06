import type { CapacitorConfig } from '@capacitor/cli';

export default {
  appId: 'com.nutcracker.factory',
  appName: 'Nutcracker and the Gift Factory',
  webDir: 'dist',
  plugins: {
    SystemBars: { insetsHandling: 'disable' },
  },
  // The page never scrolls as a whole, so the web view should not bounce; plum avoids a white flash.
  ios: { backgroundColor: '#1d1426', scrollEnabled: false, allowsLinkPreview: false },
} satisfies CapacitorConfig;
