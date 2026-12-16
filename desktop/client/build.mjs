import { packager } from '@electron/packager'
import { execFileSync } from 'node:child_process'
import { accessSync } from 'node:fs'
import { join } from 'node:path'

const [platform = process.platform, arch = process.arch] = process.argv.slice(2)
if (!['darwin', 'linux', 'win32'].includes(platform) || !['x64', 'arm64'].includes(arch)) {
  throw new Error('Expected a platform (darwin, linux, win32) and architecture (x64 or arm64).')
}
if (platform === 'darwin' && process.platform !== 'darwin') throw new Error('Build macOS apps on a Mac.')

const distribution = process.argv[4] === '--distribution'
const identity = process.env.SLATEBOX_MAC_IDENTITY
const keychainProfile = process.env.SLATEBOX_NOTARY_PROFILE
if (distribution) {
  if (platform !== 'darwin' || !identity?.startsWith('Developer ID Application: ') || !keychainProfile) {
    throw new Error('Distribution requires macOS, SLATEBOX_MAC_IDENTITY and SLATEBOX_NOTARY_PROFILE.')
  }
  const identities = execFileSync('security', ['find-identity', '-v', '-p', 'codesigning'], { encoding: 'utf8' })
  if (!identities.includes(`"${identity}"`)) throw new Error('Developer ID Application identity unavailable.')
}

const dirs = await packager({
  platform, arch, dir: '.', out: distribution ? '../dist/signed' : '../dist', name: 'Slatebox', overwrite: true,
  ...(distribution ? {
    osxSign: { identity, continueOnError: false },
    osxNotarize: { keychainProfile },
  } : {}),
  appBundleId: 'com.slatebox.desktop', icon: 'icon',
  ignore: [/\.test\.cjs$/, /build\.mjs$/, /package-lock\.json$/],
  extendInfo: {
    NSCameraUsageDescription: 'Share your camera in a Slatebox call.',
    NSMicrophoneUsageDescription: 'Speak in a Slatebox call or dictate a note.',
    NSScreenCaptureUsageDescription: 'Share the screen you select with your Slatebox call.',
  },
})
for (const dir of dirs) {
  if (platform === 'darwin' && !distribution) {
    // Local development only. An installer for distribution needs a Developer ID and notarization.
    execFileSync('codesign', ['--force', '--deep', '--sign', '-', dir + '/Slatebox.app'])
  }
  const app = platform === 'darwin' ? join(dir, 'Slatebox.app', 'Contents') : dir
  const binary = platform === 'darwin' ? 'MacOS/Slatebox' : platform === 'win32' ? 'Slatebox.exe' : 'Slatebox'
  accessSync(join(app, binary))
  accessSync(join(app, platform === 'darwin' ? 'Resources' : 'resources', 'app.asar'))
  console.log(dir)
}
