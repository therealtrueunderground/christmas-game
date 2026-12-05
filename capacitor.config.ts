import type { CapacitorConfig } from '@capacitor/cli';

export default {
  appId: 'com.nutcracker.factory',
  appName: 'Nutcracker and the Gift Factory',
  webDir: 'dist',
  plugins: {
    SystemBars: { insetsHandling: 'disable' },
  },
} satisfies CapacitorConfig;
