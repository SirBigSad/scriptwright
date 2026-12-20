import type { CapacitorConfig } from '@capacitor/cli';

// The Android shell. `webDir` is the folder `pnpm build` makes; `npx cap sync android` copies it in.
const config: CapacitorConfig = {
  appId: 'com.sirbigsad.scriptwright',
  appName: 'Scriptwright',
  webDir: 'dist',
  android: {
    // The old app's paper colour, shown for the moment before the page draws.
    backgroundColor: '#FAF7F0',
  },
};

export default config;
