// Admin › Phones and Account › Devices: the methods, over injected stores. MIT, pure
// (scripts/phones-admin.test.mjs); phones-meteor.js registers them.
//
//   phones.status       (server admin) whether phones are on, why not, the pairing address, and every
//                       phone signed in on this server
//   phones.set          (server admin) turn phones on or off, within what the settings allow
//   phones.revoke       (server admin) sign one phone out
//   phones.signOutAll   (server admin) sign every phone out
//   devices.list        (anyone signed in) my own phones, and the pairing address while phones are on
//   devices.revoke      my own phone, signed out
//   devices.signOutAll  all my phones, signed out
//
// A phone is a phone app connection: a slateApiTokens row of kind 'oauth' for the phone app's client
// id that is not revoked and can still refresh. Signing one out revokes the row, so its next request
// and its next refresh are refused (as Profile › Developer › Connected apps' Disconnect does).
import { MOBILE_PATH } from './discovery.mjs'
import { phonesState } from './phones.mjs'

export class PhonesRefusal extends Error {
  constructor(code, message) {
    super(message)
    this.code = code
  }
}

const LOCKED_WORDS = {
  address: 'Phones need an https address with a public name, such as a team address. This server is on a local address.',
  SLATEBOX_MOBILE: 'Phones are off with SLATEBOX_MOBILE=off. Run slatebox phones on on the computer that runs this server.',
  settings: 'The phone app is not set up on this server.',
}

/** What Admin › Phones and Account › Devices say about the switch. */
export function phonesWords(state) {
  if (!state.permitted) return { on: false, canChange: false, text: LOCKED_WORDS[state.lockedBy] || LOCKED_WORDS.settings }
  return {
    on: state.on,
    canChange: true,
    text: state.on
      ? 'People can sign in with the Slatebox phone app on this server. Slates stay on this server; the app keeps a small offline copy.'
      : 'Phones are off. No phone can sign in, and phones that were signed in cannot read until you turn phones on again.',
  }
}

const deviceRow = (row, person = null) => ({
  id: row._id,
  name: row.name || 'Slatebox phone app',
  signedInAt: row.createdAt ?? null,
  lastUsedAt: row.lastUsedAt ?? null,
  photos: Array.isArray(row.grantedScopes || row.scopes) && (row.grantedScopes || row.scopes).includes('slates:add-photo'),
  ...(person && { person }),
})

/**
 * deps: { settings() → Meteor.settings, clientId, origin(), stored() → the systemSettings 'phones' row,
 * choose(on, userId), tokens: { find(selector) → rows, revoke(selector) → count }, people(ids) → Map id → { name, email },
 * isAdmin(userId), now() }
 */
export function phonesMethods(deps) {
  const now = deps.now || Date.now
  const live = (extra = {}) => ({ kind: 'oauth', clientId: deps.clientId, revokedAt: null, refreshExpiresAt: { $gt: now() }, ...extra })
  const pairUrl = () => `${new URL(deps.origin()).origin}${MOBILE_PATH}`
  const signedIn = (userId) => {
    if (!userId) throw new PhonesRefusal('sign-in', 'Sign in first.')
  }
  const admin = async (userId) => {
    signedIn(userId)
    if (!(await deps.isAdmin(userId))) throw new PhonesRefusal('not-allowed', 'Only a server admin can change phones on this server.')
  }
  const state = async () => phonesState(deps.settings(), await deps.stored())
  const statusFor = (current) => ({
    permitted: current.permitted,
    on: current.on,
    lockedBy: current.lockedBy,
    setBy: current.setBy,
    chosen: current.chosen,
    words: phonesWords(current),
    pairUrl: current.on ? pairUrl() : null,
  })

  return {
    async status(userId) {
      await admin(userId)
      const rows = await deps.tokens.find(live())
      const people = await deps.people([...new Set(rows.map((row) => row.userId))])
      return {
        ...statusFor(await state()),
        devices: rows
          .sort((a, b) => Number(b.lastUsedAt || b.createdAt || 0) - Number(a.lastUsedAt || a.createdAt || 0))
          .map((row) => deviceRow(row, people.get(row.userId) || { name: 'Someone no longer here', email: null })),
      }
    },
    async set(userId, on) {
      await admin(userId)
      if (typeof on !== 'boolean') throw new PhonesRefusal('invalid', 'Choose on or off.')
      const current = await state()
      if (on && !current.permitted) throw new PhonesRefusal('phones-locked', phonesWords(current).text)
      await deps.choose(on, userId)
      return this.status(userId)
    },
    async revoke(userId, tokenId) {
      await admin(userId)
      if (typeof tokenId !== 'string' || !tokenId) throw new PhonesRefusal('invalid', 'Choose a phone.')
      return { revoked: await deps.tokens.revoke(live({ _id: tokenId })) }
    },
    async signOutAll(userId) {
      await admin(userId)
      return { revoked: await deps.tokens.revoke(live()) }
    },
    async devices(userId) {
      signedIn(userId)
      const current = await state()
      const rows = await deps.tokens.find(live({ userId }))
      return {
        on: current.on,
        words: phonesWords(current),
        pairUrl: current.on ? pairUrl() : null,
        devices: rows.sort((a, b) => Number(b.lastUsedAt || b.createdAt || 0) - Number(a.lastUsedAt || a.createdAt || 0)).map((row) => deviceRow(row)),
      }
    },
    async revokeMine(userId, tokenId) {
      signedIn(userId)
      if (typeof tokenId !== 'string' || !tokenId) throw new PhonesRefusal('invalid', 'Choose a phone.')
      return { revoked: await deps.tokens.revoke(live({ _id: tokenId, userId })) }
    },
    async signOutMine(userId) {
      signedIn(userId)
      return { revoked: await deps.tokens.revoke(live({ userId })) }
    },
  }
}
