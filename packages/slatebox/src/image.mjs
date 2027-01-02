// Which image to run, pinned to something that cannot change underneath an
// install, and what that image accepts.
import { capabilitiesFromProbe, LEGACY_SETTINGS } from './ai/settings-adapter.mjs'
import { EXIT, InstallError } from './errors.mjs'
import { reasonOf } from './failure.mjs'

/**
 * Each release of this package installs one image: the public multi-arch
 * index on GHCR, by its digest, so `npx slatebox@x.y.z install` always
 * installs the same bytes. Give --image or --image-archive to install a local
 * build instead (self-host/build-image.sh).
 */
export const DEFAULT_REPOSITORY = 'ghcr.io/slatebox/slatebox'
// 0.2.0 added the team-address tunnel (cloudflared); 0.2.1 the self-host fixes and team moves;
// 0.2.2 adds SSO accounts joining the setup team as members (SSO slice 1) and the Help and
// support menu; 2.1.0 is the first image GitHub builds and signs from a release tag (the image
// version now equals the app version) and adds `slatebox updates` (automatic updates); 2.1.2
// rewrites the host updater after each update; 2.1.4 has free integrations, About you, voice, passkeys
// and room-bound relay tokens; 2.2.1 has per-team single sign-on, SCIM 2.0 and the activity log
// (SLATEBOX_AUDIT_RETENTION_DAYS); 2.9.1 has invite-only sign-up and phones (SLATEBOX_SIGNUP,
// SLATEBOX_MOBILE), SLATEBOX_SSO_ADMIN_PUBLIC, review retention, courses and badges and the
// exec-first MCP; 2.17.12 adds the shared library copied from
// Slatebox Cloud (SLATEBOX_LIBRARY_SYNC, SLATEBOX_LIBRARY_ORIGIN); 2.17.16 adds the anonymous install count
// (SLATEBOX_TELEMETRY, SLATEBOX_INSTALL_METHOD); 2.20.0 is the release Slatebox Cloud runs (same settings and
// commands as 2.17.16); 2.22.0, 2.24.0, 2.26.0, 2.27.0, 2.31.0, 2.37.0, 2.42.0, 2.44.0, 2.45.0, 2.46.0 and 2.47.1 likewise (self-host/rootfs unchanged since 2.20.0). PINNED_DIGEST is the published
// multi-arch index of ghcr.io/slatebox/slatebox:2.105.1 (linux/amd64 and linux/arm64), built and
// signed by GitHub from the v2.105.1 tag; `npm publish` refuses to run without it, and
// test/publish-pin.test.mjs fails when PINNED_TAG falls more than one minor behind the app version
// (the root package.json).
export const PINNED_TAG = '2.105.1'
export const PINNED_DIGEST = 'sha256:ef1369138f51347707769bda52e1f999f6c97e57a47ac10a8180bf9b062b6a0b'
export const DEFAULT_IMAGE = PINNED_DIGEST ? `${DEFAULT_REPOSITORY}@${PINNED_DIGEST}` : `${DEFAULT_REPOSITORY}:${PINNED_TAG}`

