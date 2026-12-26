// Real sign-ins for the live tests of single sign-on (scripts/*sign-on*.live.test.mjs): each way in as its page does it,
// against a built app and the run's own database (scripts/run-live.mjs). A team's identity provider is played with a signing
// key made for the run, Google by the test server's own stand-in (SLATEBOX_PROBE_IDP), the passkey by passkey-authenticator.mjs.
import { randomBytes } from 'node:crypto'
import { createRequire } from 'node:module'
import { inflateRawSync } from 'node:zlib'
import { appUrl, connect, digest, errorOf, onThisMachine } from '../../ddp-client.mjs'
import { createAuthenticator } from '../../passkey-authenticator.mjs'
import { findDriver } from '../../rooms-mongo.mjs'
import { mintScimToken } from '../../../web/app/server/scim/tokens.mjs'
import { b64, makeSigner, responseXml, signAssertion } from './fake-saml-idp.mjs'

export const base = appUrl()
const mongoUrl = process.env.SLATEBOX_LIVE_MONGO_URL
if (base) onThisMachine(base)
export const live = { skip: base && mongoUrl ? false : 'NOT RUN: needs a built app and its database (npm run test:sign-on:live -- <folder>)' }
if (live.skip) console.error(live.skip)
export const hex = (n) => randomBytes(n).toString('hex').slice(0, n)

/** → the run's database, its provider's key, and every way to sign in. */
export async function openSignOns() {
  const { MongoClient } = createRequire(import.meta.url)(findDriver())
  const mongo = await new MongoClient(mongoUrl).connect()
  const db = mongo.db()
  const idp = await makeSigner()
  const device = createAuthenticator({ origin: base })
  const account = (_id) => db.collection('users').findOne({ _id })

  /** A team's own connection, on, for one verified domain, as Team settings stores it, with the claim of the domain. */
  async function connectTeam(_id, orgId, domain, policy = {}) {
    const connection = {
      _id, orgId, protocol: 'saml', preset: 'saml', label: `${domain} sign-on`, enabled: true,
      saml: { idpEntityId: `https://idp.${domain}/entity`, ssoUrl: `https://idp.${domain}/sso`, certs: [idp.cert] },
      domains: [{ domain, verifiedAt: new Date(), checkedAt: new Date() }],
      policy: { requireSso: false, breakGlass: [], joinRule: 'member', sessionHours: 24, signOutOfIdp: false, ...policy }, createdAt: new Date(),
    }
    await db.collection('ssoConnections').insertOne(connection)
    await db.collection('ssoDomainClaims').insertOne({ _id: domain, connectionId: _id, orgId })
    return connection
  }
  async function directoryToken(orgId, createdBy) {
    const { token, prefix, tokenHash } = mintScimToken()
    await db.collection('scimTokens').insertOne({ _id: hex(17), orgId, prefix, tokenHash, name: 'Directory', createdAt: Date.now(), createdBy, lastUsedAt: null, revokedAt: null })
    return token
  }

  const signedInBy = async (options) => { const client = await connect(); const made = await client.call('login', options); client.userId = made.id; client.token = made.token; return client }
  /** What the browser does with the server's answer to a sign-on: → a signed-in client, or { refused }. */
  async function finish(answered, verifier) {
    const location = answered.headers.get('location') || ''
    const ticket = new URLSearchParams(location.split('#')[1] || '').get('ticket')
    if (!ticket) return { refused: location || `status ${answered.status}` }
    return signedInBy({ ssoTicket: ticket, ssoVerifier: verifier })
  }
  /** The company's sign-on, start to finish: → a signed-in client, or { refused } where the server sent the browser instead.
   *  meanwhile(): what happens while the person is at their company's sign-in page. */
  async function signOn(connection, { nameId, email, meanwhile }) {
    const verifier = randomBytes(33).toString('base64url')
    const started = await fetch(`${base}/sso/start?${new URLSearchParams({ c: connection._id, next: '/', verifier })}`, { redirect: 'manual' })
    const asked = new URL(started.headers.get('location'), base).searchParams.get('SAMLRequest')
    if (!asked) return { refused: started.headers.get('location') }
    await meanwhile?.()
    const inResponseTo = /ID="([^"]+)"/.exec(inflateRawSync(Buffer.from(asked, 'base64')).toString())[1]
    const spEntityId = `${base}/sso/saml/${connection._id}`
    const xml = signAssertion(responseXml({ idpEntityId: connection.saml.idpEntityId, spEntityId, acsUrl: `${spEntityId}/acs`, inResponseTo, nameId, email }), idp)
    return finish(await fetch(`${spEntityId}/acs`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ SAMLResponse: b64(xml) }) }), verifier)
  }

  const byPassword = (email, password) => signedInBy({ user: { email }, password: digest(password) })
  async function byReset(userId, email, password) {
    const before = (await account(userId)).services?.password?.reset?.token
    const asked = await errorOf((await connect()).call('users.resetPassword', { email }))
    const token = (await account(userId)).services?.password?.reset?.token
    if (!token || token === before) throw asked.error || new Error('no reset link was made')
    const client = await connect()
    client.userId = (await client.call('resetPassword', token, digest(password))).id
    return client
  }
  async function byEmailedLink(userId, email) {
    const asked = await errorOf((await connect()).call('users.generateSpecialUseLoginToken', { email }))
    const row = await db.collection('loginLinks').findOne({ userId })
    if (!row) throw asked.error || new Error('no sign-in link was made')
    const token = await (await connect()).call('users.attemptLoginWithLink', { token: row._id })
    if (!token) throw new Error('the link did not work')
    return signedInBy({ resume: token })
  }
  async function byGoogle(id, email) {
    const token = hex(32)
    const data = { id, email, verified_email: true, hd: email.split('@')[1], given_name: 'Probe', family_name: 'Person', name: 'Probe Person' }
    const client = await connect()
    const { secret } = await client.call('probe.signInMethods', { op: 'answer', token, service: 'google', data })
    client.userId = (await client.call('login', { oauth: { credentialToken: token, credentialSecret: secret } })).id
    return client
  }
  const addPasskey = async (client) => {
    const response = device.create(await client.call('passkeys.registerOptions'))
    await client.call('passkeys.register', { response })
    return response.id
  }
  async function byPasskey(credentialId) {
    const client = await connect()
    client.userId = (await client.call('login', { passkey: device.get(await client.call('passkeys.loginOptions'), { credentialId }) })).id
    return client
  }
  return { db, account, connectTeam, directoryToken, finish, signOn, byPassword, byReset, byEmailedLink, byGoogle, addPasskey, byPasskey, close: () => mongo.close() }
}
