// The settings and commands this image accepts, in one place: configure.mjs refuses any other
// SLATEBOX_ name, and `slatebox settings --json` prints them for an installer to read from the
// image (no network, nothing kept), so it never writes a setting the image would refuse.
import { hostname } from 'node:os'
import { fileURLToPath } from 'node:url'

export const SETTINGS = Object.freeze([
  'SLATEBOX_URL', 'SLATEBOX_HTTPS', 'SLATEBOX_ACME_CA', 'SLATEBOX_MAIL_URL', 'SLATEBOX_MAIL_FROM',
  'SLATEBOX_AI_KEY', 'SLATEBOX_AI_URL', 'SLATEBOX_AI_MODEL', 'SLATEBOX_AI_CONFIG',
  'SLATEBOX_AI_PROVIDERS', 'SLATEBOX_AI_DEFAULT', 'SLATEBOX_AI_OWN_PROVIDERS', 'SLATEBOX_AI_PRIVATE_ENDPOINTS',
  'SLATEBOX_SETTINGS', 'SLATEBOX_SSO', 'SLATEBOX_SSO_ONLY', 'SLATEBOX_SSO_ADMIN', 'SLATEBOX_SSO_DEFAULT_ROLE', 'SLATEBOX_SSO_DOMAINS',
  // With a tunnel, Keycloak's admin console opens on the public address only with SLATEBOX_SSO_ADMIN=open and this set to yes.
  'SLATEBOX_SSO_ADMIN_PUBLIC',
  // The Slatebox phone app (on|off; off is final) and who may make an account (invite|open). Left out, an
  // address on a tunnel has phones on and sign-up by invitation; see lib/phones.mjs.
  'SLATEBOX_MOBILE', 'SLATEBOX_SIGNUP',
  'SLATEBOX_KEY_ENCRYPTION_KEY',
  // A Cloudflare Tunnel connector token: a team address (https://<name>.slatebox.team) or your own tunnel.
  'SLATEBOX_TUNNEL_TOKEN',
  // No longer needed: integrations are free on every install. Accepted by name only, so an install
  // started with one still starts; configure.mjs ignores the value and says so in one start line.
  'SLATEBOX_LICENSE', 'SLATEBOX_LICENSE_FILE',
  // Updates from GitHub releases: auto (Admin › Updates decides), notify (never applied by itself) or
  // off (no update request ever leaves this server). SLATEBOX_UPDATE_FEED is another signed feed
  // (a test feed, or a mirror); what it serves must still be signed with a release key.
  'SLATEBOX_UPDATES', 'SLATEBOX_UPDATE_FEED',
  // The Slatebox library (server/library/cloud-source.mjs): off, nothing is fetched from app.slatebox.com and only the
  // snapshot this image carries is listed (on, the default, an administrator may still turn it off in Admin › Library).
  // SLATEBOX_LIBRARY_ORIGIN reads another Slatebox server's public catalog instead (a test install, a mirror).
  'SLATEBOX_LIBRARY_SYNC', 'SLATEBOX_LIBRARY_ORIGIN',
  // How long the activity log keeps entries, in days: 30 or more, or 0 to keep them until removed.
  'SLATEBOX_AUDIT_RETENTION_DAYS',
  // How long signed-off diagram versions are kept, in days: 730 or more, or 0 to keep them until removed.
  'SLATEBOX_REVIEW_RETENTION_DAYS',
  // The anonymous install count (web/app/server/installs/telemetry-core.mjs): SLATEBOX_TELEMETRY=0 (or off)
  // stops the weekly "still running" ping for good; DO_NOT_TRACK=1 does the same. SLATEBOX_INSTALL_METHOD
  // says how this container was started (npx, docker or compose), the installer and the compose file set it.
  'SLATEBOX_TELEMETRY', 'SLATEBOX_INSTALL_METHOD',
  // Maps of public GitHub repositories at /map (web/app/server/repo-map): off until this is on, and
  // SLATEBOX_REPO_MAP_BLOCKED names repositories (owner/repo) or owners with no map, separated by commas.
  'SLATEBOX_REPO_MAP', 'SLATEBOX_REPO_MAP_BLOCKED',
  // Picture search in the open collections (web/app/server/pictures): on turns it on, needs no key; off, no search leaves
  // this server and people upload their own pictures.
  'SLATEBOX_PICTURE_SEARCH',
  // Passed on to the app as they are (PASSED_ON below says what each may be).
  // Music and sounds in presentations (docs/presentation-sound.md): on by default, silent until somebody turns a slate's sound on.
  // The key, with settings.music.on, lets people describe music of their own.
  'SLATEBOX_PRESENTATION_SOUND', 'SLATEBOX_MUSIC_GOOGLE_KEY',
  // Talking a new slate through with the agent (web/app/server/start/text-talk.mjs): on wherever this server's model can
  // hold it, unless this is off.
  'SLATEBOX_START_TEXT_TALK',
  // Share of voice (docs/share-of-voice.md): off here until this is on, and then with web search unless that is off.
  'SLATEBOX_SHARE_OF_VOICE', 'SLATEBOX_SHARE_OF_VOICE_WEB',
  // A Slatebox Cloud token, to copy the courses that need an account there (docs/library-package.md).
  'SLATEBOX_LIBRARY_TOKEN',
  // This server's own Canva integration (docs/canva.md) and its own AWS account's reader (docs/infra-aws.md).
  'SLATEBOX_CANVA_CLIENT_ID', 'SLATEBOX_CANVA_CLIENT_SECRET',
  'SLATEBOX_AWS_PRINCIPAL_ARN', 'SLATEBOX_AWS_ACCESS_KEY_ID', 'SLATEBOX_AWS_SECRET_ACCESS_KEY', 'SLATEBOX_AWS_TEMPLATE_URL',
  // Cutting out a photo (docs/cut-out.md): the folder inside the container that holds its files, mounted read only. Without it
  // nothing of cut out is offered; nothing is ever downloaded for it by itself.
  'SLATEBOX_CUTOUT_DIR',
  // The tools for links anyone can open on connected agents' lists (docs/shared-links.md): off unless this is on.
  'SLATEBOX_LINK_TOOLS',
])
/**
 * The settings the app reads from its environment by the same name, and that nothing else here needs: the words a switch may
 * be, FOLDER for a folder inside the container, or null for a value of the operator's own, a key or a token among them. Such a
 * value goes into app.env (0600) alone: it is never printed, not even when it is refused.
 */
