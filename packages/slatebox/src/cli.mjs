// `slatebox`: the one Slatebox command. It installs and runs your own Slatebox (with a free team
// address, your own domain, or this computer only), and runs agent scripts against any Slatebox
// (exec, describe and the MCP server, from the slatebox-mcp package, in this same process).
// main() takes its streams and environment as arguments and returns the exit code, so tests run
// it in process.
import { existsSync, readdirSync, readFileSync, rmdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { AGENT_PROMPT } from './agent-prompt.mjs'
import { aiEnv, aiTestScript, normalizeProvider } from './ai/settings-adapter.mjs'
import { ANSWER_FLAGS, collect, flagsFromEnv, parseProviderSpec, resolveAnswers } from './answers.mjs'
import { CREDENTIALS_FILE, readCredentials, teamHost } from './cloud.mjs'
import { EXIT, InstallError } from './errors.mjs'
import { interview } from './interview.mjs'
import { Output } from './output.mjs'
import { DEFAULT_IMAGE, DEFAULT_REPOSITORY, isTag } from './image.mjs'
import { formatPlan } from './plan.mjs'
import { createPrompt } from './prompt.mjs'
import { installDir, listRecords, readRecord, slateboxHome, writeRecord } from './record.mjs'
import { makeRunner } from './runner.mjs'
import { Redactor } from './secrets.mjs'
import { finishRename, releaseTeamAddress, renameTeamAddress, rotateTeamAddress, teamStatus } from './targets/address.mjs'
import { applyDocker, syncServerRecord, backupDocker, defaultLocalPort, freeGb, machineCheck, preflightTarget, execNode, LOG_SERVICES, logsDocker, readSecretDocker, restoreDocker, setupLinkDocker, statusDocker, uninstallDocker } from './targets/docker.mjs'
import { exportFiles } from './targets/export.mjs'
import { applyK8s, backupK8s, execNodeK8s, preflightCluster, readSecretK8s, restoreK8s, setupLinkK8s, statusK8s, uninstallK8s } from './targets/k8s.mjs'
import { setupLines } from './setup-link.mjs'
import { offersFirstAdmin, plainFirstAdmin, richFirstAdmin } from './admin-setup.mjs'
import { resolveUi } from './ui/mode.mjs'
import { exportTeamFile, importTeamFile, inviteMovedPeople, moveTeam } from './move.mjs'
import { parse as parseYaml } from './yaml.mjs'
import { UPDATES_USAGE, ensureUpdater, updatesCommand, withRecordLock } from './updater/commands.mjs'
import { PHONES_USAGE, phoneLines, phonesCommand } from './phones.mjs'
import { TUNNEL_USAGE, addressChange, tunnelCommand } from './tunnel.mjs'
import { hostnameCommand, offerHostname } from './hostname.mjs'
import { REGISTER_USAGE, readRegistration, refreshAfterUpgrade, registerCommand, registrationChoice, registrationStep } from './register.mjs'
import { runAs, setRunAs } from './invocation.mjs'
import { explains, failureReason, nextLines, NEXT_STEPS, helpLink } from './failure.mjs'
import { flushPings, planLine, sendPing, slateboxVersionOf, telemetryChoice, installIdFor, previewInstallId, TELEMETRY_LINE } from './telemetry.mjs'

const PKG = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))

// Every word `slatebox` takes. An unknown word is exit 2 with a suggestion; nothing is fetched or
// run for it.
export const COMMANDS = Object.freeze([
  { name: 'install', usage: 'install [--team-address <name> | --domain <host> | --local] [target]', summary: 'install, or change, your own Slatebox (safe to run again)' },
  { name: 'install-desktop', usage: 'install-desktop [--dry-run]', summary: 'build and install the Slatebox Desktop preview for this user' },
  { name: 'status', usage: 'status [--json]', summary: 'health, address, tunnel, setup, version, AI and SSO, last backup' },
  { name: 'setup-link', usage: 'setup-link', summary: 'a new one-time link that creates the first admin (ends the last one)' },
  { name: 'logs', usage: 'logs [-f] [--service app|relay|mongo|proxy|tunnel|sso] [--since 10m]', summary: 'the container\'s log' },
  { name: 'upgrade', usage: 'upgrade [--to <image>]', summary: 'back up, upgrade, check health, roll back on failure' },
  { name: 'updates', usage: UPDATES_USAGE, summary: 'automatic updates from GitHub releases (when: Admin › Updates)' },
  { name: 'rename', usage: 'rename <new-name>', summary: 'move the team address to https://<new-name>.slatebox.team' },
  { name: 'address', usage: 'address [release | rotate]', summary: 'the team address: show it, give it back, or get a new tunnel token' },
  { name: 'tunnel', usage: TUNNEL_USAGE, summary: 'your own Cloudflare Tunnel: its state, a new connector token, or off (this computer only)' },
  { name: 'phones', usage: PHONES_USAGE, summary: 'the Slatebox phone app on this install: turn it on or off, show its QR code' },
  { name: 'uninstall', usage: 'uninstall [--keep-address] [--delete-data --confirm <name>]', summary: 'stop and remove (alias: remove); data is kept unless you say otherwise' },
  { name: 'backup', usage: 'backup [--to <dir>]', summary: 'a complete backup now' },
  { name: 'restore', usage: 'restore <file.gz>', summary: 'replace everything with a backup' },
  { name: 'ai', usage: 'ai list | add "<spec>" | remove <id> | use <id> | off | test [id]', summary: 'agent providers for this install' },
  { name: 'migrate', usage: 'migrate --to cloud | --from cloud [--invite|--no-invite] [--keep-archive|--delete-archive] | migrate invite <move id> --to cloud|<url>', summary: 'move your team between your own Slatebox and Slatebox Cloud' },
  { name: 'import', usage: 'import --from cloud | <file> [--to cloud|<url>]', summary: 'bring a team in (from Slatebox Cloud, or a team export file)' },
  { name: 'export', usage: 'export [--from cloud|<url>] [--out <file>]', summary: 'a team export file: slates, people, files and settings' },
  { name: 'secrets', usage: 'secrets path | reveal <NAME>', summary: 'where secrets are kept; reveal prints one to a terminal' },
  { name: 'hostname', usage: 'hostname [--off] [--name <install>]', summary: 'offer to share the public hostname privately with Slatebox, or remove the report' },
  { name: 'register', usage: REGISTER_USAGE, summary: 'optional: register this install with Slatebox, or remove the registration' },
  { name: 'installs', usage: 'installs', summary: 'the installs this computer made' },
  { name: 'plan', usage: 'plan [install flags]', summary: 'print the plan only; changes nothing' },
  { name: 'agent-prompt', usage: 'agent-prompt', summary: 'instructions for a coding agent to install it for you' },
  { name: 'exec', usage: 'exec <file> | - | -e <code> [--preview] [--remote]', summary: 'run an agent script against your Slatebox (SLATEBOX_API_TOKEN)' },
  { name: 'describe', usage: 'describe [query] [--method <name>]', summary: 'the methods an exec script can call' },
  { name: 'mcp', usage: 'mcp [--http --port <n>]', summary: 'start the MCP server (the same as slatebox-mcp)' },
  { name: 'course', usage: 'course start "<topic>" | answer | check | preview | publish ...', summary: 'build and publish a public course by conversation (slatebox course --help)' },
  { name: 'help', usage: 'help', summary: 'this text' },
])
const ALIASES = Object.freeze({ remove: 'uninstall', update: 'updates' })
const SLATE_COMMANDS = new Set(['exec', 'describe', 'mcp', 'course'])
const COMMAND_NAMES = new Set(COMMANDS.map(command => command.name))

const commandList = () => COMMANDS.map(({ usage, summary }) => {
  const left = `  ${runAs()} ${usage}`
  return left.length < 40 ? `${left.padEnd(41)}${summary}` : `${left}\n${' '.repeat(41)}${summary}`
}).join('\n')