// What the pinned image accepts: its own `slatebox settings --json` (self-host/rootfs/opt/slatebox/
// lib/settings.mjs at the revision it was built from). A plan for the pinned image on a machine
// that has not pulled it yet is then the real plan (a team address, several AI providers), not a
// guess from an older image. The image is still probed after it is pulled, and that answer wins.
export const PINNED_CAPABILITIES = Object.freeze({
  settings: Object.freeze([
    'SLATEBOX_URL', 'SLATEBOX_HTTPS', 'SLATEBOX_ACME_CA', 'SLATEBOX_MAIL_URL', 'SLATEBOX_MAIL_FROM', 'SLATEBOX_AI_KEY',
    'SLATEBOX_AI_URL', 'SLATEBOX_AI_MODEL', 'SLATEBOX_AI_CONFIG', 'SLATEBOX_AI_PROVIDERS', 'SLATEBOX_AI_DEFAULT', 'SLATEBOX_AI_OWN_PROVIDERS',
    'SLATEBOX_AI_PRIVATE_ENDPOINTS', 'SLATEBOX_SETTINGS', 'SLATEBOX_SSO', 'SLATEBOX_SSO_ONLY', 'SLATEBOX_SSO_ADMIN', 'SLATEBOX_SSO_DEFAULT_ROLE',
    'SLATEBOX_SSO_DOMAINS', 'SLATEBOX_SSO_ADMIN_PUBLIC', 'SLATEBOX_MOBILE', 'SLATEBOX_SIGNUP', 'SLATEBOX_KEY_ENCRYPTION_KEY', 'SLATEBOX_TUNNEL_TOKEN',
    'SLATEBOX_LICENSE', 'SLATEBOX_LICENSE_FILE', 'SLATEBOX_UPDATES', 'SLATEBOX_UPDATE_FEED', 'SLATEBOX_LIBRARY_SYNC', 'SLATEBOX_LIBRARY_ORIGIN',
    'SLATEBOX_AUDIT_RETENTION_DAYS', 'SLATEBOX_REVIEW_RETENTION_DAYS', 'SLATEBOX_TELEMETRY', 'SLATEBOX_INSTALL_METHOD',
    'SLATEBOX_REPO_MAP', 'SLATEBOX_REPO_MAP_BLOCKED', 'SLATEBOX_PICTURE_SEARCH', 'SLATEBOX_LINK_TOOLS', 'MONGO_URL', 'MONGO_OPLOG_URL',
  ]),
  commands: Object.freeze(['backup', 'restore', 'password-link', 'setup-link', 'health', 'version', 'sso', 'ai', 'settings', 'tunnel', 'updates', 'restore-on-start']),
  source: 'pinned',
})

/** Is this reference the image this release pins (by digest, or by its tag while unpinned)? */
export const isPinnedImage = ref => Boolean(ref) && (ref === DEFAULT_IMAGE || (PINNED_DIGEST !== null && ref === `${DEFAULT_REPOSITORY}@${PINNED_DIGEST}`))

/** Does this reference name a registry (so a digest reference can be pulled elsewhere)? */
export function hasRegistry(ref) {
  const first = ref.split('/')[0]
  return ref.includes('/') && (first.includes('.') || first.includes(':') || first === 'localhost')
}

export const repositoryOf = ref => ref.replace(/@sha256:[a-f0-9]{64}$/, '').replace(/:[^/:]+$/, '')

/** A tag (it can move), as opposed to a digest reference or an image ID. */
export const isTag = ref => !ref.includes('@sha256:') && !/^sha256:[a-f0-9]{64}$/.test(ref)

/** The image as it is on the host now, or null. Never pulls. */
export async function inspectImage(docker, ref) {
  const inspected = await docker(['image', 'inspect', '--format', '{{json .}}', ref])
  return inspected.code === 0 ? JSON.parse(inspected.stdout) : null
}

/** The pinned description of an inspected image. */
export function pinImage(wanted, info) {
  const id = info.Id
  let pinned = id
  if (wanted.includes('@sha256:')) pinned = wanted
  else if (hasRegistry(wanted)) {
    const repository = repositoryOf(wanted)
    pinned = (info.RepoDigests || []).find(digest => digest.startsWith(`${repository}@`)) || id
  }
  return { ref: wanted, pinned, id, created: info.Created, labels: info.Config?.Labels || {}, architecture: info.Architecture || null }
}

// What docker pull says when this machine cannot reach the registry at all, or the link dropped.
const OFFLINE = /no such host|dial tcp|i\/o timeout|network is unreachable|connection refused|TLS handshake timeout|temporary failure in name resolution|could not resolve|server misbehaving|Client\.Timeout/i
// What a retry can fix: the link dropped or stalled part way (Docker keeps the layers it finished).
// What no retry fixes (failure.mjs codes).
const FINAL = ['pull_denied', 'disk_full', 'arch_unsupported', 'cpu_unsupported']
const TRANSIENT = new RegExp(`${OFFLINE.source}|unexpected EOF|connection reset by peer|request canceled|http2: server sent GOAWAY|503 Service Unavailable|502 Bad Gateway|504 Gateway`, 'i')

