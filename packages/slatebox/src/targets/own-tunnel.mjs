// Your own Cloudflare Tunnel during an install (the Docker and Kubernetes targets): the API way's
// one use of the Cloudflare API token, which is read, used and dropped here and never written.
import { EXIT, InstallError } from '../errors.mjs'
import { resolveRef } from '../secrets.mjs'
import { ensureTunnel } from './cloudflare.mjs'

/** Make or find the tunnel with the API token; sets ctx.tunnelToken for this run only. */
export async function ensureOwnTunnel(ctx, answers) {
  const { host, api } = answers.address.tunnel
  let apiToken = await resolveRef(api, { env: ctx.env })
  if (!apiToken) throw new InstallError(EXIT.NEEDS_INPUT, `The Cloudflare API token from ${api} is empty or unreadable. Set it and run again.`, { missing: [{ field: 'address.tunnel.api', question: `the Cloudflare API token (${api})`, flag: '--cloudflare-api-token-env <NAME>', default: null }] })
  ctx.redactor.add(apiToken)
  ctx.out.step('cloudflare', 'start', `Setting up ${host} in your Cloudflare account`)
  try {
    const made = await ensureTunnel({ fetch: ctx.fetch, apiToken, host, step: text => ctx.out.step('cloudflare', 'ok', text) })
    ctx.tunnelToken = made.token
    ctx.redactor.add(made.token)
    ctx.out.step('cloudflare', 'ok', `${made.created ? 'Made' : 'Reused'} Cloudflare Tunnel ${made.tunnelId} for ${host}${made.dns === 'created' ? ' and its DNS record' : ''}; the API token was not saved`)
    return made
  } finally {
    apiToken = null
  }
}