export const HELP = `slatebox ${PKG.version}: run your own Slatebox, and work with any Slatebox from a script.

  npx slatebox install                   asks where your team opens it (a free team address at
                                         https://<name>.slatebox.team, your own domain, or this
                                         computer only), shows a plan, installs
  npx slatebox install --team-address acme --yes      the same without questions: anything not
                                         given takes its default (this computer, no admin email,
                                         AI off: add a model later with slatebox ai add, no SSO,
                                         daily backups, size small, no mail). You still approve one
                                         code in your browser to claim the address (opened for you
                                         at a terminal)
  npx slatebox install --domain boards.example.com    your own domain (Caddy HTTPS, or --url and your proxy)
  npx slatebox --dry-run                 the questions and the plan only; nothing changes
  npx slatebox agent-prompt              instructions for a coding agent to do it for you

Commands:
${commandList()}

Install flags (each also SLATEBOX_INSTALL_<NAME> in the environment; flags win,
then --answers, then the environment. Consent never comes from the environment:
--yes, --install-docker and --new-encryption-key are typed each time):
  --team-address <name>   claim https://<name>.slatebox.team (3-32 characters: a-z, 0-9, hyphens)
  --local                 this computer only (http://localhost), no team address
  --cloudflare-tunnel <host>   your own Cloudflare Tunnel at https://<host> (your account and domain;
                          no open ports; HTTPS ends at Cloudflare, your data stays on your server), with
                          its connector token from --cloudflare-tunnel-token-file <path> or
                          --cloudflare-tunnel-token-env <NAME> (or typed hidden at a terminal), or made
                          for you with a scoped API token: --cloudflare-api-token-env <NAME> |
                          --cloudflare-api-token-file <path> (Cloudflare Tunnel: Edit, DNS: Edit on the
                          zone; used once, never saved)
  --confirm-address-change     move an existing install to another address (with --yes; see the plan)
  --name <id>             several installs can live side by side (default slatebox)
  --answers <file>        YAML or JSON answers (see agent-prompt); never holds secrets
  --target local|ssh|k8s|export     --host user@host  --ssh-port N  --identity <key>
  --ssh-option <opt>      passed to ssh -o (repeatable)  --install-docker  (only with consent)
  --domain <name>         HTTPS with automatic certificates   --url <address>   --port <n>
  --listen <ip>           this computer only: 127.0.0.1 (default) or 0.0.0.0 for every interface
  --admin-email <email>
  --ai none | --ai-provider "kind=<openai|anthropic|deepinfra|openrouter|groq|together|mistral|ollama|lmstudio|openai-compatible>,model=<m>,url=<endpoint>,key=env:<VAR>"
                          (repeat for several, then --ai-default <id>; there is no default provider:
                          without --yes it is asked, or exit 3 with nobody to ask; with --yes and
                          no AI answer, AI is off: add a model later with slatebox ai add)
  --sso  --sso-only  --sso-admin open|closed
                          (on a team address Keycloak's admin console is closed; --sso-admin open
                          --sso-admin-public opens it on the internet on purpose)
  --mobile on|off         the Slatebox phone app (needs an https address with a public name; on by
                          default for a team address; elsewhere an admin turns it on in Admin › Phones)
  --signup invite|open    who can create an account (invite by default on a team address)
  --backups default|<dir>|s3://bucket/prefix|off  --backup-schedule "0 3 * * *"  --backup-keep 14
  --size small|team|large   --mail-url-from env:<VAR>  --mail-from "Slatebox <b@example.com>"
  --k8s-context <ctx> --namespace <ns> --route none|ingress|gateway --ingress-class <c>
  --gateway-ref <ns/name> --tls-issuer ClusterIssuer/<name> --storage-class <sc>
  --format compose|manifests|helm --out <dir>          (target export)
  --image <ref> --image-archive <file.tar>             (a local build instead of the public image)

Registration (optional; never from the environment or an answers file). At the end, a person at
the terminal is asked once for an email and a company; Enter skips, and skipping is the default.
With --yes, --json, an agent, or nobody to ask, nothing is asked and nothing is sent.
  --register <email>      register: sends the email, --register-company, the installer version,
                          how it was installed, this computer's OS and processor type, the
                          install size and a random install id, once (again at slatebox upgrade)
  --register-company <name>   --no-register (skip, and do not ask)
  The server never sends it again. Remove it: slatebox register --off, or Admin › Registration.

Private hostname report (optional, off by default). A separate prompt offers to share
  just a public HTTPS hostname with Slatebox admins for internal adoption statistics.
  Expires after 180 days. Remove it from this computer with slatebox hostname --off.
  No automatic sharing on upgrade. No hostname is included in registration or install counts.

Install count (anonymous, on by default): ${TELEMETRY_LINE}
  It sends when an install's plan is shown, when it starts, finishes (ok, or the step that
  failed) or is upgraded: the
  Slatebox and installer versions, npx, this computer's OS and processor type, and a random id
  made here. The server sends the same once a week, with its count of people as a range. No
  email, host name or address. Off: --no-telemetry, SLATEBOX_TELEMETRY=0 or DO_NOT_TRACK=1 (the
  server too), or Admin › Registration on the server. --telemetry turns it back on.

  --new-encryption-key    replace a lost SLATEBOX_KEY_ENCRYPTION_KEY over existing data
                          (keys people saved become unreadable; refused without it)

Moving a team (slatebox migrate --to cloud | --from cloud, import, export): your own server's
address is --from/--to <url>, SLATEBOX_BASE_URL, or the install made here (--name); its access
token is SLATEBOX_API_TOKEN (asked for at a terminal). Slatebox Cloud signs you in with a code in
your browser (it asks to "move your team"), or takes SLATEBOX_CLOUD_TOKEN. Nothing is visible on
the other side until you confirm. Then you are asked once to send invitations to the other members
(yes by default; --invite / --no-invite answer ahead; a script sends none without --invite; later:
slatebox migrate invite <move id> --to cloud|<url>), and whether to delete the archive from this
computer (no by default; --delete-archive, --keep-archive). --replace-waiting discards a move
already waiting.

Team addresses: the sign-in is a code you approve in your browser (Slatebox Cloud), every time
a name is claimed, moved or reconnected. SLATEBOX_CLOUD_URL or --cloud-url points at another
Slatebox Cloud. The install credential stays in
~/.slatebox/installs/<name>/credentials.json (mode 0600).

Global: --yes (after a person approved the plan; asks nothing, takes the defaults for what is
        not given; answers with no default, such as --host or a server's --admin-email, are
        still exit 3)  --json (NDJSON events on stdout)
        --agent auto|yes|no  --debug  --health-timeout <seconds> (default 600)
        --plain (line-by-line questions instead of the wizard; for screen readers and
        simple terminals; also SLATEBOX_PLAIN=1, TERM=dumb, CI, or under 60 columns)
        --qr (with --plain: a QR code beside a link to open on another device, as the
        wizard shows when no browser can open here, such as over SSH)

Exit codes: 0 done or nothing to change; 2 bad flags or answers; 3 an answer or a
confirmation is needed and nobody can be asked; 4 a precondition failed;
5 the change failed and was rolled back; 6 the rollback failed too (commands
attached); 7 cancelled. (exec has its own: slatebox exec --help.)
`

// Agents that announce themselves in the environment.
const AGENT_ENV = ['AI_AGENT', 'CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT', 'CODEX_SANDBOX', 'CODEX_CI', 'GEMINI_CLI', 'CURSOR_AGENT', 'CLINE_ACTIVE', 'AIDER_MODEL', 'OPENCODE']

export function detectAgent(env) {
  return AGENT_ENV.some(name => env[name] && env[name] !== '0' && env[name] !== 'false')
}

export function parseFlags(argv) {
  const options = {
    help: { type: 'boolean', short: 'h' }, version: { type: 'boolean' },
    yes: { type: 'boolean', short: 'y' }, json: { type: 'boolean' }, agent: { type: 'string' }, debug: { type: 'boolean' },
    answers: { type: 'string' }, home: { type: 'string' }, 'image-archive': { type: 'string' }, 'health-timeout': { type: 'string' },
    'dry-run': { type: 'boolean' }, 'show-secrets': { type: 'boolean' }, 'delete-data': { type: 'boolean' }, confirm: { type: 'string' },
    to: { type: 'string' }, 'force-stdout': { type: 'boolean' }, 'new-encryption-key': { type: 'boolean' },
    'cloud-url': { type: 'string' }, 'keep-address': { type: 'boolean' }, follow: { type: 'boolean', short: 'f' },
    service: { type: 'string' }, since: { type: 'string' },
    from: { type: 'string' }, out: { type: 'string' }, invite: { type: 'boolean' }, 'keep-archive': { type: 'boolean' },
    passphrase: { type: 'string' }, plain: { type: 'boolean' }, qr: { type: 'boolean' }, 'replace-waiting': { type: 'boolean' }, 'delete-archive': { type: 'boolean' }, email: { type: 'string' },
    'auto-updates': { type: 'boolean' }, 'feed-url': { type: 'string' },
    // Consent to move an existing install to another address (typed each time, never from the environment).
    'confirm-address-change': { type: 'boolean' },
    // Registration: typed on the command line only (never SLATEBOX_INSTALL_*, never --answers).
    register: { type: 'string' }, 'register-company': { type: 'string' }, off: { type: 'boolean' },
  }
  for (const [flag, type] of Object.entries(ANSWER_FLAGS)) {
    options[flag] = type === 'multiple' ? { type: 'string', multiple: true } : { type }
  }
  // --no-register is a switch of its own: parseArgs negates only booleans, and register takes an
  // email. It is taken out before parsing (up to a lone --) and given back as noRegister.
  const end = argv.indexOf('--')
  const before = end === -1 ? argv : argv.slice(0, end)
  const noRegister = before.includes('--no-register')
  const args = noRegister ? [...before.filter(arg => arg !== '--no-register'), ...(end === -1 ? [] : argv.slice(end))] : argv
  const parsed = parseArgs({ args, options, allowPositionals: true, allowNegative: true, strict: true })
  if (noRegister) parsed.values.noRegister = true
  return parsed
}

/** The closest command to a mistyped word, for "did you mean". */
export function suggest(word) {
  const distance = (a, b) => {
    const row = Array.from({ length: b.length + 1 }, (_, i) => i)
    for (let i = 1; i <= a.length; i++) {
      let previous = row[0]
      row[0] = i
      for (let j = 1; j <= b.length; j++) {
        const current = row[j]
        row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1))
        previous = current
      }
    }
    return row[b.length]
  }
  const names = [...COMMAND_NAMES, ...Object.keys(ALIASES)]
  const best = names.map(name => ({ name, d: distance(word.toLowerCase(), name) })).sort((a, b) => a.d - b.d)[0]
  return best && best.d <= Math.max(1, Math.floor(word.length / 3)) ? best.name : null
}