/** How long one docker pull may run: SLATEBOX_PULL_TIMEOUT_MINUTES (1 to 600), else 60 minutes. */
export function pullTimeoutMs(env = {}) {
  const minutes = Number(env.SLATEBOX_PULL_TIMEOUT_MINUTES)
  return Number.isFinite(minutes) && minutes >= 1 && minutes <= 600 ? Math.round(minutes * 60_000) : 60 * 60_000
}

function unavailable(wanted, why, { timedOut = false, minutes = 60 } = {}) {
  const registry = hasRegistry(wanted) ? wanted.split('/')[0] : 'Docker Hub'
  const reason = timedOut ? 'pull_timeout' : reasonOf(why)
  if (reason === 'pull_timeout') {
    return new InstallError(EXIT.PRECONDITION,
      `The image ${wanted} did not finish downloading in ${minutes} minutes. Nothing was changed. Run the same command again: the layers already downloaded are kept.`,
      { image: wanted, reason })
  }
  if (reason === 'disk_full') {
    return new InstallError(EXIT.PRECONDITION,
      `The image ${wanted} could not be stored: Docker is out of disk space (${why}). Nothing was changed.`,
      { image: wanted, reason })
  }
  if (reason === 'network' || OFFLINE.test(why || '')) {
    return new InstallError(EXIT.PRECONDITION,
      `The image ${wanted} could not be downloaded: this computer cannot reach ${registry} (${why}). Nothing was changed. ` +
      'Check the internet connection (and any proxy or firewall), then run the same command again.' +
      (wanted.startsWith(DEFAULT_REPOSITORY) ? ' To install a local build instead, give --image <name> or --image-archive <file.tar>.' : ''),
      { image: wanted, offline: true, reason: 'network' })
  }
  return new InstallError(EXIT.PRECONDITION,
    `The image ${wanted} is not available: ${why}\n` +
    (wanted.startsWith(DEFAULT_REPOSITORY) ? 'The public image needs no login: check that this machine can reach ghcr.io (or that the --to version exists), then try again. To install a local build instead, give --image <name> or --image-archive <file.tar>.' : 'Check the name, or log in to its registry with docker login.'),
    { image: wanted, ...(reason !== 'unknown' ? { reason } : {}) })
}

/**
 * For an upgrade: fetch a tag again, because a cached tag says nothing about
 * what the registry has now. When the registry cannot be reached and a copy is
 * already on the host, that copy is used and the person is told.
 */
export async function refreshTag(docker, ref, step, { env = {} } = {}) {
  if (!isTag(ref)) return
  step('image', 'start', `Fetching ${ref} to see whether it is newer`)
  const timeout = pullTimeoutMs(env)
  const pulled = await docker(['pull', ref], { timeout })
  if (pulled.code === 0) return
  const why = pulled.stderr.trim().split('\n').pop()
  if (!(await inspectImage(docker, ref))) throw unavailable(ref, why, { timedOut: pulled.code === 124, minutes: Math.round(timeout / 60_000) })
  step('image', 'warn', `${ref} could not be pulled (${why}); using the copy already on the host.`)
}

const ARCH = { x86_64: 'amd64', amd64: 'amd64', aarch64: 'arm64', arm64: 'arm64' }
export const normalArch = arch => ARCH[String(arch || '').trim()] || String(arch || '').trim() || null

