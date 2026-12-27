// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// A person on this install connects a vendor account through Slatebox Cloud Connect (Slatebox's own
// registered app). The install's side of enterprise/server/connect-hub/broker.mjs:
//   start   a signed POST /connect/v1/oauth/start with the person's pseudonymous subject (never their
//           account id, email or name), this server's own state and the path to come back to. The
//           flow is tied to the person who started it and to their browser (binding, an HttpOnly
//           cookie the caller sets), and lives 10 minutes.
//   finish  the browser comes back with ?handoff=…&installState=…: the state must be this person's
//           and this browser's; the code is redeemed (signed, single use), the hand-off opened with
//           this server's own key, and the sign-in saved in the vault as via 'connect' with its
//           grantId and grantKey (sealed here like any field).
// From then on the install calls the vendor directly with the access token (mcp-session.mjs):
// nothing passes through Cloud. Renewals go through refresh.mjs.
import { randomBytes } from 'node:crypto'
import { CONNECT_LIMITS, CONNECT_PATHS, CONNECT_VENDORS } from '/imports/api/common/connect-protocol.mjs'
import { refusalWords } from '/imports/api/common/connect-words.mjs'

export class ConnectSignInError extends Error {
  constructor(code, message) {
    super(message)
    this.code = code
  }
}

/**
 * @param {object} deps
 * @param {() => object|null} deps.pairing   connectHost.pairing (web/app/server/cloud-connect/host.mjs)
 * @param {ReturnType<import('../credentials.mjs').createVault>} deps.vault
 * @param {{ insert(doc), take(id) }} deps.flows   connectSignins (TTL on expiresAt)
 * @param {(userId: string) => Promise<string|null>} deps.refusedTo   why this account connects no outside app (a student's), or null
 */
export function createBrokerClient({ pairing, vault, flows, audit = () => {}, now = Date.now, random = randomBytes, refusedTo = async () => null }) {
  async function running() {
    const p = pairing()
    if (!p || !(await p.serviceOn('broker'))) throw new ConnectSignInError('not_offered', 'Connecting through Slatebox Cloud is not on for this server.')
    const paired = await p.current()
    if (!paired) throw new ConnectSignInError('not_paired', 'This server is not paired with Slatebox Cloud.')
    return { p, paired }
  }

  async function start({ userId, vendor, resource, returnPath = '/integrations/connected' }) {
    if (!userId) throw new ConnectSignInError('signed_out', 'Sign in first.')
    const refused = await refusedTo(userId)
    if (refused) throw new ConnectSignInError('classroom_blocked', refused)
    if (!Object.hasOwn(CONNECT_VENDORS, vendor)) throw new ConnectSignInError('vendor_not_eligible', refusalWords('vendor_not_eligible'))
    const { p, paired } = await running()
    const installState = random(24).toString('base64url')
    const binding = random(24).toString('base64url')
    await flows.insert({ _id: installState, userId, vendor, resource, binding, expiresAt: new Date(now() + CONNECT_LIMITS.oauthStateMs) })
    let out
    try {
      out = await p.client.post(CONNECT_PATHS.oauthStart, { vendor, resource, subject: paired.identity.subjectFor(userId), installState, returnPath })
    } catch (error) {
      throw new ConnectSignInError(error?.code || 'failed', refusalWords(error?.code, error?.message))
    }
    return { authorizeUrl: out.authorizeUrl, installState, binding }
  }

  async function finish({ userId, handoff, installState, binding, connectError }) {
    const flow = typeof installState === 'string' && /^[A-Za-z0-9_-]{16,128}$/.test(installState) ? await flows.take(installState) : null
    // The browser comes back from Cloud without the app's login token: the flow names its person, and
    // its binding cookie proves it is the browser that started it.
    if (!flow || (userId && flow.userId !== userId) || !binding || flow.binding !== binding || new Date(flow.expiresAt).getTime() <= now())
      throw new ConnectSignInError('unverified', 'That sign-in did not start here, or took too long. Connect again.')
    const refused = await refusedTo(flow.userId)
    if (refused) throw new ConnectSignInError('classroom_blocked', refused)
    if (connectError) throw new ConnectSignInError(String(connectError).slice(0, 40), connectError === 'cancelled' ? 'Sign-in was canceled.' : 'The sign-in didn\'t finish. Connect again.')
    const { p, paired } = await running()
    const { sealed } = await p.client.post(CONNECT_PATHS.handoff, { code: handoff })
    const opened = JSON.parse(paired.identity.open(sealed))
    if (opened.vendor !== flow.vendor || opened.resource !== flow.resource) throw new ConnectSignInError('unverified', 'That sign-in was for something else. Connect again.')
    await vault.save({
      userId: flow.userId,
      address: opened.resource,
      resource: opened.resource,
      issuer: opened.issuer,
      kind: 'oauth',
      registration: { kind: 'connect', clientId: 'slatebox-cloud-connect', provider: opened.vendor },
      server: { issuer: opened.issuer, tokenEndpoint: opened.tokenEndpoint },
      tokens: { accessToken: opened.access_token, expiresAt: opened.expires_at ?? null, scopes: opened.scopes || [] },
      via: { kind: 'connect', grantId: opened.grantId, grantKey: opened.grantKey, vendor: opened.vendor },
    })
    audit({ action: 'cloudConnect.vendorConnected', userId: flow.userId, details: { vendor: opened.vendor } })
    return { ok: true, vendor: opened.vendor, address: opened.resource }
  }

  return { start, finish }
}
