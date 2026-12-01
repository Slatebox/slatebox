// The Slatebox phone app and your own server: the pairing page's address and its QR code at the end
// of an install, the check that the address answers as this Slatebox from outside (the phone
// insists that the OAuth issuer is exactly the address it was given), and `slatebox phones`.
//
// The phone never touches the database: it uses the install's own https address (OAuth sign-in,
// /api/v1 and the read-only /live relay). Phones are free on every install.
import { phonesAndSignup } from './answers.mjs'
import { EXIT, InstallError } from './errors.mjs'
import { runAs } from './invocation.mjs'

export const PHONES_USAGE = 'phones [on | off | qr | status]'

/** The page a phone opens (no secret in it): https://<host>/mobile. */
export const pairingUrl = url => `${new URL(url).origin}/mobile`

/**
 * What /.well-known/oauth-authorization-server answers at the address, from here (through
 * Cloudflare when tunneled). → { ok: true } or { ok: false, problem } with the likely cause.
 */
export async function probeAddress(ctx, url) {
  const origin = new URL(url).origin
  const where = `${origin}/.well-known/oauth-authorization-server`
  let response
  try {
    response = await ctx.fetch(where, { redirect: 'manual', signal: AbortSignal.timeout(8000) })
  } catch (error) {
    return { ok: false, problem: `${origin} does not answer from here (${error.cause?.code || error.message}). Check the address's DNS, and that the tunnel or proxy is up.` }
  }
  const type = String(response.headers?.get?.('content-type') || '')
  const location = String(response.headers?.get?.('location') || '')
  const body = await response.text().catch(() => '')
  if ([301, 302, 303, 307, 308].includes(response.status) && /cloudflareaccess\.com|\/cdn-cgi\/access\//.test(location)) {
    return { ok: false, problem: `Cloudflare Access is in front of ${origin}: the phone app and agents cannot sign in through its login page. Leave Slatebox's address out of Access (Slatebox has its own sign-in).` }
  }
  if (response.status === 530 || /error code:? 1033\b/i.test(body)) {
    return { ok: false, problem: `Cloudflare cannot reach a connector for ${origin} (530/1033): the tunnel is not connected. See ${runAs()} status and ${runAs()} logs --service tunnel.` }
  }
  if (response.status === 421) {
    return { ok: false, problem: `${origin} reached Slatebox under another name (421): the tunnel's or proxy's host header must be ${new URL(origin).host}, and SLATEBOX_URL must be ${origin}.` }
  }
  if (response.status === 502) {
    return { ok: false, problem: `${origin} answered 502: the tunnel or proxy does not reach Slatebox. Its service must be http://localhost:7070 (the container's one port).` }
  }
  if (!response.ok) return { ok: false, problem: `${where} answered HTTP ${response.status}.` }
  if (/text\/html/i.test(type) || /^\s*</.test(body)) {
    return { ok: false, problem: `${origin} answers with a web page instead of Slatebox's sign-in details: something in front of it (often Cloudflare Access, or a login proxy) intercepts requests. The phone app cannot sign in through it.` }
  }
  let issuer = null
  try { issuer = JSON.parse(body).issuer } catch { /* below */ }
  if (typeof issuer !== 'string') return { ok: false, problem: `${where} is not Slatebox's sign-in details.` }
  if (issuer.replace(/\/$/, '') !== origin) {
    return { ok: false, problem: `${origin} answers as ${issuer}. Phones sign in only when they are the same: set the address (SLATEBOX_URL) to ${origin}.` }
  }
  return { ok: true }
}

/** QR code lines for a terminal (none for --json, a pipe or an agent). */
async function qr(ctx, url) {
  if (!ctx.tty || ctx.json || ctx.agentMode) return []
  const locale = ctx.env?.LC_ALL || ctx.env?.LC_CTYPE || ctx.env?.LANG || ''
  const unicode = /UTF-?8/i.test(locale) || ctx.platform === 'darwin' || Boolean(ctx.env?.TERM_PROGRAM || ctx.env?.WT_SESSION)
  const { qrLines } = await import('./ui/qr.mjs')
  return qrLines(url, { unicode, color: false })
}