// exec, describe, course and mcp are slatebox-mcp's, a dependency of this package, run in this process.
async function slateCommand(argv, io) {
  let commands
  try {
    commands = argv[0] === 'mcp' ? await import('slatebox-mcp/mcp') : await import('slatebox-mcp/commands')
  } catch (error) {
    io.stderr.write(`slatebox ${argv[0]} needs the slatebox-mcp package next to this one, and it could not be loaded (${error.code || error.message}). Reinstall: npm i -g slatebox\n`)
    return EXIT.PRECONDITION
  }
  if (argv[0] === 'mcp') {
    if (argv.includes('--help') || argv.includes('-h')) {
      io.stdout.write(commands.mcpHelp ? commands.mcpHelp('slatebox mcp') : 'Usage: slatebox mcp [--base-url ORIGIN] [--typed-tools on|off] [--http [--port N]]\nThe same as slatebox-mcp: SLATEBOX_API_TOKEN is your personal access token.\n')
      return 0
    }
    try {
      await commands.startMcp(argv.slice(1), { env: io.env, stderr: io.stderr })
      return 0
    } catch (error) {
      io.stderr.write(`Slatebox MCP could not start: ${error.message}\n`)
      return error.name === 'UsageError' || error.constructor?.name === 'UsageError' ? EXIT.USAGE : 1
    }
  }
  return commands.run(argv, { env: io.env, stdin: io.stdin, stdout: io.stdout, stderr: io.stderr, name: 'slatebox' })
}

/** Plain `slatebox`: the commands, and at a terminal an offer to install. Never installs unasked. */
async function bare(io) {
  const tty = Boolean(io.stdin.isTTY && io.stderr.isTTY) && !detectAgent(io.env)
  const text = `slatebox ${PKG.version}: one container with the app, live editing and the database.\n\nCommands:\n${commandList()}\n\nMore: ${runAs()} help\n`
  if (!tty) {
    io.stdout.write(text)
    return 0
  }
  io.stderr.write(`${text}\n`)
  const prompt = createPrompt({ input: io.stdin, output: io.stderr })
  let yes
  try { yes = await prompt.confirm('Install Slatebox on this computer?', { default: true }) } catch { yes = false } finally { prompt.close() }
  if (!yes) {
    io.stderr.write('Nothing was changed. When you are ready: npx slatebox install\n')
    return 0
  }
  return main(['install'], io)
}

function readAnswersFile(path) {
  if (!path) return undefined
  let text
  try { text = readFileSync(path, 'utf8') } catch (error) { throw new InstallError(EXIT.USAGE, `Cannot read the answers file ${path}: ${error.code || error.message}`) }
  try {
    const parsed = parseYaml(text)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('it is not a map of answers')
    if (parsed.version !== undefined && parsed.version !== 1) throw new Error(`version ${parsed.version} is not supported (this installer reads version 1)`)
    return parsed
  } catch (error) {
    throw new InstallError(EXIT.USAGE, `The answers file ${path} is not valid: ${error.message}`)
  }
}

/**
 * @param {string[]} argv arguments after "slatebox"
 * @param {{env?: object, stdin?: any, stdout?: any, stderr?: any, run?: Function, fetch?: Function}} io
 * @returns {Promise<number>} exit code
 */
export async function main(argv, io = {}) {
  io = { env: process.env, stdin: process.stdin, stdout: process.stdout, stderr: process.stderr, ...io }
  io.platform ??= process.platform
  io.cwd ??= process.cwd()
  // Every command printed for the person to run next is said the way they ran this one
  // (`npx slatebox status` after `npx slatebox install`): src/invocation.mjs.
  setRunAs(io.env, io.runAsPaths)
  if (!argv.length) return bare(io)
  if (ALIASES[argv[0]]) argv = [ALIASES[argv[0]], ...argv.slice(1)]
  const [command] = argv
  if (SLATE_COMMANDS.has(command)) return slateCommand(argv, io)
  if (command && !command.startsWith('-') && !COMMAND_NAMES.has(command)) {
    const near = suggest(command)
    const message = `Unknown command ${command}.${near ? ` Did you mean ${runAs()} ${near}?` : ''} See ${runAs()} help.`
    io.stderr.write(`${message}\n`)
    if (argv.includes('--json')) io.stdout.write(JSON.stringify({ event: 'error', id: 'usage', status: 'failed', exitCode: EXIT.USAGE, message, ...(near ? { suggestion: near } : {}) }) + '\n')
    return EXIT.USAGE
  }
  let parsed
  try {
    parsed = parseFlags(argv)
  } catch (error) {
    io.stderr.write(`${error.message}\nSee ${runAs()} --help.\n`)
    if (argv.includes('--json')) io.stdout.write(JSON.stringify({ event: 'error', id: 'usage', status: 'failed', exitCode: EXIT.USAGE, message: error.message }) + '\n')
    return EXIT.USAGE
  }
  const envFlags = flagsFromEnv(io.env)
  const flags = { ...envFlags, ...parsed.values }
  const positionals = parsed.positionals
  if (flags.version) { io.stdout.write(`${PKG.version}\n`); return 0 }
  if (flags.help || positionals[0] === 'help') { io.stdout.write(HELP); return 0 }
  // Flags with no command (`npx slatebox --dry-run`, `--answers x --yes`) are the install.
  if (!positionals.length) positionals.unshift('install')

  const agentMode = flags.agent === 'yes' || (flags.agent !== 'no' && detectAgent(io.env))
  const tty = Boolean(io.stdin.isTTY && io.stderr.isTTY)
  const interactive = tty && !agentMode
  const json = flags.json ?? agentMode
  const redactor = new Redactor()
  const out = new Output({ stdout: io.stdout, stderr: io.stderr, json, debug: Boolean(flags.debug), redactor })
  const ctx = {
    env: io.env, stdin: io.stdin, stdout: io.stdout, stderr: io.stderr, flags, version: PKG.version,
    home: slateboxHome(io.env, flags.home), redactor, out, run: io.run || makeRunner(out), fetch: io.fetch || globalThis.fetch,
    interactive, tty, agentMode, json, yes: Boolean(flags.yes), healthTimeout: Number(flags['health-timeout'] || 600),
    cliFlags: parsed.values, argv, platform: io.platform, arch: io.arch, cwd: io.cwd, registrationExec: io.registrationExec,
    openBrowser: io.openBrowser, inContainer: io.inContainer, sleep: io.sleep, deviceLabel: io.deviceLabel, spawn: io.spawn,
    teamHealthAttempts: io.teamHealthAttempts, teamHealthDelay: io.teamHealthDelay,
    uid: io.uid, schedulerTimeout: io.schedulerTimeout, statfs: io.statfs, localPort: io.localPort, portFree: io.portFree, healthPoll: io.healthPoll, adminPoll: io.adminPoll,
    pullOptions: io.pullOptions,
  }
  // The anonymous install count (telemetry.mjs): worked out again once the answers are known.
  ctx.fromNpm = io.fromNpm
  ctx.telemetryTimeout = io.telemetryTimeout
  ctx.telemetryFlush = io.telemetryFlush
  ctx.telemetry = telemetryChoice(ctx)
  // The wizard in the terminal is for the install (and its plan); every other command, and every
  // run that is not rich (src/ui/mode.mjs), keeps the plain line prompts.
  if (interactive && ['install', 'plan'].includes(positionals[0]) && !ctx.yes) {
    const ui = await resolveUi({ json, agentMode, yes: ctx.yes, flags }, io.env, { stdin: io.stdin, stderr: io.stderr }, { platform: io.platform, debug: text => out.debug(text) })
    if (ui.mode === 'rich') useRich(ctx, io, ui)
  }
  if (interactive && !ctx.prompt) ctx.prompt = createPrompt({ input: io.stdin, output: io.stderr })

  ctx.emitPlan = plan => {
    // Moving an existing install to another address: what stops working, said in every plan.
    if (ctx.addressChange && plan.action !== 'claim' && !plan.warnings.includes(ctx.addressChange.warning)) plan.warnings.push(ctx.addressChange.warning)
    // The install count, said in one line before anything is sent (telemetry.mjs). An export says it
    // too: the installer sends nothing for it, but the server its files start sends the weekly ping.
    if (['install', 'change', 'upgrade', 'export'].includes(plan.action)) {
      const line = planLine(ctx.telemetry)
      if (line) plan.telemetry = line
    }
    out.event({ event: 'plan', ...plan })
    // The plan of an install is on screen (once a run; never for a plan only run): install_previewed, so the count can
    // say how many looked at a plan and stopped. Its id is kept only if the plan is approved (ctx.confirm).
    if (countsAsInstall(plan) && !ctx.telemetryPreviewed) {
      ctx.telemetryPreviewed = true
      ctx.telemetryPreviewId = previewInstallId(ctx.home, plan.name)
      sendPing(ctx, { event: 'install_previewed', version: slateboxVersionOf(plan.image?.ref || ctx.answers?.image), installId: ctx.telemetryPreviewId })
    }
    if (ctx.rich) {
      // The wizard shows the plan as its review (ctx.confirm); a plan only run shows it all here.
      // (A plan only run has no review to press d in: no hint, and every file and command follows.)
      ctx.lastPlan = plan
      ctx.prompt.planBox(plan, ctx.answers, { footer: !ctx.planOnly })
      if (ctx.planOnly) ctx.prompt.details(formatPlan(plan))
      return
    }
    const text = formatPlan(plan)
    if (json) io.stderr.write(redactor.redact(text) + '\n')
    else out.say(`\n${text}\n`)
  }
  // An install's plan the install count follows (slatebox install, not a plan only run, not an export)
  const countsAsInstall = plan => Boolean(ctx.telemetry?.on && ctx.command === 'install' && !ctx.planOnly && ['install', 'change'].includes(plan.action) && plan.target !== 'export')
  ctx.confirm = async plan => {
    await approve(plan)
    // The plan is approved: an install starts (once, and only for slatebox install).
    if (countsAsInstall(plan) && !ctx.telemetryStarted) {
      ctx.telemetryStarted = true
      ctx.telemetryInstallId = installIdFor(ctx.home, plan.name, ctx.telemetryPreviewId)
      ctx.telemetryVersion = slateboxVersionOf(plan.image?.ref || ctx.answers?.image)
      sendPing(ctx, { event: 'install_started', version: ctx.telemetryVersion, installId: ctx.telemetryInstallId })
    }
  }
  const approve = async plan => {
    if (ctx.yes) return
    if (ctx.rich) {
      const local = plan.target === 'local' || plan.target === 'export'
      // "Change a section…" only while nothing has happened: not at a second review (the k8s team
      // address is claimed between its two reviews), where it would undo nothing.
      await ctx.prompt.review(plan, ctx.answers, { defaultAction: local ? 'install' : 'cancel', revisable: Boolean(ctx.interviewed) && !ctx.applying, details: formatPlan(plan) })
      ctx.applying = true
      return
    }
    if (ctx.interactive) {
      const local = plan.target === 'local' || plan.target === 'export'
      if (await ctx.prompt.confirm('Apply this plan?', { default: local })) return
      throw new InstallError(EXIT.CANCELLED, 'Cancelled; nothing was changed.')
    }
    throw new InstallError(EXIT.NEEDS_INPUT, 'This plan needs a yes. Show it to the person; once they agree, run the same command with --yes.', { needsConfirmation: true })
  }

  try {
    const result = await dispatch(ctx, positionals, flags)
    ctx.prompt?.close()
    await flushPings(ctx)
    return result ?? 0
  } catch (error) {
    await telemetryFailed(ctx, error)
    if (ctx.rich && error instanceof InstallError) {
      // The wizard closes with the message, then what to do and where to read more.
      const reason = explains(error, ctx.command) ? failureReason(error) : null
      ctx.prompt.fatal(reason ? Object.assign(Object.create(error), { message: `${error.message}\n${nextLines(reason).map(line => line.trim()).join('\n')}`, exitCode: error.exitCode }) : error)
    }
    ctx.prompt?.close()
    if (ctx.rich && error instanceof InstallError) {
      out.event({ event: 'error', id: 'rich', status: 'failed', exitCode: error.exitCode, message: error.message })
      return error.exitCode
    }
    if (!(error instanceof InstallError)) {
      out.event({ event: 'error', id: 'internal', status: 'failed', exitCode: 1, message: error.message })
      io.stderr.write(redactor.redact(`✗ ${error.message}\n${flags.debug ? `${error.stack}\n` : ''}`))
      if (['install', 'upgrade'].includes(ctx.command)) io.stderr.write(`${nextLines(failureReason(error)).join('\n')}\n`)
      return 1
    }
    const name = Object.entries(EXIT).find(([, code]) => code === error.exitCode)?.[0]?.toLowerCase().replace(/_/g, '-') || 'error'
    const reason = explains(error, ctx.command) ? failureReason(error) : null
    out.event({ event: 'error', id: name, status: 'failed', exitCode: error.exitCode, message: error.message, ...error.details, ...(reason ? { reason, next: NEXT_STEPS[reason], help: helpLink(reason) } : {}) })
    io.stderr.write(redactor.redact(`${error.exitCode === EXIT.NEEDS_INPUT ? '?' : '✗'} ${error.message}\n`))
    if (reason) io.stderr.write(redactor.redact(`${nextLines(reason).join('\n')}\n`))
    if (error.details?.missing?.length && !json) {
      for (const item of error.details.missing) io.stderr.write(`  - ${item.field}: ${item.question}${item.flag ? `  (${item.flag})` : ''}\n`)
    }
    if (error.details?.fields?.length && !json) {
      for (const item of error.details.fields) io.stderr.write(`  - ${item.field}: ${item.message}\n`)
    }
    return error.exitCode
  }
}

