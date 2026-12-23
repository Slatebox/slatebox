// Wires session-recheck.mjs to Meteor and hangs it off the regular pass's one per-server timer
// (regularPass.also), so sign-in and the slate feeds share a timer. See session-recheck.mjs for why.
import { Meteor } from 'meteor/meteor'
import { Accounts } from 'meteor/accounts-base'
import { regularPass } from '../link-protection/regular-pass-meteor'
import { createSessionRecheck } from './session-recheck.mjs'

const sessionRecheck = createSessionRecheck({
  * sessions() {
    for (const s of Meteor.server?.sessions?.values?.() ?? []) {
      yield { id: s.id, userId: s.userId, close: () => s.connectionHandle?.close?.() }
    }
  },
  // eslint-disable-next-line no-underscore-dangle
  loginTokenOf: (id) => Accounts._getLoginToken(id) || null, // the hashed token _setLoginToken kept on the connection
  async readUsers(ids) {
    const rows = await Meteor.users
      .rawCollection()
      // readPreference primary: a close rests on an authoritative read, never an older list a secondary might answer with
      .find({ _id: { $in: ids } }, { projection: { isDisabled: 1, 'services.resume.loginTokens.hashedToken': 1 }, readPreference: 'primary' })
      .toArray()
    const map = new Map()
    for (const u of rows) {
      const tokens = u.services?.resume?.loginTokens ?? []
      map.set(u._id, { isDisabled: u.isDisabled === true, hashed: new Set(tokens.map((t) => t.hashedToken)) })
    }
    return map
  },
  onError: (error) => console.error('[session-recheck]', error?.message || error), // eslint-disable-line no-console
})

// Hung off the regular pass's one per-server timer (no timer of its own): one timer for sign-in and the slate feeds.
Meteor.startup(() => {
  regularPass.also(() => sessionRecheck.look().catch((error) => console.error('[session-recheck]', error?.message || error))) // eslint-disable-line no-console
})

export { sessionRecheck }
