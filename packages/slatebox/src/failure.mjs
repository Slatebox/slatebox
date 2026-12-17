// Why an install or upgrade stopped, as one short code from a fixed list, with a plain next step and
// a link to its troubleshooting entry. The install count's failure ping carries the code, the
// Docker version (major.minor) and a free-disk range, and nothing else: no path, host name, address,
// user name or message text ever leaves this computer (telemetry.mjs pingBody).
//
// 2026-12-17: an install in Brazil (0.8.1, linux x64) stopped at the 'image' step after 4.5 minutes
// and the ping said only "image". These codes say which of the known causes it was.
import { InstallError, EXIT } from './errors.mjs'

export const TROUBLESHOOTING = 'https://docs.slatebox.com/installation/install-with-docker/'

/** Every reason code, and the one next step the installer prints for it. Docs: install-with-docker.md#<code>. */
export const NEXT_STEPS = Object.freeze({
  docker_missing: 'Install Docker and start it (on a server over SSH, --install-docker does it for you), then run the same command again.',
  docker_not_running: 'Start Docker (Docker Desktop, OrbStack, colima start, or sudo systemctl start docker), then run the same command again.',
  docker_permission: 'Let your user run docker (sudo usermod -aG docker $USER, then log out and in), or use rootless Docker, then run the same command again.',
  pull_timeout: 'The download did not finish in time. Run the same command again: layers already downloaded are kept. On a slow link, set SLATEBOX_PULL_TIMEOUT_MINUTES=120.',
  pull_denied: 'The registry refused the image. Check the name or --to version, or run docker logout ghcr.io (a stale login is refused), then run the same command again.',
  disk_full: 'Docker is out of disk space. Free at least 5 GB where Docker keeps images (docker system prune removes what nothing uses), then run the same command again.',
  arch_unsupported: 'Slatebox runs on 64-bit Intel/AMD (amd64) or ARM (arm64). Use a machine or virtual machine of that type.',
  cpu_unsupported: 'This processor cannot run MongoDB 8.0 (it needs AVX on Intel/AMD). On a virtual machine, pass the host CPU type through (for example cpu: host), or use another machine.',
  network: 'This computer could not reach the registry. Check the internet connection, proxy or firewall (ghcr.io and pkg-containers.githubusercontent.com on port 443), then run the same command again.',
  port_in_use: 'Another program uses that port. Stop it, or choose another port with --port <number>.',
  image_invalid: 'The image is not a Slatebox image, or its download is damaged. Run docker image rm on it, then run the same command again.',
  unknown: 'Run the same command again with --debug to see each command, and open an issue with the output: https://github.com/Slatebox/slatebox/issues',
})
export const REASONS = Object.freeze(Object.keys(NEXT_STEPS))

/** The troubleshooting link for a reason code. */
export const helpLink = reason => `${TROUBLESHOOTING}#${REASONS.includes(reason) ? reason : 'unknown'}`

// What Docker and the installer say, mapped to a code. Order matters: "no space left on device"
// can come wrapped in a network-looking line, and a refused pull can mention a timeout.
const RULES = [
  ['disk_full', /no space left on device|disk quota exceeded|GB free; (Slatebox|the new image) needs|needs at least \d+ GB/i],
  ['cpu_unsupported', /cannot run MongoDB 8\.0|Illegal instruction/i],
  ['arch_unsupported', /exec format error|no matching manifest for|is built for \S+, but|Slatebox runs on 64-bit|Slatebox needs amd64 or arm64/i],
  ['docker_permission', /permission denied while trying to connect to the Docker daemon|docker\.sock: connect: permission denied/i],
  ['docker_not_running', /Cannot connect to the Docker daemon|Is the docker daemon running|Docker is not running|error during connect/i],
  ['docker_missing', /Docker is not installed|docker is not installed|docker: command not found|docker: not found/i],
  ['port_in_use', /port is already allocated|address already in use|Port \d+( and \d+)? on .* (is|are) taken/i],
  ['pull_denied', /pull access denied|denied: |: denied\b|unauthorized|403 Forbidden|toomanyrequests|manifest unknown|not found: manifest|repository does not exist|[\w.-]+\/[\w./-]+:[\w.-]+: not found/i],
  ['pull_timeout', /did not finish downloading in|download timed out/i],
  ['network', /no such host|dial tcp|i\/o timeout|network is unreachable|connection refused|TLS handshake timeout|temporary failure in name resolution|could not resolve|server misbehaving|Client\.Timeout|unexpected EOF|connection reset by peer|request canceled|cannot reach|GOAWAY|50[234] (Service Unavailable|Bad Gateway|Gateway Time-?out)/i],
  ['image_invalid', /does not look like a Slatebox image|could not be loaded|was pulled but cannot be inspected|did not name an image|filesystem layer verification failed|digest mismatch/i],
]

/** The reason code for some text from Docker or the installer, or 'unknown'. */
export function reasonOf(text) {
  const value = String(text || '')
  for (const [reason, pattern] of RULES) if (pattern.test(value)) return reason
  return 'unknown'
}

/**
 * The reason code for an error that stopped a run: the one its thrower set (details.reason), else
 * read from what it found (details) or said (its message).
 */
export function failureReason(error) {
  const details = error?.details || {}
  if (REASONS.includes(details.reason)) return details.reason
  if (details.docker === 'missing') return 'docker_missing'
  if (details.docker === 'stopped') return reasonOf(error?.message) === 'docker_permission' ? 'docker_permission' : 'docker_not_running'
  if (details.arch) return 'arch_unsupported'
  if (details.diskGb !== undefined || details.dockerDiskGb !== undefined || details.backupDiskGb !== undefined) return 'disk_full'
  if (details.field === 'address.port') return 'port_in_use'
  const said = reasonOf(error?.message)
  if (said !== 'unknown') return said
  if (details.offline) return 'network'
  return 'unknown'
}

/**
 * Whether a stopped run gets a reason and a next step: only an install or upgrade (when the command
 * is given; status, logs, backup... say what to do in their own message), and not a usage error, a
 * question, or a cancel.
 */
export function explains(error, command) {
  if (command !== undefined && !['install', 'upgrade'].includes(command)) return false
  if (!(error instanceof InstallError)) return true
  return ![EXIT.USAGE, EXIT.NEEDS_INPUT, EXIT.CANCELLED].includes(error.exitCode)
}

/** The lines printed after the error: what to do, and where to read more. */
export function nextLines(reason) {
  return [`  Next: ${NEXT_STEPS[reason] || NEXT_STEPS.unknown}`, `  Help: ${helpLink(reason)}`]
}

/** The Docker version as the ping takes it: major.minor only (29.4.0 -> 29.4), or null. */
export function dockerVersionBucket(version) {
  const match = /^v?(\d{1,3})\.(\d{1,3})(?:[.\-+~]|$)/.exec(String(version || '').trim())
  return match ? `${Number(match[1])}.${Number(match[2])}` : null
}

export const DISK_BUCKETS = Object.freeze(['0-5', '5-20', '20-100', '100+'])

/** Free disk in GB as a range, or null when it is not known. */
export function diskBucket(gb) {
  if (gb === null || gb === undefined || gb === '') return null
  const n = Number(gb)
  if (!Number.isFinite(n) || n < 0) return null
  if (n < 5) return '0-5'
  if (n < 20) return '5-20'
  if (n < 100) return '20-100'
  return '100+'
}
