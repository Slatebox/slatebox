// Source launcher. Only install the lockfile's development tools when needed.
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

if (Number(process.versions.node.split('.')[0]) < 24) {
  console.error('Install Node.js 24 or later with npm, then try again.')
  process.exit(1)
}

const cwd = fileURLToPath(new URL('./client/', import.meta.url))
const require = createRequire(new URL('./client/package.json', import.meta.url))
const digest = createHash('sha256').update(readFileSync(cwd + 'package-lock.json'))
  .update(process.platform + '-' + process.arch).digest('hex')
const stamp = cwd + 'node_modules/.desktop-lock'
function run(command, args) {
  const result = spawnSync(command, args, { cwd, stdio: 'inherit' })
  if (result.error) console.error(result.error.message)
  if (result.status !== 0) process.exit(result.status || 1)
}

if (!existsSync(stamp) || !existsSync(cwd + 'node_modules/electron/index.js') || readFileSync(stamp, 'utf8') !== digest) {
  console.log('Preparing Slatebox Desktop…')
  const args = ['ci', '--include=dev', '--workspaces=false', '--ignore-scripts', '--no-fund', '--no-audit']
  if (process.platform === 'win32') run(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', 'npm.cmd', ...args])
  else run('npm', args)
  writeFileSync(stamp, digest)
}

// Electron verifies the pinned binary on first download. Keep Chromium sandboxed.
run(require('electron'), process.argv[2] === '--version' ? ['--version'] : ['.'])