function requireRecord(ctx, flags) {
  const name = flags.name || 'slatebox'
  const record = readRecord(ctx.home, name)
  if (!record) {
    const known = listRecords(ctx.home).map(item => item.name)
    throw new InstallError(EXIT.PRECONDITION, `There is no install named "${name}" made from this computer.${known.length ? ` Installs here: ${known.join(', ')} (use --name).` : ` Run ${runAs()} install first.`}`)
  }
  return record
}

/**
 * The image an upgrade goes to: --to, else this package's release image for an
 * install of the public image, else the install's own tag fetched again (a
 * private registry stays a private registry).
 */
function upgradeImage(record, flags) {
  if (flags.to || flags.image) return flags.to || flags.image
  const current = record.imageRef || record.image
  if (!current || current.startsWith(`${DEFAULT_REPOSITORY}:`) || current.startsWith(`${DEFAULT_REPOSITORY}@`)) return DEFAULT_IMAGE
  if (isTag(current)) return current
  throw new InstallError(EXIT.USAGE, `"${record.name}" runs ${current}, which is pinned and cannot get newer by itself. Name the new image: ${runAs()} upgrade --to <image>.`)
}

function finish(ctx, done, lines = []) {
  ctx.out.event({ event: 'done', ...done })
  // { terminal } lines carry a setup link: straight to the terminal, past the redactor (setup-link.mjs).
  for (const line of lines) {
    if (typeof line === 'string') ctx.out.say(line)
    else ctx.stderr.write(`${line.terminal}\n`)
  }
  return 0
}

// The fields each review section owns: "Change a section…" clears them and asks them again.
const SECTIONS = {
  where: a => { delete a.target; delete a.ssh; delete a.export; delete a.k8s; a.address = {} },
  address: a => { a.address = {}; if (a.k8s) { delete a.k8s.route; delete a.k8s.ingressClass; delete a.k8s.gatewayRef; delete a.k8s.tlsIssuer } },
  admin: a => { delete a.adminEmail },
  agents: a => { a.ai = {} },
  signin: a => { a.sso = {}; a.backups = {}; delete a.size; a.mail = {}; delete a.mobile; delete a.signup },
}

async function prepareAnswers(ctx, flags, positionals, revise = null) {
  const target = positionals[1] && ['local', 'ssh', 'k8s', 'export'].includes(positionals[1]) ? positionals[1] : undefined
  const host = target === 'ssh' ? positionals[2] : undefined
  const file = readAnswersFile(flags.answers)
  // Only flags typed on the command line here; collect() adds the environment below the answers file.
  const cliFlags = { ...Object.fromEntries(Object.entries(ctx.cliFlags).filter(([key]) => key in ANSWER_FLAGS)), ...(target ? { target } : {}), ...(host ? { host } : {}) }
  const name = cliFlags.name || file?.name || flags.name || 'slatebox'
  const record = readRecord(ctx.home, name)
  let partial = collect({ record, env: ctx.env, file, flags: cliFlags })
  // A development copy of the installer sends nothing and says nothing, so the server it installs
  // must not send its weekly ping either: the install is recorded with the count off (as --no-telemetry).
  if (telemetryChoice(ctx).why === 'development') partial.telemetry = 'off'
  if (revise && ctx.interviewed) {
    partial = structuredClone(ctx.interviewed)
    SECTIONS[revise]?.(partial)
    if (revise === 'signin') ctx.usualSettings = false
  }
  // --yes asks nothing: what is not given takes its default (resolveAnswers with { yes }).
  if (ctx.interactive && !ctx.yes) {
    if (!revise) {
      const kube = await ctx.run('kubectl', ['config', 'current-context']).catch(() => null)
      ctx.currentContext = kube?.code === 0 ? kube.stdout.trim() : null
    }
    ctx.portGiven = partial.address?.port !== undefined
    ctx.freePort = partial.address?.port ?? await (ctx.localPort ?? defaultLocalPort)()
    ctx.preflight = answers => (answers.target === 'k8s' ? preflightCluster(ctx, answers) : preflightTarget(ctx, answers))
    if (ctx.rich && !revise) ctx.machineCheck = () => machineCheck(ctx)
    if (revise) ctx.machineCheck = null
    partial = await interview(ctx, partial)
    if (ctx.rich) {
      ctx.interviewed = structuredClone(partial)
      ctx.prompt.section('Review', 6, 6)
      // The machine check and the address check were just shown: not again while the plan is made.
      ctx.prompt.quiet([...(ctx.machineShown ? ['preflight'] : []), ...(ctx.addressShown && ctx.addressShown === partial.address?.team ? ['address'] : [])])
    }
  }
  const freePort = (partial.target ?? 'local') === 'local' && partial.address?.port === undefined && !partial.address?.url ? await (ctx.localPort ?? defaultLocalPort)() : undefined
  const { answers, missing, errors } = resolveAnswers(partial, { freePort, cwd: ctx.cwd, home: ctx.env.HOME, yes: ctx.yes })
  if (errors.length) throw new InstallError(EXIT.USAGE, `Some answers are not valid: ${errors.map(error => error.field).join(', ')}.`, { fields: errors })
  if (missing.length) throw new InstallError(EXIT.NEEDS_INPUT, `Some answers are needed: ${missing.map(item => item.field).join(', ')}.`, { missing })
  return { answers, record, explicitContext: Boolean(cliFlags['k8s-context'] || file?.k8s?.context || record?.k8s?.context) }
}

async function applyTarget(ctx, answers, options) {
  if (answers.target === 'k8s') return applyK8s(ctx, answers, options)
  if (answers.target === 'export') return exportFiles(ctx, answers, options)
  return applyDocker(ctx, answers, { ...options, archive: ctx.flags['image-archive'] })
}

/** The wizard: its prompt, its writer for other modules' lines, and its rows for each step. */
function useRich(ctx, io, ui) {
  const prompt = ui.rich.createRichPrompt({ input: io.stdin, output: io.stderr, term: ui.term, redactor: ctx.redactor, version: ctx.version, home: io.env.HOME })
  ctx.prompt = prompt
  ctx.rich = true
  ctx.stderr = prompt.stderr
  ctx.out.listener = prompt.listener
  ctx.ui = { probe: prompt.probe }
  // Tests only: the prompt, to stand in for a Ctrl-C between questions (SIGINT is not raised there).
  io.onRichPrompt?.(prompt)
  prompt.onInterrupt = () => {
    // During the first admin (after the install), Ctrl-C ends that step only (richClosing).
    if (ctx.onClosingInterrupt) return ctx.onClosingInterrupt()
    prompt.fatal(new InstallError(EXIT.CANCELLED, ctx.applying ? `Stopped. Run ${runAs()} install again to finish; it is safe to run again.` : 'Canceled. Nothing was changed.'))
    prompt.close()
    process.exit(EXIT.CANCELLED)
  }
}