/**
 * After an install whose address phones can use: the outside check (a warning when it fails), and
 * the lines that point people at the phone app. Nothing for an address phones cannot use.
 */
export async function phoneLines(ctx, answers, { probe = true } = {}) {
  const state = phonesAndSignup(answers)
  if (!state.possible || !answers.address?.url) return []
  if (probe && state.internet) {
    const checked = await probeAddress(ctx, answers.address.url)
    if (checked.ok) ctx.out.step('phones', 'ok', `${answers.address.url} answers as this Slatebox from outside`)
    else ctx.out.step('phones', 'warn', checked.problem)
  }
  const name = answers.name === 'slatebox' ? '' : ` --name ${answers.name}`
  if (ctx.imageCaps && !ctx.imageCaps.settings?.includes('SLATEBOX_MOBILE')) return ['', `Phone app: this image predates it. ${runAs()} upgrade${name} gets one that has it.`]
  if (state.mobile === 'off') return ['', `Phone app: off. Turn it on with: ${runAs()} phones on${name}`]
  if (state.mobile === 'admin') return ['', `Phone app: off until an admin turns it on (Admin › Phones), or: ${runAs()} phones on${name}`]
  const page = pairingUrl(answers.address.url)
  return ['', `Phone app: on. Scan this on a phone, or open ${page}`, ...(await qr(ctx, page)),
    `Sign-up: ${state.signup === 'invite' ? 'invite only (admins invite from the Team page)' : 'anyone who can reach this address'}.`]
}

/**
 * slatebox phones [status | on | off | qr]. on and off change SLATEBOX_MOBILE through the change
 * path (plan, health check, rollback): reapply(record) applies a changed record.
 */
export async function phonesCommand(ctx, record, sub, { reapply }) {
  const state = phonesAndSignup(record)
  if (!sub || sub === 'status') {
    const status = { name: record.name, address: record.address?.url, mobile: state.mobile, signup: state.signup, pairing: state.possible ? pairingUrl(record.address.url) : null }
    ctx.out.event({ event: 'done', ...status })
    if (!ctx.json) {
      const shown = { on: 'on', off: `off (${runAs()} phones on)`, admin: 'off until an admin turns it on (Admin › Phones)', never: 'not possible at this address: phones need https and a public name (a team address, your own Cloudflare Tunnel or your own domain)' }[state.mobile]
      ctx.out.say(`Phone app   ${shown}`)
      ctx.out.say(`Sign-up     ${state.signup === 'invite' ? 'invite only' : 'anyone who can reach this address'}`)
      if (status.pairing) ctx.out.say(`Pairing     ${status.pairing}`)
    }
    return 0
  }
  if (sub === 'qr') {
    if (!state.possible) throw new InstallError(EXIT.PRECONDITION, `"${record.name}" is at ${record.address?.url}: phones need https and a public name. Add a team address: ${runAs()} install --team-address <name>`)
    const page = pairingUrl(record.address.url)
    ctx.out.event({ event: 'done', name: record.name, pairing: page })
    if (!ctx.json) {
      ctx.out.say(`Scan this on a phone, or open ${page}`)
      for (const line of await qr(ctx, page)) ctx.out.say(line)
    }
    return 0
  }
  if (sub === 'on' || sub === 'off') {
    if (sub === 'on' && !state.possible) throw new InstallError(EXIT.PRECONDITION, `"${record.name}" is at ${record.address?.url}: phones need https and a public name. Add a team address: ${runAs()} install --team-address <name>`)
    if (record.mobile === sub) {
      ctx.out.event({ event: 'done', name: record.name, mobile: sub, nothingToChange: true })
      ctx.out.say(`The phone app is already ${sub} for "${record.name}".`)
      return 0
    }
    const done = await reapply(ctx, { ...record, mobile: sub })
    ctx.out.event({ event: 'done', ...done, mobile: sub })
    ctx.out.say(sub === 'on'
      ? `The phone app is on for ${done.address}. Pairing page: ${pairingUrl(done.address)} (${runAs()} phones qr)`
      : `The phone app is off for ${done.address}: signed-in phones stop working at their next request.`)
    return 0
  }
  throw new InstallError(EXIT.USAGE, `Usage: slatebox ${PHONES_USAGE}`)
}
