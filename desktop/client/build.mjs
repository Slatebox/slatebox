import { packager } from '@electron/packager'
import { execFileSync } from 'node:child_process'

const dirs = await packager({
  dir: '.', out: '../dist', name: 'Slatebox', overwrite: true,
  appBundleId: 'com.slatebox.desktop', icon: 'icon',
  ignore: [/\.test\.cjs$/, /build\.mjs$/, /package-lock\.json$/],
  extendInfo: {
    NSCameraUsageDescription: 'Share your camera in a Slatebox call.',
    NSMicrophoneUsageDescription: 'Speak in a Slatebox call or dictate a note.',
    NSScreenCaptureUsageDescription: 'Share the screen you select with your Slatebox call.',
  },
})
for (const dir of dirs) {
  if (process.platform === 'darwin') {
    // Local development only. An installer for distribution needs a Developer ID and notarization.
    execFileSync('codesign', ['--force', '--deep', '--sign', '-', dir + '/Slatebox.app'])
  }
  console.log(dir)
}
