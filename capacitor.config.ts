import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.arkioner.labancaencasa',
  appName: 'La Banca En Casa',
  webDir: 'dist',
  plugins: { LocalNotifications: { iconColor: '#FF8FA3' } },
}

export default config