async function optionalReports(ctx, done) {
  const record = ctx.record || readRecord(ctx.home, done.name)
  await registrationStep(ctx, done, record)
  if (done.nothingToChange || done.planned || done.target === 'export') return
  try {
    await offerHostname(ctx, record)
  } catch {
    // A cancelled question or unavailable local state must never fail a successful installation.
    if (!ctx.json) ctx.out.say('Hostname sharing stopped. Your installation is complete.')
  }
}

/**
 * The wizard's last screen: where it runs, then the first admin (created here, or the setup link
 * kept and waited on: admin-setup.mjs), and what to do next.
 */
async function richClosing(ctx, done, extra = []) {
  const p = ctx.prompt
  const next = [`${runAs()} status`, `${runAs()} logs`, `${runAs()} ai add`, `${runAs()} upgrade`]
  if (done.target === 'export') return p.outro({ headline: `Wrote ${done.files.length} files to ${done.dir}. Nothing was applied.`, lines: extra })
  const link = ctx.setupLink?.url ? ctx.setupLink : null
  const lines = []
  if (done.teamAddress) lines.push(`On this computer it also answers at ${done.localAddress}.`, `Keep a copy of ${installDir(ctx.home, done.name)}/ (keys and the team-address credential).`)
  if (done.keyGenerated) lines.push({ warn: `Save ${done.secretsFile} in your password manager now. It holds the key that unlocks saved agent keys, and backups do not include it: without it, those keys cannot be read after a restore.` })
  lines.push(`Install record: ${done.installRecord}`, ...extra)
  const headline = done.nothingToChange ? `Nothing to change: ${done.name} is running at ${done.address}` : `Slatebox is running at ${done.address}`
  p.outroHeadline(headline)
  if (link) {
    // Slatebox is installed: whatever ends the first-admin step (Esc or Ctrl-C at its questions,
    // inside richFirstAdmin; Ctrl-C between them, here), the link is kept and the closing lines
    // below are drawn, and the run ends well.
    const abort = new AbortController()
    let interrupted
    const stopped = new Promise(resolve => { interrupted = resolve })
    ctx.onClosingInterrupt = () => {
      if (abort.signal.aborted) return
      abort.abort()
      p.fatal(new InstallError(EXIT.CANCELLED, 'Stopped. Slatebox is installed and running.'))
      interrupted()
    }
    try {
      await Promise.race([richFirstAdmin(ctx, done, { signal: abort.signal }), stopped])
    } finally {
      ctx.onClosingInterrupt = null
    }
    if (abort.signal.aborted && ctx.setupLink?.url && !ctx.setupLinkShown) p.setupLinkBox(ctx.setupLink)
    // Ctrl-C between questions: the person wants out, so nothing more is asked.
    if (abort.signal.aborted) ctx.closingStopped = true
  }
  // Then, once, the optional registration (Enter skips). Ctrl-C here ends the run, installed.
  ctx.onClosingInterrupt = () => {
    p.fatal(new InstallError(EXIT.CANCELLED, 'Stopped. Slatebox is installed and running.'))
    p.close()
    process.exit(0)
  }
  try {
    if (!ctx.closingStopped) await optionalReports(ctx, done)
  } finally {
    ctx.onClosingInterrupt = null
  }
  const pending = ctx.setupLink?.pending ? setupLines(ctx, done.name).filter(line => typeof line === 'string' && line) : null
  p.outroTail({ pending, lines, next: done.name === 'slatebox' ? next : [...next.map(item => `${item} --name ${done.name}`)] })
  return 0
}

function runningLines(ctx, done) {
  return ['', `Slatebox is running at  ${done.address}`, ...setupLines(ctx, done.name)]
}

function closing(ctx, done) {
  if (done.nothingToChange) return [`Nothing to change: ${done.name} is running at ${done.address}.${done.teamAddress ? ` (${runAs()} upgrade gets a newer image.)` : ''}`, ...setupLines(ctx, done.name)]
  if (done.target === 'export') return [`Wrote ${done.files.length} files to ${done.dir}. Nothing was applied.`]
  const lines = ctx.announced ? [] : runningLines(ctx, done)
  if (done.teamAddress) {
    lines.push('', `On this computer it also answers at ${done.localAddress}.`,
      '', `Keep a copy of ${installDir(ctx.home, done.name)}/ (keys and the team-address credential).`)
  }
  if (done.keyGenerated) {
    lines.push('', `Your key encryption key is stored in ${done.secretsFile}. Back it up with your password manager now.`,
      'Backups do not contain it, and without it people\'s saved AI keys cannot be read after a restore.')
  }
  lines.push(`Install record: ${done.installRecord}`, `Next:  ${runAs()} status   ${runAs()} logs   ${runAs()} upgrade   ${runAs()} uninstall${done.name === 'slatebox' ? '' : `   (--name ${done.name})`}`)
  return lines
}

// install --from cloud: the server is new and has no admin yet, so the team comes over once the
// person has made the first account (the setup link above) and an access token there.
function fromCloudLines(done) {
  if (done.target === 'export') return []
  return [
    '', 'To bring your team over from Slatebox Cloud:',
    '  1. Open the setup link above and create your account.',
    `  2. In ${done.address}, open Profile → Developer and make an access token with "Move a team here".`,
    `  3. Run:  SLATEBOX_API_TOKEN=<that token> npx slatebox import --from cloud${done.name === 'slatebox' ? '' : ` --name ${done.name}`}`,
    '     (you sign in to Slatebox Cloud in your browser; nothing is copied until you confirm)',
  ]
}

async function showSecretOnce(ctx, record, name) {
  if (ctx.json || !(ctx.stdout.isTTY || ctx.flags['force-stdout'])) {
    throw new InstallError(EXIT.USAGE, 'Secrets are printed only to a terminal, never with --json or into a pipe (add --force-stdout if you really mean to).')
  }
  const value = record.target === 'k8s' ? await readSecretK8s(ctx, record, name) : await readSecretDocker(ctx, record, name)
  if (!value) throw new InstallError(EXIT.PRECONDITION, `${name} is not set for "${record.name}".`)
  ctx.stdout.write(`${value}\n`)
}

/**
 * An install or upgrade that failed after it began: the install count says which step (or
 * cancelled), then gives the ping a moment. Never throws.
 */
/** Free GB where the install keeps its files, measured again now (a failed download may have filled it), else as preflight read it. */
function freeDiskNow(ctx) {
  const facts = ctx.installFacts
  if (!facts) return undefined
  if (facts.diskPath) {
    const gb = freeGb(ctx, facts.diskPath)
    if (gb !== null) return gb
  }
  return typeof facts.diskGb === 'number' ? facts.diskGb : undefined
}

async function telemetryFailed(ctx, error) {
  try {
    const cancelled = error instanceof InstallError && error.exitCode === EXIT.CANCELLED
    const step = cancelled ? 'cancelled' : ctx.out.failedStep || ctx.out.lastStep || 'unknown'
    // Why, as a code from the fixed list, the Docker version and free disk as ranges (failure.mjs).
    const why = cancelled ? {} : { reason: failureReason(error), docker: ctx.installFacts?.docker, disk: freeDiskNow(ctx) }
    if (ctx.telemetryStarted && !ctx.telemetryDone) {
      ctx.telemetryDone = true
      sendPing(ctx, { event: 'install_completed', outcome: 'fail', step, ...why, version: ctx.telemetryVersion, installId: ctx.telemetryInstallId })
    } else if (ctx.telemetryUpgrade && !ctx.telemetryDone) {
      ctx.telemetryDone = true
      sendPing(ctx, { event: 'upgrade_completed', outcome: 'fail', step, ...why, version: ctx.telemetryUpgrade.version, installId: ctx.telemetryUpgrade.installId })
    }
    await flushPings(ctx)
  } catch { /* the install count never changes how a run ends */ }
}

