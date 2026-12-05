import type { CapacitorConfig } from '@capacitor/cli';

export default {
  appId: 'com.nutcracker.factory',
  appName: 'Щелкунчик и фабрика подарков',
  webDir: 'dist',
  plugins: {
    SystemBars: { insetsHandling: 'disable' },
  },
} satisfies CapacitorConfig;