/** Refuse an image built for another processor than the host's (or the cluster nodes'). */
export function checkArch(image, hostArch, where) {
  const want = normalArch(image.architecture)
  const have = [].concat(hostArch || []).map(normalArch).filter(Boolean)
  if (!want || !have.length || have.includes(want)) return
  throw new InstallError(EXIT.PRECONDITION, `The image ${image.ref} is built for ${want}, but ${where} is ${[...new Set(have)].join(' and ')}. Use an image built for ${[...new Set(have)].join(' or ')} (docker buildx build --platform linux/${have[0]}).`)
}

/**
 * Make the image available to a Docker host and pin it.
 * @param {(args: string[], options?: object) => Promise<{code:number,stdout:string,stderr:string}>} docker docker on the target host
 * @param {{ref?: string, archive?: string, loadArchive?: (file: string) => Promise<{code:number,stdout:string,stderr:string}>, step: Function}} options
 * @returns {Promise<{ref: string, pinned: string, id: string, created?: string, labels: object}>}
 */
export async function resolveImage(docker, { ref, archive, loadArchive, step, env = {}, pull = {} }) {
  let wanted = ref || DEFAULT_IMAGE
  if (archive) {
    step('image', 'start', `Loading the image from ${archive}`)
    const loaded = await loadArchive(archive)
    if (loaded.code !== 0) throw new InstallError(EXIT.PRECONDITION, `The image archive ${archive} could not be loaded: ${loaded.stderr.trim()}`)
    const named = /Loaded image: (\S+)/.exec(loaded.stdout)
    const id = /Loaded image ID: (sha256:[a-f0-9]{64})/.exec(loaded.stdout)
    if (!ref) wanted = named?.[1] || id?.[1]
    if (!wanted) throw new InstallError(EXIT.PRECONDITION, `The image archive ${archive} did not name an image.`)
  }
  let info = await inspectImage(docker, wanted)
  if (!info) {
    const timeout = pullTimeoutMs(env)
    const pulled = await pullWithProgress(docker, wanted, step, { timeout, ...pull })
    if (pulled.code !== 0) throw unavailable(wanted, lastLineOf(pulled.stderr), { timedOut: pulled.timedOut, minutes: Math.round(timeout / 60_000) })
    info = await inspectImage(docker, wanted)
    if (!info) throw new InstallError(EXIT.PRECONDITION, `The image ${wanted} was pulled but cannot be inspected.`)
  }
  return pinImage(wanted, info)
}

const lastLineOf = text => String(text || '').trim().split('\n').pop()

/** docker pull's layer lines (without a terminal it prints one per change): how many layers, how many done. */
export function layerProgress() {
  const seen = new Set(), done = new Set()
  let rest = ''
  return {
    feed(text) {
      const lines = (rest + text).split(/\r?\n/)
      rest = lines.pop()
      for (const line of lines) {
        const match = /^([0-9a-f]{12}): (Pulling fs layer|Waiting|Downloading|Verifying Checksum|Download complete|Extracting|Pull complete|Already exists)/.exec(line.trim())
        if (!match) continue
        seen.add(match[1])
        if (match[2] === 'Pull complete' || match[2] === 'Already exists') done.add(match[1])
      }
    },
    get total() { return seen.size },
    get done() { return done.size },
  }
}

const seconds = ms => Math.max(1, Math.round(ms / 1000))

/**
 * docker pull, saying so first and then every so often while it runs (the first pull of the
 * one-container image is about 700 MB), so a long download never looks like a hang: how many layers
 * are done, and for how long it has run. A download that drops part way (the link, a registry
 * hiccup) is tried again after a pause (10 s, then 30 s), at most `attempts` times in all; Docker
 * keeps the layers it finished, so a retry fetches only the rest. Each try may run `timeout` ms.
 * → the last docker result, with timedOut when that try ran out of time.
 */