async function dispatch(ctx, positionals, flags) {
  const [command, sub, ...rest] = positionals
  ctx.command = command
  switch (command) {
    case 'install-desktop': {
      const { installDesktop } = await import('./desktop.mjs')
      return installDesktop(ctx, positionals)
    }
    case 'agent-prompt':
      ctx.stdout.write(AGENT_PROMPT)
      return 0
    case 'migrate': {
      if (sub === 'invite') return inviteMovedPeople(ctx, { id: rest[0], to: flags.to })
      if (sub) throw new InstallError(EXIT.USAGE, `Unknown: ${runAs()} migrate ${sub}. Use ${runAs()} migrate --to cloud, --from cloud, or ${runAs()} migrate invite <move id> --to cloud|<url>.`)
      if (!flags.to && !flags.from) throw new InstallError(EXIT.USAGE, `Say which way: ${runAs()} migrate --to cloud (your own server to Slatebox Cloud) or ${runAs()} migrate --from cloud (Slatebox Cloud to your own server).`)
      return moveTeam(ctx, { from: flags.from, to: flags.to })
    }
    case 'import': {
      if (sub) return importTeamFile(ctx, { file: sub, to: flags.to })
      if (!flags.from) throw new InstallError(EXIT.USAGE, `Import from where? ${runAs()} import --from cloud, or ${runAs()} import <file.sbxteam>.`)
      return moveTeam(ctx, { from: flags.from, to: flags.to })
    }
    case 'export':
      return exportTeamFile(ctx, { from: flags.from, out: flags.out })
    case 'installs': {
      const records = listRecords(ctx.home)
      ctx.out.event({ event: 'done', installs: records.map(record => ({ name: record.name, target: record.target, address: record.address?.url, state: record.state })) })
      if (!ctx.json) for (const record of records) ctx.out.say(`${record.name.padEnd(16)} ${String(record.target).padEnd(7)} ${record.address?.url || ''} ${record.state === 'installed' ? '' : `(${record.state})`}`)
      if (!records.length) ctx.out.say('No installs made from this computer yet.')
      return 0
    }
    case 'plan':
    case 'install': {
      const planOnly = command === 'plan' || Boolean(flags['dry-run'])
      ctx.planOnly = planOnly
      // A bad --register or --register-company is refused before anything is installed.
      registrationChoice(ctx)
      // The address and setup link, printed the moment the install is healthy (before the backup
      // schedule), and not again at the end.
      ctx.announce = healthy => {
        // The wizard says it once, at the end (richClosing).
        if (ctx.rich || ctx.announced || healthy.target === 'export') return
        ctx.announced = true
        for (const line of runningLines(ctx, healthy)) {
          if (typeof line === 'string') ctx.out.say(line)
          else ctx.stderr.write(`${line.terminal}\n`)
        }
      }
      // "Change a section…" in the wizard's review asks that section again; nothing has been
      // pulled, claimed or written before the review, so the plan is simply made again.
      let revise = null, answers, done
      for (;;) {
        const prepared = await prepareAnswers(ctx, flags, positionals, revise)
        answers = prepared.answers
        ctx.answers = answers
        ctx.telemetry = telemetryChoice(ctx, answers)
        // An existing install moving to another address: listed in the plan, and with --yes it also
        // takes --confirm-address-change (a person at the terminal approves the plan itself).
        ctx.addressChange = addressChange(prepared.record, answers)
        if (ctx.addressChange && !planOnly && (!ctx.interactive || ctx.yes) && !flags['confirm-address-change']) {
          throw new InstallError(EXIT.NEEDS_INPUT, `"${answers.name}" moves from ${ctx.addressChange.from} to ${ctx.addressChange.to}. ${ctx.addressChange.warning} Show this to the person; once they agree, run the same command with --confirm-address-change.`, { needsConfirmation: true })
        }
        try {
          done = await applyTarget(ctx, answers, { record: prepared.record, planOnly, explicitContext: prepared.explicitContext })
          break
        } catch (error) {
          if (!error?.reviseSection || ctx.applying) throw error
          revise = error.reviseSection
        }
      }
      if (done.planned) {
        ctx.out.event({ event: 'done', planned: true, name: answers.name, target: answers.target })
        if (ctx.rich) ctx.prompt.note('info', `Nothing was changed. To install, run ${runAs()} install${flags.answers ? ` --answers ${flags.answers}` : ''} and choose Install at the review.`)
        else if (!ctx.json) ctx.out.say(`Nothing was changed. To apply: ${runAs()} install ${flags.answers ? `--answers ${flags.answers} ` : ''}... (the same answers)${ctx.interactive ? '' : ' --yes'}`)
        return 0
      }
      // The install finished (sent before the closing questions, which a person may leave with Ctrl-C).
      if (ctx.telemetryStarted && !ctx.telemetryDone) {
        ctx.telemetryDone = true
        sendPing(ctx, { event: 'install_completed', outcome: 'ok', version: done.version || ctx.telemetryVersion, installId: ctx.telemetryInstallId })
      }
      // (--no-auto-updates is written down also where nothing else changes)
      if (!done.nothingToChange || flags['auto-updates'] === false) await ensureUpdater(ctx, ctx.record, flags)
      // The phone app: the outside check, and the pairing page with its QR code.
      const phones = done.target === 'export' ? [] : await phoneLines(ctx, answers)
      if (ctx.rich) await richClosing(ctx, done, [...phones, ...(flags.from === 'cloud' ? fromCloudLines(done) : [])])
      else {
        finish(ctx, done, [...closing(ctx, done), ...phones, ...(flags.from === 'cloud' ? fromCloudLines(done) : [])])
        // A person at the terminal may create the first admin right here (one optional question).
        if (offersFirstAdmin(ctx)) await plainFirstAdmin(ctx, done)
        // Then, once, the optional registration (Enter skips; never asked of an agent or a script).
        await optionalReports(ctx, done)
      }
      if (flags['show-secrets'] && done.keyGenerated) await showSecretOnce(ctx, ctx.record, 'SLATEBOX_KEY_ENCRYPTION_KEY')
      return 0
    }
    case 'upgrade': {
      const record = await syncServerRecord(ctx, requireRecord(ctx, flags))
      const { answers, errors } = resolveAnswers(collect({ record }), {})
      if (errors.length) throw new InstallError(EXIT.USAGE, 'The install record is not valid.', { fields: errors })
      const imageRef = upgradeImage(record, flags)
      ctx.telemetry = telemetryChoice(ctx, answers)
      if (ctx.telemetry.on) ctx.telemetryUpgrade = { version: slateboxVersionOf(imageRef), installId: installIdFor(ctx.home, record.name) }
      const done = await withRecordLock(ctx, record, () => applyTarget(ctx, answers, { record, imageRef, explicitContext: true, refresh: true }))
      if (ctx.telemetryUpgrade && !ctx.telemetryDone) {
        ctx.telemetryDone = true
        if (!done.nothingToChange) sendPing(ctx, { event: 'upgrade_completed', outcome: 'ok', version: done.version || ctx.telemetryUpgrade.version, installId: ctx.telemetryUpgrade.installId })
      }
      await ensureUpdater(ctx, ctx.record || record, flags)
      await upgradeRegistration(ctx, ctx.record || record, done)
      return finish(ctx, done, done.nothingToChange ? [`Already up to date: ${done.name} runs ${done.imageDigest}.`] : ['', `Upgraded. Slatebox is running at ${done.address} (${done.imageDigest}).`])
    }
    case 'hostname':
      if (sub) throw new InstallError(EXIT.USAGE, 'Use hostname [--off] [--name <install>].')
      return hostnameCommand(ctx, flags.name || 'slatebox', flags.off ? null : requireRecord(ctx, flags))
    case 'register': {
      const record = requireRecord(ctx, flags)
      if (rest.length) throw new InstallError(EXIT.USAGE, `Usage: slatebox ${REGISTER_USAGE}`)
      return registerCommand(ctx, record, sub, flags)
    }
    case 'updates':
      return updatesCommand(ctx, await syncServerRecord(ctx, requireRecord(ctx, flags)), sub, rest, flags)
    case 'status': {
      const record = await syncServerRecord(ctx, requireRecord(ctx, flags))
      const status = record.target === 'k8s' ? await statusK8s(ctx, record) : await statusDocker(ctx, record)
      if (record.address?.team) status.teamAddress = await teamStatus(ctx, record)
      ctx.out.event({ event: 'done', ...status })
      if (!ctx.json) {
        for (const [label, value] of Object.entries({ Name: status.name, Where: status.where, ...(status.docker ? { Docker: status.docker } : {}), Address: status.address, ...(status.teamAddress ? { 'Team address': teamLine(status) } : {}), Health: status.health, ...(status.setup === 'waiting for the first admin' ? { Setup: `waiting for the first admin: ${record.name === 'slatebox' ? `${runAs()} setup-link` : `${runAs()} setup-link --name ${record.name}`} prints a one-time link` } : {}), Version: status.version ? `app ${status.version.app}, engine ${status.version.engine}` : '-', Image: status.imageDigest, AI: status.ai, SSO: status.sso, ...(status.ssoSessions ? { 'SSO check': status.ssoSessions.line } : {}), 'Last backup': status.lastBackup || (record.backups?.to?.startsWith('s3://') ? `kept in ${record.backups.to} (not looked at from here)` : status.backupsIn ? `none in ${status.backupsIn}` : 'none yet') })) {
          ctx.out.say(`${label.padEnd(12)} ${value}`)
        }
        if (status.tunnel?.connectors > 1) ctx.out.warn(`The tunnel has ${status.tunnel.connectors} connectors. If you did not start a second copy of this install, someone may hold its tunnel token: ${runAs()} address rotate`)
      }
      return status.health === 'healthy' ? 0 : EXIT.PRECONDITION
    }
    case 'setup-link': {
      const record = requireRecord(ctx, flags)
      // As good as an admin password: a terminal only, never --json or a pipe, unless --force-stdout.
      if (ctx.json || !(ctx.stdout.isTTY || flags['force-stdout'])) {
        throw new InstallError(EXIT.USAGE, 'The setup link is printed only to a terminal, never with --json or into a pipe (add --force-stdout if you really mean to).')
      }
      const link = record.target === 'k8s' ? await setupLinkK8s(ctx, record) : await setupLinkDocker(ctx, record)
      if (link.setUp) throw new InstallError(EXIT.PRECONDITION, `"${record.name}" is already set up: its administrator invites people from the Team page. A lost password: docker exec ${record.name} slatebox password-link <email>`)
      if (!link.url) throw new InstallError(EXIT.PRECONDITION, `No setup link could be made (${link.error}). Is "${record.name}" running an image from 0.2.0 on? ${runAs()} status; ${runAs()} upgrade`)
      ctx.stdout.write(`${link.url}\n`)
      ctx.stderr.write('Open it to create the first account: the server administrator and the owner of the first team.\nIt works once, expires in 24 hours, and the link before it no longer works.\n')
      return 0
    }
    case 'backup': {
      const record = requireRecord(ctx, flags)
      const result = record.target === 'k8s' ? await backupK8s(ctx, record, { to: flags.to }) : await backupDocker(ctx, record, { to: flags.to })
      return finish(ctx, { name: record.name, ...result }, [`Backup written to ${result.file}${result.where === 'this computer' ? '' : ` on ${result.where}`}.`, `It does not contain SLATEBOX_KEY_ENCRYPTION_KEY: keep that with it (${runAs()} secrets path).`])
    }
    case 'restore': {
      const record = requireRecord(ctx, flags)
      const archive = sub
      if (!archive || !existsSync(archive)) throw new InstallError(EXIT.USAGE, `Name the backup file: ${runAs()} restore <file.gz>`)
      const where = record.target === 'k8s' ? `context ${record.k8s.context}, namespace ${record.k8s.namespace}` : record.target === 'ssh' ? record.ssh.host : 'this computer'
      const plan = { action: 'restore', target: record.target, name: record.name, where, address: record.address.url, files: [{ path: archive, note: 'the backup to restore' }], commands: [`slatebox restore < ${archive} (inside the ${record.target === 'k8s' ? 'pod' : 'container'})`], objects: [], ports: [], secretsLocation: record.secretsLocation, warnings: [`This replaces every slate, account and stored file of "${record.name}" with the contents of ${archive}. Anything made since that backup is lost. Take a backup first (slatebox backup) if you may want it back.`], notes: ['The backup does not hold SLATEBOX_KEY_ENCRYPTION_KEY: saved keys are readable only if this install still has the key it had when the backup was taken.'], changes: [] }
      ctx.emitPlan(plan)
      await ctx.confirm(plan)
      const result = record.target === 'k8s' ? await restoreK8s(ctx, record, archive) : await restoreDocker(ctx, record, archive)
      return finish(ctx, { name: record.name, ...result }, [`Restored ${archive}. Slatebox is ready.`])
    }
    case 'uninstall': {
      const record = requireRecord(ctx, flags)
      const deleteData = Boolean(flags['delete-data'])
      const release = Boolean(record.address?.team) && !flags['keep-address'] && Boolean(readCredentials(ctx.home, record.name))
      if (deleteData) {
        let typed = flags.confirm
        if (!typed && ctx.interactive) typed = await ctx.prompt.text(`This deletes every slate and account of "${record.name}". Type its name to confirm`, { optional: true })
        if (typed !== record.name) throw new InstallError(ctx.interactive ? EXIT.CANCELLED : EXIT.NEEDS_INPUT, `Deleting data needs the install's name typed back: --confirm ${record.name}. Nothing was changed.`, { needsConfirmation: true })
      }
      const plan = { action: 'uninstall', target: record.target, name: record.name, where: record.target === 'ssh' ? record.ssh.host : record.target === 'k8s' ? record.k8s.context : 'this computer', address: record.address.url, files: [], commands: [], objects: [], ports: [], secretsLocation: record.secretsLocation, warnings: [...(deleteData ? ['Data, secrets and backups next to the install will be deleted.'] : []), ...(release ? [`${teamHost(record.address.team)} is released (the name stays held for your account; it is never given to anyone else). Keep it with --keep-address.`] : [])], notes: deleteData ? [] : ['The data volume and the secrets are kept; install again with the same --name to get it back.'], changes: [] }
      ctx.emitPlan(plan)
      await ctx.confirm(plan)
      const result = record.target === 'k8s' ? await uninstallK8s(ctx, record, { deleteData }) : await uninstallDocker(ctx, record, { deleteData })
      let released = null
      if (release) {
        released = await releaseTeamAddress(ctx, record, { offlineOk: true })
        if (released.released) ctx.out.step('address', 'ok', `Released ${released.host} (the name stays held for your account; it is never given to anyone else)`)
        else ctx.out.step('address', 'warn', `${released.why} ${released.host} is still yours; release it later with: ${runAs()} address release${record.name === 'slatebox' ? '' : ` --name ${record.name}`} (the credential is kept for that). An address with no connection for a day is paused by Slatebox Cloud and released after 120 days paused; the name stays yours.`)
      }
      const keepCredential = released && !released.released
      if (deleteData) {
        const dir = installDir(ctx.home, record.name)
        if (keepCredential) {
          for (const entry of existsSync(dir) ? readdirSync(dir) : []) if (entry !== CREDENTIALS_FILE) rmSync(join(dir, entry), { recursive: true, force: true })
        } else {
          rmSync(dir, { recursive: true, force: true })
          // The installs folder goes too once nothing else is in it.
          try { rmdirSync(join(ctx.home, 'installs')) } catch { /* another install, or files of someone else's */ }
        }
      } else {
        // Its updater is gone with it: whether the next install on this data has one, that install says. A "no" from before stays.
        const { enabled, scheduler: _gone, ...updates } = record.updates || {}
        writeRecord(ctx.home, { ...record, ...(record.updates && { updates: { ...updates, ...(enabled === false && { enabled }) } }), ...(released?.released ? { address: localAddress(record) } : {}), state: 'uninstalled' })
      }
      const summary = { name: record.name, ...result, ...(released ? { addressReleased: released.released } : {}) }
      return finish(ctx, summary, [deleteData ? `Removed "${record.name}" and its data.` : `Removed "${record.name}". Kept: ${result.volume} and ${result.secretsFile}. To delete them too: ${runAs()} uninstall --name ${record.name} --delete-data --confirm ${record.name}`])
    }
    case 'logs': {
      const record = requireRecord(ctx, flags)
      if (flags.service && !LOG_SERVICES.includes(flags.service)) throw new InstallError(EXIT.USAGE, `--service is one of ${LOG_SERVICES.join(', ')}.`)
      if (flags.since && !/^\d+[smhd]?$|^\d{4}-\d{2}-\d{2}/.test(flags.since)) throw new InstallError(EXIT.USAGE, '--since is a duration like 10m or 2h, or a date.')
      if (record.target === 'k8s') {
        const args = ['--context', record.k8s.context, 'logs', '-n', record.k8s.namespace, `${record.name}-0`, '-c', 'slatebox', ...(flags.since ? ['--since', flags.since] : ['--tail', '500'])]
        const result = await ctx.run('kubectl', args, { timeout: 120_000 })
        if (result.code !== 0) throw new InstallError(EXIT.PRECONDITION, `kubectl logs failed: ${result.stderr.trim().split('\n').pop()}`)
        for (const line of result.stdout.split('\n')) if (line && (!flags.service || line.startsWith(`[${flags.service}] `))) ctx.stdout.write(`${ctx.redactor.redact(line)}\n`)
        return 0
      }
      await logsDocker(ctx, record, { follow: Boolean(flags.follow), service: flags.service, since: flags.since })
      return 0
    }
    case 'rename': {
      const record = requireRecord(ctx, flags)
      if (!record.address?.team) throw new InstallError(EXIT.USAGE, `"${record.name}" has no team address. Add one with: ${runAs()} install --team-address <name>`)
      if (!sub) throw new InstallError(EXIT.USAGE, `Name the new address: ${runAs()} rename <new-name>`)
      const renamed = await renameTeamAddress(ctx, record, sub.toLowerCase())
      ctx.out.step('address', 'ok', `${renamed.host} is yours; moving "${record.name}" to it`)
      const done = await reapply(ctx, { ...record, address: { ...record.address, team: renamed.name, url: undefined } })
      const finished = await finishRename(ctx, { ...record, address: { ...record.address, team: renamed.name } })
      if (finished.done) ctx.out.step('address', 'ok', `${teamHost(renamed.previousName)} no longer points here (the name stays held for your account)`)
      else ctx.out.step('address', 'warn', `Could not tell Slatebox Cloud the move is done (${finished.why}); the old address is dropped by itself within 24 hours.`)
      return finish(ctx, { ...done, previousAddress: `https://${teamHost(renamed.previousName)}` }, ['', `Slatebox is now at  ${done.address}`])
    }
    case 'address': {
      const record = readRecord(ctx.home, flags.name || 'slatebox')
      if (!sub || sub === 'status') {
        const current = requireRecord(ctx, flags)
        if (!current.address?.team) {
          ctx.out.event({ event: 'done', name: current.name, teamAddress: null, address: current.address.url })
          ctx.out.say(`"${current.name}" has no team address; it is at ${current.address.url}. Add one with: ${runAs()} install --team-address <name>`)
          return 0
        }
        const team = await teamStatus(ctx, current)
        ctx.out.event({ event: 'done', name: current.name, teamAddress: team })
        if (!ctx.json) ctx.out.say(`${team.host}: ${team.status}${team.suspension?.notice ? ` (${team.suspension.notice})` : ''}`)
        return team.status === 'active' ? 0 : EXIT.PRECONDITION
      }
      if (sub === 'release') {
        // Works from the credential alone, so an address left over after an offline uninstall can still be given back.
        const target = record || { name: flags.name || 'slatebox', address: {} }
        const released = await releaseTeamAddress(ctx, target)
        ctx.out.step('address', 'ok', `Released ${released.host} (the name stays held for your account; it is never given to anyone else)`)
        if (record && record.state !== 'uninstalled' && record.address?.team) {
          const done = await reapply(ctx, { ...record, address: localAddress(record) })
          return finish(ctx, { ...done, addressReleased: true }, ['', `"${record.name}" now answers only at ${done.address}.`])
        }
        if (record?.address?.team) writeRecord(ctx.home, { ...record, address: localAddress(record) })
        if (!record && existsSync(installDir(ctx.home, target.name)) && !readdirSync(installDir(ctx.home, target.name)).length) rmSync(installDir(ctx.home, target.name), { recursive: true, force: true })
        return finish(ctx, { name: target.name, addressReleased: true }, [])
      }
      if (sub === 'rotate') {
        const current = requireRecord(ctx, flags)
        if (!current.address?.team) throw new InstallError(EXIT.USAGE, `"${current.name}" has no team address.`)
        await rotateTeamAddress(ctx, current)
        ctx.out.step('address', 'ok', 'New tunnel secret: every connector holding the old token was dropped')
        const done = await reapply(ctx, current)
        return finish(ctx, { ...done, rotated: true }, ['', `${done.address} now uses the new tunnel token.`])
      }
      throw new InstallError(EXIT.USAGE, `Usage: ${runAs()} address [status | release | rotate]`)
    }
    case 'ai':
      return aiCommand(ctx, flags, sub, rest)
    case 'tunnel': {
      if (rest.length) throw new InstallError(EXIT.USAGE, `Usage: slatebox ${TUNNEL_USAGE}`)
      return tunnelCommand(ctx, await syncServerRecord(ctx, requireRecord(ctx, flags)), sub, flags, { reapply, status: record => (record.target === 'k8s' ? statusK8s(ctx, record) : statusDocker(ctx, record)), localAddress })
    }
    case 'phones': {
      if (rest.length) throw new InstallError(EXIT.USAGE, `Usage: slatebox ${PHONES_USAGE}`)
      return phonesCommand(ctx, await syncServerRecord(ctx, requireRecord(ctx, flags)), sub, { reapply })
    }
    case 'secrets': {
      const record = requireRecord(ctx, flags)
      if (sub === 'reveal') {
        if (!rest[0]) throw new InstallError(EXIT.USAGE, `Name the secret: ${runAs()} secrets reveal SLATEBOX_KEY_ENCRYPTION_KEY`)
        await showSecretOnce(ctx, record, rest[0])
        return 0
      }
      ctx.out.event({ event: 'done', name: record.name, secretsLocation: record.secretsLocation, secrets: Object.keys(record.secretRefs || {}) })
      if (!ctx.json) ctx.out.say(`${record.secretsLocation}\nHolds: ${Object.keys(record.secretRefs || {}).join(', ')}`)
      return 0
    }
    default:
      throw new InstallError(EXIT.USAGE, `Unknown command ${command}. See ${runAs()} --help.`)
  }
}

