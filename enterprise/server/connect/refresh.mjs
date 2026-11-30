// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The install's hand-off of renewals and revocations to Slatebox Cloud Connect, for the sign-in vault
// (credentials.mjs createVault connect): a sign-in made through Cloud holds an access token and a
// grantKey here, and its refresh token on Cloud, sealed with that grantKey. Renewing sends the grantKey
// (signed request) and opens the new access token Cloud sealed to this server's key; revoking sends it
// so Cloud can end the grant at the vendor and forget it.
// Also the hooks Disconnect and a removal on Cloud call (pairing.mjs grants): revoke every grant made
// through Cloud, or wipe them here, calling the vendor's revocation with the access token alone where
// the vendor takes that (Dropbox's token/revoke).
import { grantPath } from '/imports/api/common/connect-protocol.mjs'

const NOT_PAIRED = () => Object.assign(new Error('This server is not paired with Slatebox Cloud.'), { code: 'install_revoked' })

/** @param {{ pairing: () => object|null }} deps   connectHost.pairing */
export function connectRefresher({ pairing }) {
  async function refresh({ grantId, grantKey }) {
    const running = pairing()
    const paired = running ? await running.current() : null
    if (!paired) throw NOT_PAIRED()
    const { sealed } = await running.client.post(grantPath(grantId, 'refresh'), { grantKey })
    const opened = JSON.parse(paired.identity.open(sealed))
    if (opened.grantId !== grantId || typeof opened.access_token !== 'string') throw Object.assign(new Error('Slatebox Cloud sent something else.'), { code: 'bad_handoff' })
    return { accessToken: opened.access_token, expiresAt: opened.expires_at ?? null, scopes: Array.isArray(opened.scopes) ? opened.scopes : [] }
  }
  async function revoke({ grantId, grantKey }) {
    const running = pairing()
    if (!running || !(await running.current())) return false
    const out = await running.client.post(grantPath(grantId, 'revoke'), { grantKey })
    return Boolean(out?.revoked)
  }
  // with no key: Cloud forgets the grant (its sealed refresh token goes), nothing ends at the vendor
  async function forget({ grantId }) {
    const running = pairing()
    if (!running || !(await running.current())) throw NOT_PAIRED()
    const out = await running.client.post(grantPath(grantId, 'forget'), {})
    return Boolean(out?.forgotten)
  }
  return { refresh, revoke, forget }
}

// Vendors whose revocation takes an access token alone (no client secret): ended from here when Cloud
// removed this server and can no longer do it.
const ACCESS_ONLY_REVOKE = Object.freeze({ dropbox: 'https://api.dropboxapi.com/2/auth/token/revoke' })

/**
 * @param {{ vault: ReturnType<import('../credentials.mjs').createVault>, fetch: typeof fetch, audit?: Function }} deps
 */
export function connectGrantHooks({ vault, fetch, audit = () => {} }) {
  return {
    async revokeAll() {
      for (const row of await vault.listConnect()) {
        await vault.remove(row.userId, row.address).catch(() => {})
        audit({ action: 'cloudConnect.vendorDisconnected', userId: row.userId, details: { vendor: row.vendor || 'unknown' } })
      }
    },
    wipeAll: () => vault.wipeConnect({
      revokeAccess: async ({ vendor }, accessToken) => {
        const url = ACCESS_ONLY_REVOKE[vendor]
        if (url) await fetch(url, { method: 'POST', headers: { authorization: `Bearer ${accessToken}` } })
      },
    }),
  }
}