export const FOLDER = 'a folder inside the container'
export const PASSED_ON = Object.freeze({
  SLATEBOX_PRESENTATION_SOUND: Object.freeze(['on', 'off', '1', '0', 'true', 'false']),
  SLATEBOX_MUSIC_GOOGLE_KEY: null,
  SLATEBOX_START_TEXT_TALK: Object.freeze(['on', 'off', '1', '0', 'true', 'false']),
  SLATEBOX_SHARE_OF_VOICE: Object.freeze(['on', 'off']),
  SLATEBOX_SHARE_OF_VOICE_WEB: Object.freeze(['on', 'off']),
  SLATEBOX_LIBRARY_TOKEN: null,
  SLATEBOX_CANVA_CLIENT_ID: null,
  SLATEBOX_CANVA_CLIENT_SECRET: null,
  SLATEBOX_AWS_PRINCIPAL_ARN: null,
  SLATEBOX_AWS_ACCESS_KEY_ID: null,
  SLATEBOX_AWS_SECRET_ACCESS_KEY: null,
  SLATEBOX_AWS_TEMPLATE_URL: null,
  SLATEBOX_CUTOUT_DIR: FOLDER,
  SLATEBOX_LINK_TOOLS: Object.freeze(['on', 'off', '1', '0', 'true', 'false']),
})
/** → { env } for app.env, only what was set, or { problem } (the sentence configure.mjs stops with). */
export function passedOn(setting) {
  const env = {}
  for (const [name, words] of Object.entries(PASSED_ON)) {
    const value = setting(name)
    if (value === undefined) continue
    if (words === FOLDER) {
      if (!/^\/[^\n\0]*$/.test(value)) return { problem: `${name} is ${FOLDER}, starting with /` }
    } else if (words && !words.includes(value.toLowerCase())) return { problem: `${name} is on or off` }
    env[name] = value
  }
  return { env }
}
export const DATABASE_SETTINGS = Object.freeze(['MONGO_URL', 'MONGO_OPLOG_URL'])
// One key variable per provider in SLATEBOX_AI_PROVIDERS (its keyEnv), never listed by name.
export const PROVIDER_KEY = /^SLATEBOX_AI_KEY_[A-Z0-9_]{1,40}$/
export const COMMANDS = Object.freeze(['backup', 'restore', 'password-link', 'setup-link', 'health', 'version', 'sso', 'ai', 'settings', 'tunnel', 'updates', 'restore-on-start'])

