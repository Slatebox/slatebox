// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The person's Google grant for Google Classroom, kept like Google Drive's: the same Google app
// (settings.googleDocs.web), its own address in the vault (google://classroom), its own consent per job
// (web/app/imports/api/common/google-classroom.mjs). Google Classroom itself (its rules, its calls, its
// actions) is the MIT app's server/classroom; this is only the grant it stands on.
//
// Google ends a person's whole grant to the app when any of its tokens is revoked, so a Classroom
// grant is revoked only when neither Google Drive nor Google Cloud is connected too (each keeps its own:
// google.mjs, infra/cloud-connect.mjs).
import { SignInNeeded } from '../credentials.mjs'
import { tokenResult } from '../oauth.mjs'
import { GOOGLE_ADDRESS, GOOGLE_ISSUER } from './google.mjs'
import { CLASSROOM_ACCOUNT_ADDRESS } from '../credential-accounts.mjs'

export const CLASSROOM_ADDRESS = CLASSROOM_ACCOUNT_ADDRESS

/**
 * vault         credentials.mjs
 * integrations  the integrations store (to know whether Google Drive is connected)
 * cloudConnected(userId) -> whether Google Cloud is (it shares the grant just the same)
 * fetch         a guarded fetch that may POST to Google's token and revoke endpoints
 * config        () => googleSettings(...)
 */
export function createClassroomGrant({ vault, integrations, cloudConnected = async () => false, fetch, config, now = Date.now }) {
  const cfg = () => config()
  const configured = () => {
    const c = cfg()
    return Boolean(c.clientId && c.clientSecret && vault?.available?.())
  }
  return {
    usable: async () => configured(),
    clientId: () => cfg().clientId,
    async exchange(code) {
      const c = cfg()
      const params = new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: 'postmessage', client_id: c.clientId, client_secret: c.clientSecret })
      const response = await fetch(`${c.bases.oauth}/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }, body: params.toString() })
      const tokens = tokenResult(await response.json().catch(() => null), now())
      if (!tokens || tokens.error) throw new Error('google_refused')
      return { tokens, granted: tokens.scopes }
    },
    async save(userId, tokens) {
      const c = cfg()
      await vault.save({
        userId,
        address: CLASSROOM_ADDRESS,
        resource: null,
        issuer: GOOGLE_ISSUER,
        kind: 'oauth',
        registration: { kind: 'preregistered', provider: 'google', clientId: c.clientId },
        server: { issuer: GOOGLE_ISSUER, tokenEndpoint: `${c.bases.oauth}/token`, revocationEndpoint: `${c.bases.oauth}/revoke` },
        tokens,
      })
    },
    async token(userId, { force = false } = {}) {
      try {
        return await vault.tokenFor(userId, CLASSROOM_ADDRESS, { force })
      } catch (error) {
        if (error instanceof SignInNeeded) throw Object.assign(new Error(error.message), { code: error.code === 'busy' ? 'busy' : 'needs_sign_in' })
        throw error
      }
    },
    remove: (userId, { revoke = false } = {}) => vault.remove(userId, CLASSROOM_ADDRESS, { revoke }),
    async revoke(tokens) {
      const params = new URLSearchParams({ token: tokens.refreshToken || tokens.accessToken })
      await fetch(`${cfg().bases.oauth}/revoke`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: params.toString() }).catch(() => {})
    },
    // whether anything else stands on the person's grant to this Google app: Drive, or Google Cloud
    async driveConnected(userId) {
      return Boolean(await integrations.findOne({ ownerId: userId, address: GOOGLE_ADDRESS })) || Boolean(await cloudConnected(userId))
    },
  }
}