export async function pullWithProgress(docker, ref, step, { every = 15_000, timeout = 60 * 60_000, attempts = 3, pauses = [10_000, 30_000], sleep = ms => new Promise(resolve => setTimeout(resolve, ms)), now = Date.now } = {}) {
  step('image', 'start', `Downloading ${ref} (about 700 MB the first time; later installs and upgrades fetch only what changed)`)
  const started = now()
  const layers = layerProgress()
  const progress = () => (layers.total ? `${layers.done} of ${layers.total} layers done, ` : '')
  const timer = setInterval(() => step('image', 'start', `Still downloading the image (${progress()}${seconds(now() - started)}s so far)`), every)
  timer.unref?.()
  try {
    for (let attempt = 1; ; attempt++) {
      const pulled = await docker(['pull', ref], { timeout, onStdout: text => layers.feed(text) })
      if (pulled.code === 0) {
        step('image', 'ok', `Downloaded the image in ${seconds(now() - started)}s`)
        return pulled
      }
      const why = lastLineOf(pulled.stderr)
      if (pulled.code === 124) return { ...pulled, timedOut: true }
      // Not a refusal, a full disk or the wrong processor, even when the line also names the link.
      if (attempt >= attempts || !TRANSIENT.test(why) || FINAL.includes(reasonOf(why))) return pulled
      const pause = pauses[Math.min(attempt - 1, pauses.length - 1)] ?? 10_000
      step('image', 'warn', `The download stopped (${why}). Trying again in ${seconds(pause)}s (try ${attempt + 1} of ${attempts}); the layers already downloaded are kept.`)
      await sleep(pause)
    }
  } finally {
    clearInterval(timer)
  }
}

/** What an image is known to accept before it is on this machine: the pinned image's own list, else the oldest image's. */
export const knownCapabilities = ref => (isPinnedImage(ref || DEFAULT_IMAGE) ? PINNED_CAPABILITIES : FALLBACK_CAPABILITIES)

/** What the image accepts, read from the image (no network, nothing kept). */
export async function probeImage(docker, image) {
  const base = ['run', '--rm', '--network', 'none']
  const settingsJson = await docker([...base, '--entrypoint', '/opt/slatebox/bin/slatebox', image, 'settings', '--json'])
  if (settingsJson.code === 0) {
    const caps = capabilitiesFromProbe({ settingsJson: settingsJson.stdout })
    if (caps) return caps
  }
  // Older images: the usage text lists the commands, and configure.mjs refuses
  // an unknown SLATEBOX_ name with the list of every name it accepts.
  const usage = settingsJson.stderr
  const configure = await docker([...base, '-e', 'SLATEBOX_INSTALLER_PROBE=1', '--entrypoint', 'node', image, '/opt/slatebox/lib/configure.mjs'])
  const caps = capabilitiesFromProbe({ configureOutput: configure.stdout + configure.stderr, usage })
  if (!caps) {
    throw new InstallError(EXIT.PRECONDITION, `${image} does not look like a Slatebox image (it does not list its settings). Give the one-container image, ghcr.io/slatebox/slatebox.`)
  }
  return caps
}

/** MongoDB 8.0 needs AVX (x86-64) or ARMv8.2-A; the image's own mongod is the authority. */
export async function checkCpu(docker, image) {
  const result = await docker(['run', '--rm', '--network', 'none', '--entrypoint', 'mongod', image, '--version'])
  if (/exec format error/i.test(result.stderr)) {
    throw new InstallError(EXIT.PRECONDITION, `${image} is built for another processor architecture than this host ("exec format error"). Use an image built for this host's architecture.`)
  }
  if (result.code === 132 || /Illegal instruction/i.test(result.stderr)) {
    throw new InstallError(EXIT.PRECONDITION, 'This processor cannot run MongoDB 8.0, which Slatebox includes: it needs AVX on Intel/AMD (2011 or newer) or ARMv8.2-A on ARM (Raspberry Pi 5, Graviton 2, Apple silicon).')
  }
  return result.code === 0
}

export const FALLBACK_CAPABILITIES = Object.freeze({ settings: [...LEGACY_SETTINGS], commands: ['backup', 'restore', 'password-link', 'health', 'version', 'sso'], source: 'assumed' })
