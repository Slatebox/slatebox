// `slatebox tunnel`: your own Cloudflare Tunnel on an install (status, a new connector token, off),
// and what moving an existing install to another address breaks (said in the plan of the move).
import { EXIT, InstallError } from './errors.mjs'
import { probeAddress } from './phones.mjs'
import { notATunnelToken, pasteSteps, tunnelTokenInfo } from './targets/cloudflare.mjs'
import { resolveRef } from './secrets.mjs'
import { runAs } from './invocation.mjs'

export const TUNNEL_USAGE = 'tunnel [status | token | off]'

/**
 * An installed install whose address moves to another host name: { from, to, warning }, or null. The data stays; what is
 * tied to the old address stops working there.
 */
export function addressChange(record, answers) {
  const from = record?.state === 'installed' ? record.address?.url : null
  const to = answers?.address?.url
  if (!from || !to || from === to) return null
  let fromHost = null, toHost = null
  try { fromHost = new URL(from).hostname; toHost = new URL(to).hostname } catch { return null }
  // Another port on the same name (this computer's port) keeps passkeys; a team address moved to
  // another team address is a rename (slatebox rename), which says so itself.
  if (fromHost === toHost) return null
  if (record.address?.team && answers.address?.team) return null
  const warning = `Moving "${answers.name}" from ${from} to ${to} keeps every slate, file and account, but what is tied to ${fromHost} stops working: ` +
    'passkeys (people sign in with a password or SSO once, then add a new one), share, canvas and present links sent before, ' +
    'connected apps, agents and MCP connections (they connect again), single sign-on redirects in your identity provider (add the new address), ' +
    `and phones and open tabs on the old address (live editing moves to ${to}/live). Choose the address once if you can.`
  return { from, to, warning }
}

/** slatebox tunnel [status | token | off] for an install with its own Cloudflare Tunnel. */
export async function tunnelCommand(ctx, record, sub, flags, { reapply, status, localAddress }) {
  const own = record.address?.tunnel
  const name = record.name === 'slatebox' ? '' : ` --name ${record.name}`
  if (!own) {
    if (!sub || sub === 'status') {
      ctx.out.event({ event: 'done', name: record.name, tunnel: null, address: record.address?.url })
      ctx.out.say(record.address?.team
        ? `"${record.name}" uses the team address ${record.address.url}: see ${runAs()} status and ${runAs()} address.`
        : `"${record.name}" has no Cloudflare Tunnel of its own; it is at ${record.address?.url}. Add one with: ${runAs()} install --cloudflare-tunnel <host>${name}`)
      return 0
    }
    throw new InstallError(EXIT.USAGE, `"${record.name}" has no Cloudflare Tunnel of its own. Add one with: ${runAs()} install --cloudflare-tunnel <host>${name}`)
  }
  if (!sub || sub === 'status') {
    const current = await status(record)
    const answers = await probeAddress(ctx, record.address.url)
    const result = { name: record.name, address: record.address.url, host: own.host, tunnel: current.tunnel ?? null, health: current.health, outside: answers.ok ? 'ok' : answers.problem }
    ctx.out.event({ event: 'done', ...result })
    if (!ctx.json) {
      const t = current.tunnel
      ctx.out.say(`Tunnel      ${t ? (t.ready ? `connected (${t.connections} connection${t.connections === 1 ? '' : 's'})` : t.state === 'failed' ? `refused by Cloudflare: ${runAs()} tunnel token gives it a new token` : 'not connected') : 'unknown (this image cannot say)'}`)
      ctx.out.say(`Address     ${record.address.url}: ${answers.ok ? 'answers as this Slatebox from outside' : answers.problem}`)
    }
    return answers.ok && current.health === 'healthy' ? 0 : EXIT.PRECONDITION
  }
  if (sub === 'token') {
    // A new connector token (Cloudflare: the tunnel's Refresh token, or a new tunnel), from a file,
    // a variable, or typed hidden; checked, stored in the secrets, never shown.
    const ref = flags['cloudflare-tunnel-token-file'] ? `file:${flags['cloudflare-tunnel-token-file']}` : flags['cloudflare-tunnel-token-env'] ? `env:${flags['cloudflare-tunnel-token-env']}` : 'prompt'
    if (ref === 'prompt' && !(ctx.interactive && ctx.prompt)) throw new InstallError(EXIT.NEEDS_INPUT, 'Give the new connector token with --cloudflare-tunnel-token-file <path> or --cloudflare-tunnel-token-env <NAME> (it is never taken from the command line itself).')
    if (ref === 'prompt') for (const line of pasteSteps(own.host)) ctx.stderr.write(`  ${line}\n`)
    const value = await resolveRef(ref, { env: ctx.env, ask: () => ctx.prompt.secret('Paste the tunnel\'s new connector token (not shown)') })
    if (!value) throw new InstallError(EXIT.NEEDS_INPUT, `The connector token from ${ref} is empty or unreadable.`)
    const info = tunnelTokenInfo(value)
    if (!info) throw new InstallError(EXIT.USAGE, notATunnelToken(value))
    ctx.redactor.add(value)
    ctx.tunnelToken = value
    // The secrets take the new token this run (ctx.tunnelToken wins over the stored one); the
    // record keeps 'stored'.
    const done = await reapply(ctx, { ...record, address: { ...record.address, tunnel: { host: own.host, token: 'stored', api: null } } })
    ctx.out.event({ event: 'done', ...done, tunnelId: info.tunnelId })
    ctx.out.say(`${done.address} now uses Cloudflare Tunnel ${info.tunnelId}.`)
    return 0
  }
  if (sub === 'off') {
    const done = await reapply(ctx, { ...record, address: localAddress(record) })
    ctx.out.event({ event: 'done', ...done, tunnel: null })
    ctx.out.say(`"${record.name}" now answers only at ${done.address}. The tunnel and its DNS record are still in your Cloudflare account: delete them there (Networks › Tunnels) to end them for good.`)
    return 0
  }
  throw new InstallError(EXIT.USAGE, `Usage: slatebox ${TUNNEL_USAGE}`)
}