// SLATEBOX_AUDIT_RETENTION_DAYS → the days the activity log keeps entries (settings.audit.retentionDays):
// unset 365, a whole number of 30 or more, or 0 to keep them until removed.
// → { days } or { problem } (the sentence configure.mjs stops with).
export function auditRetention(value) {
  if (value === undefined || value === null || value === '') return { days: 365 }
  const text = String(value).trim()
  if (!/^\d{1,6}$/.test(text)) return { problem: `SLATEBOX_AUDIT_RETENTION_DAYS is a whole number of days: 30 or more, or 0 to keep entries until removed (received ${text.slice(0, 20)})` }
  const days = Number(text)
  if (days !== 0 && days < 30) return { problem: `SLATEBOX_AUDIT_RETENTION_DAYS is at least 30 days, or 0 to keep entries until removed (received ${days})` }
  return { days }
}

// SLATEBOX_REVIEW_RETENTION_DAYS → the days signed-off diagram versions are kept
// (settings.attestations.retentionDays): unset 730, a whole number of 730 or more, or 0 to keep them until removed.
// → { days } or { problem }.
export function reviewRetention(value) {
  if (value === undefined || value === null || value === '') return { days: 730 }
  const text = String(value).trim()
  if (!/^\d{1,6}$/.test(text)) return { problem: `SLATEBOX_REVIEW_RETENTION_DAYS is a whole number of days: 730 or more, or 0 to keep signed-off versions until removed (received ${text.slice(0, 20)})` }
  const days = Number(text)
  if (days !== 0 && days < 730) return { problem: `SLATEBOX_REVIEW_RETENTION_DAYS is at least 730 days (24 months), or 0 to keep signed-off versions until removed (received ${days})` }
  return { days }
}

// Where this container runs, for Admin › Updates: on Kubernetes (every pod has KUBERNETES_SERVICE_HOST)
// the installer's StatefulSet names its one pod <install>-0, so the upgrade command can name the install.
export function runtimeFacts(env = process.env, host = hostname()) {
  if (!env.KUBERNETES_SERVICE_HOST) return { runtime: 'docker' }
  const name = /^([a-z0-9]([a-z0-9-]*[a-z0-9])?)-\d+$/.exec(String(host || ''))?.[1] || null
  return { runtime: 'kubernetes', ...(name ? { install: name } : {}) }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (process.argv[2] !== '--json') {
    process.stderr.write('Usage: slatebox settings --json\n')
    process.exit(2)
  }
  process.stdout.write(`${JSON.stringify({ settings: [...SETTINGS, ...DATABASE_SETTINGS], providerKey: PROVIDER_KEY.source, commands: COMMANDS })}\n`)
}

// SLATEBOX_TELEMETRY, DO_NOT_TRACK and SLATEBOX_INSTALL_METHOD → settings.selfHosted.telemetry:
// { on, method }. Off with SLATEBOX_TELEMETRY 0, off, false or no, or DO_NOT_TRACK set to anything but
// empty, 0 or false. → { on, method } or { problem } (the sentence configure.mjs stops with).
export const INSTALL_METHODS = Object.freeze(['npx', 'docker', 'compose'])
export function telemetrySetting({ telemetry, doNotTrack, method } = {}) {
  const t = typeof telemetry === 'string' ? telemetry.trim() : ''
  if (t && !/^(0|1|on|off|true|false|yes|no)$/i.test(t)) return { problem: `SLATEBOX_TELEMETRY is on or off (received ${t.slice(0, 20)})` }
  const m = typeof method === 'string' ? method.trim() : ''
  if (m && !INSTALL_METHODS.includes(m)) return { problem: `SLATEBOX_INSTALL_METHOD is ${INSTALL_METHODS.join(', ')} (received ${m.slice(0, 20)})` }
  const dnt = typeof doNotTrack === 'string' && doNotTrack.trim() !== '' && !/^(0|false)$/i.test(doNotTrack.trim())
  const off = /^(0|off|false|no)$/i.test(t) || dnt
  return { on: !off, method: m || 'docker', why: off ? (dnt && !/^(0|off|false|no)$/i.test(t) ? 'DO_NOT_TRACK' : 'SLATEBOX_TELEMETRY') : null }
}
