// Install the same desktop preview as slatebox.com/apps. Only this command
// fetches or builds Electron. The source archive is git archive fceb96dbc desktop.
import { createHash } from 'node:crypto'
import { lstatSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join } from 'node:path'
import { EXIT, InstallError } from './errors.mjs'

const SOURCE = 'https://slatebox.com/assets/hubs/apps/slatebox-desktop-source-fceb96dbc.zip'
const SHA256 = 'a7ca3a990eaf730c964c0ba369b8956d8ce233ed7ecf5993c25551db2af16d47'
const fail = message => new InstallError(EXIT.PRECONDITION, message)
const stat = path => lstatSync(path, { throwIfNoEntry: false })

function locations(platform, env) {
  const home = (platform === 'win32' ? env.USERPROFILE : env.HOME) || homedir()
  if (!isAbsolute(home)) throw fail('The user home directory must be an absolute path.')
  if (platform === 'darwin') return {
    app: join(home, 'Applications', 'Slatebox.app'), binary: 'Contents/MacOS/Slatebox',
    resources: 'Contents/Resources',
  }
  if (platform === 'win32') return {
    app: join(env.LOCALAPPDATA || join(home, 'AppData', 'Local'), 'Programs', 'Slatebox'),
    binary: 'Slatebox.exe', resources: 'resources',
    shortcut: join(env.APPDATA || join(home, 'AppData', 'Roaming'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Slatebox.lnk'),
  }
  const data = isAbsolute(env.XDG_DATA_HOME || '') ? env.XDG_DATA_HOME : join(home, '.local', 'share')
  return {
    app: join(home, '.local', 'opt', 'slatebox'), binary: 'Slatebox', resources: 'resources',
    shortcut: join(data, 'applications', 'com.slatebox.desktop.desktop'),
  }
}

async function source(fetch) {
  const response = await fetch(SOURCE, { signal: AbortSignal.timeout(60_000) })
  if (!response.ok) throw fail(`Cannot download Slatebox Desktop (HTTP ${response.status}). Try again later.`)
  const data = Buffer.from(await response.arrayBuffer())
  if (createHash('sha256').update(data).digest('hex') !== SHA256) {
    throw fail('The desktop source did not match its published SHA-256. Nothing was extracted.')
  }
  return data
}

async function build(ctx, work, arch) {
  const zip = join(work, 'source.zip')
  ctx.out.step('desktop-source', 'start', 'Downloading and verifying the desktop source')
  writeFileSync(zip, await source(ctx.fetch), { flag: 'wx' })
  const windows = ctx.platform === 'win32'
  const client = join(work, 'desktop', 'client')
  const run = async (cmd, args, cwd) => {
    const result = await ctx.run(cmd, args, { cwd })
    if (result.code !== 0) throw fail(`Desktop build failed (${cmd}). ${result.stderr.trim().slice(-500)}`)
  }
  if (windows) await run('tar.exe', ['-xf', zip, '-C', work], work)
  else await run('unzip', ['-q', zip, '-d', work], work)
  ctx.out.step('desktop-build', 'start', 'Installing locked dependencies and packaging Electron. The first download may take a few minutes.')
  const args = ['ci', '--workspaces=false', '--include=dev', '--ignore-scripts', '--no-fund', '--no-audit']
  // No paths or user input pass through cmd.exe.
  if (windows) await run('cmd.exe', ['/d', '/s', '/c', 'npm.cmd', ...args], client)
  else await run('npm', args, client)
  await run(process.execPath, ['build.mjs', ctx.platform, arch], client)
  const dir = join(work, 'desktop', 'dist', `Slatebox-${ctx.platform}-${arch}`)
  return ctx.platform === 'darwin' ? join(dir, 'Slatebox.app') : dir
}

async function addShortcut(ctx, { app, binary, shortcut }) {
  if (!shortcut) return
  if (stat(shortcut)) {
    ctx.out.warn(`Left the existing shortcut unchanged: ${shortcut}`)
    return
  }
  const executable = join(app, binary)
  mkdirSync(dirname(shortcut), { recursive: true })
  if (ctx.platform === 'win32') {
    const script = "$s=(New-Object -ComObject WScript.Shell).CreateShortcut($env:SB_LINK); $s.TargetPath=$env:SB_EXE; $s.Save()"
    const result = await ctx.run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { env: { SB_EXE: executable, SB_LINK: shortcut } })
    if (result.code !== 0) throw Error('Start menu shortcut unavailable')
  } else {
    if (/[\r\n]/.test(executable)) throw Error('Unsupported launcher path')
    const escaped = executable.replace(/[\\$"`]/g, '\\$&').replaceAll('\\', '\\\\').replaceAll('%', '%%')
    writeFileSync(shortcut, `[Desktop Entry]\nType=Application\nName=Slatebox\nExec="${escaped}"\nTerminal=false\nCategories=Office;\n`, { flag: 'wx' })
  }
}

export async function installDesktop(ctx, positionals, packageApp = build) {
  const allowed = ['dry-run', 'yes', 'agent', 'json', 'debug']
  if (positionals.length !== 1 || Object.keys(ctx.cliFlags).some(key => !allowed.includes(key))) {
    throw new InstallError(EXIT.USAGE, 'Usage: slatebox install-desktop [--dry-run] [--json]')
  }
  const arch = ctx.arch || process.arch
  if (!['darwin', 'win32', 'linux'].includes(ctx.platform) || !['x64', 'arm64'].includes(arch)) {
    throw fail('Slatebox Desktop supports macOS, Windows and Linux on x64 or arm64.')
  }
  const dest = locations(ctx.platform, ctx.env)
  const { app, binary, resources, shortcut } = dest
  if (![app, shortcut].filter(Boolean).every(isAbsolute)) throw fail('The application paths must be absolute.')
  const ready = dir => stat(dir)?.isDirectory() && stat(join(dir, binary))?.isFile() && stat(join(dir, resources, 'app.asar'))?.isFile()
  const launch = ctx.platform === 'darwin' ? app : join(app, binary)
  const details = { app, launch, platform: ctx.platform, arch, source: SOURCE, sha256: SHA256 }
  if (ctx.flags['dry-run']) {
    ctx.out.say(`Slatebox Desktop preview for ${ctx.platform} ${arch}\nDestination: ${app}\nSource: ${SOURCE}\nBuild with Node.js, npm and Electron. No server will be installed.`)
    ctx.out.event({ event: 'plan', ...details })
    return
  }
  const exists = stat(app)
  if (exists && !ready(app)) throw fail(`Something else is already at ${app}. Move it aside first.`)
  if (!exists) {
    const parent = dirname(app)
    mkdirSync(parent, { recursive: true })
    // Stage on the same filesystem. A failed build never exposes a partial app.
    const work = mkdtempSync(join(parent, '.slatebox-build-'))
    try {
      const built = await packageApp(ctx, work, arch)
      if (!ready(built)) throw fail('The desktop build is incomplete. Nothing was installed.')
      if (stat(app)) throw fail(`Another install appeared at ${app}. Nothing was replaced.`)
      renameSync(built, app)
    } finally {
      rmSync(work, { recursive: true, force: true, maxRetries: 3 })
    }
    try { await addShortcut(ctx, dest) } catch (error) {
      ctx.out.warn(`Could not create the shortcut. Open ${launch} directly. ${error.message}`)
    }
  }
  ctx.out.say(`Slatebox Desktop ${exists ? 'already installed' : 'installed'}. Open ${launch}\nChoose Slatebox Cloud, your own server, or Run locally with Docker.`)
  ctx.out.event({ event: 'done', status: exists ? 'unchanged' : 'installed', ...details })
}
