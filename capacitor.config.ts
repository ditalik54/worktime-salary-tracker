import type { CapacitorConfig } from '@capacitor/cli'

// Android app: the offline build (VITE_OFFLINE=1) with the database on the phone.
const config: CapacitorConfig = {
  appId: 'com.worktime.tracker',
  appName: 'WorkTime',
  webDir: 'dist-android',
  android: {
    backgroundColor: '#101412',
  },
}

export default config
