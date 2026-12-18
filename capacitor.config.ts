import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.moha.tricktrack',
  appName: 'TrickTrack',
  webDir: 'dist',
  backgroundColor: '#a994ff',
  ios: {
    contentInset: 'never',
    backgroundColor: '#a994ff',
  },
};

export default config;