/**
 * After an upgrade, while registered: the new version goes to Slatebox once (nothing when this
 * install is not registered). A failure is a warning: the upgrade itself is done.
 */
async function upgradeRegistration(ctx, record, done) {
  const saved = readRegistration(ctx.home, record.name)
  if (!saved || (done.nothingToChange && saved.sent?.version === ctx.version)) return
  const result = await refreshAfterUpgrade(ctx, record)
  if (result.sent) ctx.out.step('registration', 'ok', `Sent the new version to your registration (${saved.sent.email}). Remove it: ${runAs()} register --off`)
  else if (result.removed) ctx.out.step('registration', 'ok', 'The registration was removed, so nothing was sent.')
  else if (result.failed) ctx.out.step('registration', 'warn', `The registration could not be updated (${result.failed}). The upgrade is done.`)
}

function teamLine(status) {
  const team = status.teamAddress
  const connections = status.tunnel?.ready ? `, ${status.tunnel.connections} connection${status.tunnel.connections === 1 ? '' : 's'}` : status.tunnel?.state === 'failed' ? ', tunnel refused by Cloudflare' : status.tunnel ? ', tunnel not connected' : ''
  return `https://${team.host} (${team.status}${connections})${team.suspension?.notice ? `: ${team.suspension.notice}` : ''}`
}

