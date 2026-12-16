// Run from a clean desktop checkout. Only --release contacts Apple's notary service.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { strict as assert } from 'node:assert'

const root = fileURLToPath(new URL('../', import.meta.url))
const client = join(root, 'client')
const mode = process.argv[2]
assert(['--release', '--rehearse'].includes(mode), 'Choose --rehearse or --release')
assert.equal(process.platform, 'darwin')
const release = mode === '--release'
const { version } = JSON.parse(readFileSync(join(client, 'package.json')))
assert.match(version, /^\d+\.\d+\.\d+$/)
const run = (exe, ...args) => execFileSync(exe, args, { cwd: client, stdio: 'inherit' })
const read = (exe, ...args) => execFileSync(exe, args, { cwd: client, encoding: 'utf8' }).trim()

if (release) {
  assert.equal(read('git', 'status', '--porcelain', '--', '..'), '', 'Commit desktop changes before signing')
  assert(process.env.SLATEBOX_MAC_IDENTITY && process.env.SLATEBOX_NOTARY_PROFILE,
    'Configure a Developer ID Application identity and notarytool Keychain profile first')
}
const dist = join(root, 'dist')
mkdirSync(dist, { recursive: true })
const out = mkdtempSync(join(dist, release ? 'release-' : 'rehearsal-'))
const checksums = []
let cask = readFileSync(join(root, 'homebrew/slatebox.rb.in'), 'utf8').replace('@VERSION@', version)
for (const arch of ['arm64', 'x64']) {
  run(process.execPath, 'build.mjs', 'darwin', arch, ...(release ? ['--distribution'] : []))
  const app = join(dist, release ? 'signed' : '', 'Slatebox-darwin-' + arch, 'Slatebox.app')
  const plist = join(app, 'Contents/Info.plist')
  const field = name => read('plutil', '-extract', name, 'raw', plist)
  assert.equal(field('CFBundleIdentifier'), 'com.slatebox.desktop')
  assert.equal(field('CFBundleShortVersionString'), version)
  assert.equal(field('LSMinimumSystemVersion'), '13.0', 'Review the minimum macOS version in the cask')
  assert.equal(read('lipo', '-archs', join(app, 'Contents/MacOS/Slatebox')), arch === 'x64' ? 'x86_64' : arch)
  run('codesign', '--verify', '--deep', '--strict', app)
  if (release) {
    run('xcrun', 'stapler', 'validate', app)
    run('spctl', '--assess', '--type', 'execute', '--verbose=2', app)
  }
  const filename = `Slatebox-${version}-mac-${arch}.zip`
  const zip = join(out, filename)
  run('ditto', '-c', '-k', '--sequesterRsrc', '--keepParent', app, zip)
  const hash = createHash('sha256').update(readFileSync(zip)).digest('hex')
  checksums.push(hash + '  ' + filename)
  cask = cask.replace('@' + arch.toUpperCase() + '@', hash)
}
if (!release) {
  // A rehearsal must never point at public assets or masquerade as a submission.
  const url = pathToFileURL(out).href + '/Slatebox-#{version}-mac-#{arch}.zip'
  cask = cask.replace(/^  url "https:.*$/m, () => '  url "' + url + '"')
  assert(cask.includes('url "file:'))
}
const folder = join(out, 'Casks/s')
mkdirSync(folder, { recursive: true })
writeFileSync(join(out, 'SHA256SUMS'), checksums.join('\n') + '\n')
writeFileSync(join(folder, 'slatebox.rb'), cask)
console.log(release ? 'Verified release candidate' : 'Local rehearsal only', out)
