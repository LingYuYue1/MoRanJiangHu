import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.mosejianghu.local',
  appName: '墨色江湖',
  webDir: 'dist',
  server: {
    url: 'https://mose-jianghu-local-20260613.pages.dev',
    cleartext: false
  }
};

export default config;