/** The install's address without its team address: this computer only (or the server's own address). */
function localAddress(record) {
  if (record.target === 'k8s') return { url: `http://localhost:7070` }
  const port = record.address?.port ?? 7070
  return { url: undefined, port, listen: record.address?.listen ?? '127.0.0.1', team: null }
}

/** Apply an install record again (same image), after its address or tunnel token changed. */
async function reapply(ctx, record) {
  const { answers, errors } = resolveAnswers(collect({ record }), {})
  if (errors.length) throw new InstallError(EXIT.USAGE, `The install record is not valid: ${errors.map(error => `${error.field} (${error.message})`).join('; ')}`, { fields: errors })
  return applyTarget(ctx, answers, { record, imageRef: record.imageRef, explicitContext: true })
}

// ------------------------------------------------------------------ ai

async function aiCommand(ctx, flags, sub, rest) {
  const record = requireRecord(ctx, flags)
  const ai = structuredClone(record.ai)
  const providers = ai.mode === 'providers' ? ai.providers : []
  if (!sub || sub === 'list') {
    ctx.out.event({ event: 'done', name: record.name, ai: record.ai })
    if (!ctx.json) {
      if (!providers.length) ctx.out.say(`AI is off. Add a provider: ${runAs()} ai add "kind=openai,model=gpt-5-mini,key=env:OPENAI_API_KEY"`)
      for (const provider of providers) ctx.out.say(`${provider.id === ai.default ? '*' : ' '} ${provider.id.padEnd(14)} ${provider.kind.padEnd(18)} ${provider.model || ''} ${provider.baseUrl || ''} key: ${provider.keyFrom}`)
    }
    return 0
  }
  if (sub === 'test') {
    const chosen = rest[0] ? providers.find(provider => provider.id === rest[0]) : providers.find(provider => provider.id === ai.default) || providers[0]
    if (!chosen) throw new InstallError(EXIT.PRECONDITION, rest[0] ? `No AI provider "${rest[0]}".` : 'AI is off for this install.')
    const multi = Object.keys(record.secretRefs || {}).some(name => name.startsWith('SLATEBOX_AI_KEY_')) || providers.length > 1
    const located = aiEnv({ mode: 'providers', providers: [chosen], default: chosen.id }, multi ? { settings: ['SLATEBOX_AI_PROVIDERS'] } : null, { target: record.target })
    const provider = normalizeProvider(chosen)
    const baseUrl = provider.kind === 'deepinfra' ? 'https://api.deepinfra.com/v1/openai' : multi ? JSON.parse(located.env.SLATEBOX_AI_PROVIDERS)[0].baseUrl : located.env.SLATEBOX_AI_URL
    const keyEnv = provider.keyFrom === 'none' ? '' : multi ? Object.keys(located.secrets)[0] : 'SLATEBOX_AI_KEY'
    ctx.out.step('ai-test', 'start', `Testing ${chosen.id} from inside the container (${baseUrl})`)
    const run = record.target === 'k8s' ? execNodeK8s : execNode
    const result = await run(ctx, record, aiTestScript(), [baseUrl, provider.model || '', keyEnv])
    let report
    try { report = JSON.parse(result.stdout.trim().split('\n').pop()) } catch { throw new InstallError(EXIT.PRECONDITION, `The test could not run in the container: ${result.stderr.trim().split('\n').pop()}`) }
    ctx.out.event({ event: 'done', name: record.name, provider: chosen.id, ...report })
    if (!ctx.json) {
      ctx.out.say(`Endpoint:     ${report.baseUrl}`)
      ctx.out.say(`Models:       ${Array.isArray(report.models) ? report.models.slice(0, 8).join(', ') || '(none listed)' : report.models}`)
      ctx.out.say(`Tool calls:   ${report.toolCalls === null ? '-' : report.toolCalls ? 'yes' : 'no'}`)
      ctx.out.say(`tool_choice:  ${report.toolChoiceHonoured === null ? '-' : report.toolChoiceHonoured ? 'honored' : 'ignored (Slatebox falls back to plain text for this model)'}`)
      ctx.out.say(`Latency:      ${report.latencyMs ?? '-'} ms`)
      if (report.error) ctx.out.say(`Problem:      ${report.error}`)
    }
    return report.error ? EXIT.PRECONDITION : 0
  }
  if (sub === 'add') {
    if (!rest[0]) throw new InstallError(EXIT.USAGE, `Usage: ${runAs()} ai add "kind=openai,model=gpt-5-mini,key=env:OPENAI_API_KEY"`)
    const added = parseProviderSpec(rest[0])
    if (providers.some(provider => provider.id === added.id)) throw new InstallError(EXIT.USAGE, `There is already a provider "${added.id}"; give another id=.`)
    ai.mode = 'providers'
    ai.providers = [...providers, added]
    if (flags['ai-default']) ai.default = flags['ai-default']
    else if (ai.providers.length === 1) ai.default = added.id
  } else if (sub === 'remove') {
    if (!providers.some(provider => provider.id === rest[0])) throw new InstallError(EXIT.USAGE, `No AI provider "${rest[0]}".`)
    ai.providers = providers.filter(provider => provider.id !== rest[0])
    if (!ai.providers.length) { ai.mode = 'none'; delete ai.providers; delete ai.default }
    else if (ai.default === rest[0]) ai.default = ai.providers.length === 1 ? ai.providers[0].id : undefined
  } else if (sub === 'use') {
    if (!providers.some(provider => provider.id === rest[0])) throw new InstallError(EXIT.USAGE, `No AI provider "${rest[0]}".`)
    ai.default = rest[0]
  } else if (sub === 'off') {
    ai.mode = 'none'
    delete ai.providers
    delete ai.default
  } else {
    throw new InstallError(EXIT.USAGE, `Usage: ${runAs()} ai list | add "<spec>" | remove <id> | use <id> | off | test [id]`)
  }
  const { answers, errors } = resolveAnswers(collect({ record: { ...record, ai } }), {})
  if (errors.length) throw new InstallError(EXIT.USAGE, `That AI change is not valid: ${errors.map(error => `${error.field} (${error.message})`).join('; ')}`, { fields: errors })
  // Same image, new settings: the change path, with its plan, health check and rollback.
  const done = await applyTarget(ctx, answers, { record, imageRef: record.imageRef, explicitContext: true })
  return finish(ctx, done, done.nothingToChange ? ['Nothing to change.'] : [`AI is now ${answers.ai.mode === 'none' ? 'off' : `${answers.ai.providers.map(provider => provider.id).join(', ')} (default ${answers.ai.default})`} for ${answers.name}.`])
}
