// Sessions as this app keeps them, over a users collection of a real MongoDB: Meteor's own token functions (as accounts-base
// 3.4.1 has them) and, word for word from the app's files, what makes a session at each door and what ends the school's.
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { keepSessionMarks } from '../../web/app/server/common/session-wipe.mjs'

const read = (path) => readFileSync(new URL(`../../web/app/server/${path}`, import.meta.url), 'utf8')
/** One piece of a file, word for word. */
const piece = (path, pattern) => { const found = read(path).match(pattern); assert.ok(found, `${path} ${pattern}`); return found[0] }

/** rows: the users collection. away: what throws while the database is away. */
export function sessionsOver(rows, { away = () => {} } = {}) {
  const by = (selector) => (typeof selector === 'string' ? { _id: selector } : selector)
  const users = {
    findOneAsync: async (selector, { fields }) => { away('read'); return rows.findOne(by(selector), { projection: fields }) },
    updateAsync: async (selector, change) => { away('write'); return (await rows.updateOne(by(selector), change)).matchedCount },
  }
  const on = new Map() // connection id -> the hashed token it is signed in with
  const Accounts = {
    users,
    _hashLoginToken: (token) => createHash('sha256').update(token).digest('base64'),
    _hashStampedToken({ token, ...rest }) { return { ...rest, hashedToken: this._hashLoginToken(token) } },
    _generateStampedLoginToken: () => ({ token: randomUUID(), when: new Date() }),
    async _insertLoginToken(userId, stamped, query) {
      await users.updateAsync({ ...query, _id: userId }, { $addToSet: { 'services.resume.loginTokens': this._hashStampedToken(stamped) } })
    },
    _getLoginToken: (id) => on.get(id),
    async _loginUser(invocation, userId, stamped) {
      if (!stamped) {
        stamped = this._generateStampedLoginToken()
        await this._insertLoginToken(userId, stamped)
      }
      on.set(invocation.connection.id, this._hashLoginToken(stamped.token))
      return { id: userId, token: stamped.token }
    },
  }
  const handlers = {}
  keepSessionMarks(Accounts, handlers, { tryAgain: () => Object.assign(new Error('try again'), { error: 'try-again' }) })

  const doors = {}
  const app = Object.assign(Object.create(Accounts), { registerLoginHandler: (name, run) => { doors[name] = run } })
  const build = (names, text) => new Function(...names, text)
  const { endSchoolSessions } = build(['Accounts', 'Meteor', 'classLogin', 'addressOf'], `
    ${piece('roster/meteor.js', /const SCHOOL_SESSION = .*/)}
    ${piece('roster/meteor.js', /async function schoolSession\(userId\) \{[\s\S]*?\n\}/)}
    ${piece('roster/meteor.js', /Accounts\.registerLoginHandler\('slateboxClass'[\s\S]*?\n\}\)/)}
    return { ${piece('roster/meteor.js', /endSchoolSessions: \(userId\) => .*/)} }
  `)(app, { users, Error }, async (ask) => ask.answer, () => 'here')
  build(['Accounts', 'passkeys', 'PasskeyError'], piece('passkeys/meteor.js', /Accounts\.registerLoginHandler\('passkey'[\s\S]*?\n\}\)/))(app, { login: async (_ctx, answer) => answer }, class extends Error {})
  const guestLoginToken = build(['Accounts'], `${piece('common/accounts.js', /async function guestLoginToken\(userId\) \{[\s\S]*?\n\}/)}; return guestLoginToken`)(app)

  const tokens = async (id) => ((await rows.findOne({ _id: id }))?.services?.resume?.loginTokens ?? [])
  const stands = async (userId, token) => (await tokens(userId)).some((one) => one.hashedToken === Accounts._hashLoginToken(token))
  let count = 0
  /** A page: signed in to with a session made at a door, or with a token it has kept. */
  const page = async (userId, { stamped, token } = {}) => {
    if (token) assert.equal(await stands(userId, token), true, 'a kept session is let in only while it stands')
    const invocation = { userId, connection: { id: `c${count += 1}` } }
    const signedIn = await Accounts._loginUser(invocation, userId, token ? { token } : stamped)
    const one = {
      token: signedIn.token,
      /** Meteor's logoutOtherClients: the first answer is kept when it is no refusal, and the second one is told. */
      async signOutOthers() {
        await handlers.getNewToken.call(invocation).then((out) => { one.token = out.token }, () => {})
        await handlers.removeOtherTokens.call(invocation)
      },
      trade: async () => { one.token = (await handlers.getNewToken.call(invocation)).token },
      stands: () => stands(userId, one.token),
    }
    return one
  }
  const from = (name, options) => doors[name].call({ connection: { id: 'x' } }, options)
  const open = {
    password: (userId) => page(userId),
    guest: async (userId) => page(userId, { token: await guestLoginToken(userId) }),
    card: async (userId) => page(userId, { stamped: (await from('slateboxClass', { slateboxClass: { kind: 'card', answer: { userId } } })).stampedLoginToken }),
    passkey: async (userId) => page(userId, { stamped: (await from('passkey', { passkey: { userId } })).stampedLoginToken }),
    portal: async (userId) => page(userId, { stamped: (await from('slateboxClass', { slateboxClass: { kind: 'ticket', answer: { userId } } })).stampedLoginToken }),
    /** ... with something more on its token. */
    marked: async (userId, more) => { const stamped = { ...Accounts._generateStampedLoginToken(), ...more }; await Accounts._insertLoginToken(userId, stamped); return page(userId, { stamped }) },
    kept: (userId, token) => page(userId, { token }),
  }
  return { tokens, open, from, handlers, endSchoolSessions }
}
