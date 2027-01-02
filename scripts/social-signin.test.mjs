// Continue with Google / GitHub / Microsoft (owner 2026-12-02: "why can't we have google, and others as
// part of the meteor sign in system here?"). Which account a provider's identity signs in to, what is
// never linked, single sign-on first, the guest's slates, the sealed client secrets, Microsoft's ID
// token, and the page's side of a popup or redirect. The modules are plain ES modules (no Meteor import).
// The login handler test replays Meteor 3's Accounts.updateOrCreateUserFromExternalService (accounts-base
// 3.4.1) call for call over an in-memory users collection, with the hooks server/social-signin/meteor.js wires.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'

const app = fileURLToPath(new URL('../web/app/', import.meta.url))
const read = (path) => readFileSync(app + path, 'utf8')
const social = await import(app + 'imports/api/common/social-signin.mjs')
const microsoft = { ...await import(app + 'imports/api/common/microsoft-signin.mjs'), ...await import(app + 'server/social-signin/microsoft-token.mjs') }
const { createSocialHooks } = await import(app + 'server/social-signin/hooks.mjs')
const { createSignInProviders, serviceConfigurationDoc } = await import(app + 'server/social-signin/store.mjs')
const policy = await import(app + 'server/sso/policy.mjs')
const handover = await import(app + 'imports/api/common/guest-handover.mjs')

const { decideSocialAccount, socialIdentity } = social

// ---------- the identity each provider vouches for ----------

test('Google: the address and Google\'s own verified flag', () => {
  const id = socialIdentity('google', { id: '1083', email: 'Ann@Example.com', verified_email: true, given_name: 'Ann', family_name: 'Lee', accessToken: 'x' })
  assert.deepEqual(id, { service: 'google', id: '1083', email: 'ann@example.com', emailVerified: true, emailAuthoritative: false, firstName: 'Ann', lastName: 'Lee' })
  assert.equal(socialIdentity('google', { id: '1', email: 'a@b.co', verified_email: false }).emailVerified, false)
})

test('GitHub: only the primary address GitHub verified, never the public profile address alone', () => {
  const unverifiedPublic = socialIdentity('github', { id: 7, email: 'victim@example.com', name: 'Mallory', emails: [{ email: 'victim@example.com', primary: true, verified: false }] })
  assert.equal(unverifiedPublic.email, '')
  assert.equal(unverifiedPublic.emailVerified, false)
  const ok = socialIdentity('github', { id: 7, email: null, name: 'Ann Lee', emails: [{ email: 'other@example.com', primary: false, verified: true }, { email: 'Ann@Example.com', primary: true, verified: true }] })
  assert.deepEqual(ok, { service: 'github', id: '7', email: 'ann@example.com', emailVerified: true, emailAuthoritative: true, firstName: 'Ann', lastName: 'Lee' })
})

test('Microsoft: a personal account, or a work account whose domain owner verified the address (xms_edov)', () => {
  const personal = socialIdentity('microsoft', { id: 't.o', tid: social.MICROSOFT_CONSUMER_TENANT, email: 'ann@outlook.com', name: 'Ann Lee' })
  assert.equal(personal.emailVerified, true)
  // nOAuth: a work tenant can put any address in `email`; without xms_edov it proves nothing
  const work = socialIdentity('microsoft', { id: 't.o', tid: '11111111-2222-3333-4444-555555555555', email: 'ceo@victim.com' })
  assert.equal(work.emailVerified, false)
  const owned = socialIdentity('microsoft', { id: 't.o', tid: '11111111-2222-3333-4444-555555555555', email: 'ann@acme.com', xms_edov: true })
  assert.equal(owned.emailVerified, true)
})

// ---------- which account (decideSocialAccount) ----------

const identity = (over = {}) => ({ service: 'google', id: 'g-1', email: 'ann@example.com', emailVerified: true, emailAuthoritative: true, firstName: 'Ann', lastName: 'Lee', ...over })
const member = (over = {}) => ({ _id: 'm1', isAnonymous: false, emails: [{ address: 'ann@example.com', verified: true }], services: { password: { bcrypt: 'x' } }, ...over })

test('a verified address with no account makes a new one; with an account whose address Slatebox verified, links it', () => {
  assert.deepEqual(decideSocialAccount(identity(), { byEmail: null }), { action: 'create' })
  assert.deepEqual(decideSocialAccount(identity(), { byEmail: member() }), { action: 'link', userId: 'm1' })
})

test('never links, and never makes an account, on an address the provider has not verified', () => {
  const unverified = identity({ emailVerified: false })
  assert.equal(decideSocialAccount(unverified, { byEmail: member() }).action, 'refuse')
  assert.match(decideSocialAccount(unverified, { byEmail: member() }).reason, /has not verified/)
  assert.equal(decideSocialAccount(unverified, { byEmail: null }).action, 'refuse')
  assert.equal(decideSocialAccount(identity({ email: '' }), { byEmail: null }).action, 'refuse')
})

test('an account Slatebox never verified the address of, that someone can use, is not linked (pre-account takeover)', () => {
  const squatted = member({ emails: [{ address: 'ann@example.com', verified: false }] })
  const decision = decideSocialAccount(identity(), { byEmail: squatted })
  assert.equal(decision.action, 'refuse')
  assert.match(decision.reason, /emailed sign-in link/)
  // a passkey or an API token counts as a way in too
  const passkeyOnly = member({ emails: [{ address: 'ann@example.com', verified: false }], services: {} })
  assert.equal(decideSocialAccount(identity(), { byEmail: passkeyOnly, passkeys: 1 }).action, 'refuse')
  assert.equal(decideSocialAccount(identity(), { byEmail: passkeyOnly, apiTokens: 1 }).action, 'refuse')
  // an invitation nobody can use yet links (and its address is verified on sign-in)
  const invitation = member({ emails: [{ address: 'ann@example.com', verified: false }], services: {}, orgId: 'team1' })
  assert.deepEqual(decideSocialAccount(identity(), { byEmail: invitation }), { action: 'link', userId: 'm1' })
})

test('a guest\'s address, a turned-off account, or one linked to another identity at the provider is refused', () => {
  assert.equal(decideSocialAccount(identity(), { byEmail: member({ isAnonymous: true }) }).action, 'refuse')
  assert.match(decideSocialAccount(identity(), { byEmail: member({ isDisabled: true }) }).reason, /turned off/)
  assert.match(decideSocialAccount(identity(), { byEmail: member({ services: { password: { bcrypt: 'x' }, google: { id: 'g-OTHER' } } }) }).reason, /another Google account/)
})

test('under "SSO only" no provider signs in (validateLoginAttempt\'s rule too)', () => {
  for (const type of ['google', 'github', 'microsoft']) {
    assert.match(policy.loginRefusal({ type, user: member() }, { only: true }), /single sign-on/, type)
    assert.equal(policy.loginRefusal({ type, user: member() }, { only: false }), null, type)
  }
  assert.deepEqual([...policy.SOCIAL_LOGIN_TYPES], social.SOCIAL_SERVICES)
})

// ---------- the login handler, the way Meteor calls it ----------

// Meteor 3.6's Accounts.updateOrCreateUserFromExternalService (accounts-base 3.4.1 accounts_server.js),
// call for call: by service id, else the additional find; beforeExternalLogin; then $set or insert
// (onCreateUser, then each validateNewUser).
async function updateOrCreate(world, serviceName, serviceData, options = {}) {
  let user = world.users.find((u) => u.services?.[serviceName]?.id === serviceData.id) || null
  if (!user) user = await world.hooks.findUser({ serviceName, serviceData, options })
  if (!(await world.hooks.beforeLogin(serviceName, serviceData, user))) throw new Error('Login forbidden')
  if (user) {
    user.services = { ...user.services, [serviceName]: { ...user.services?.[serviceName], ...serviceData } }
    return { type: serviceName, userId: user._id }
  }
  const made = { _id: `new${world.users.length}`, createdAt: new Date(), isAnonymous: false, services: { [serviceName]: serviceData } }
  const fields = social.socialAccountFields(made)
  Object.assign(made, fields ? { emails: fields.emails, profile: fields.profile, signedUpWith: fields.signedUpWith } : {})
  await world.hooks.validateNewUser(made)
  world.users.push(made)
  return { type: serviceName, userId: made._id }
}

function world({ users = [], requireSsoDomains = [], requireSsoMembers = [], ssoOnly = false, vouched } = {}) {
  const w = { users, log: [] }
  w.hooks = createSocialHooks({
    findUserByEmail: async (email) => users.find((u) => (u.emails || []).some((e) => e.address.toLowerCase() === email.toLowerCase())) || null,
    credentialCounts: async () => ({ apiTokens: 0, passkeys: 0 }),
    signInRefusal: async (user) => (ssoOnly ? 'SSO only' : requireSsoMembers.includes(user._id) ? 'Your company signs in with single sign-on.' : null),
    newAccountRefusal: async (email) => (ssoOnly ? 'SSO only' : requireSsoDomains.includes(email.split('@')[1]) ? 'Your company signs in with single sign-on.' : null),
    ...(vouched && { vouched }),
    refuse: (message) => Object.assign(new Error(message), { error: 403, reason: message }),
    log: (line) => w.log.push(line),
  })
  return w
}

// a Google Workspace account of its address's domain (hd): Google vouches for its address
const googleData = (over = {}) => ({ id: 'g-1', email: 'ann@example.com', verified_email: true, hd: String(over.email || 'ann@example.com').split('@')[1], given_name: 'Ann', family_name: 'Lee', accessToken: 'ya29.secret', idToken: 'eyJ.secret', refreshToken: 'r', scope: ['email'], ...over })

test('login handler: a new person gets a member account with the verified address and no provider token', async () => {
  const w = world()
  const result = await updateOrCreate(w, 'google', googleData())
  const made = w.users.find((u) => u._id === result.userId)
  assert.equal(made.isAnonymous, false)
  assert.deepEqual(made.emails, [{ address: 'ann@example.com', verified: true }])
  assert.deepEqual(made.profile, { firstName: 'Ann', lastName: 'Lee' })
  assert.equal(made.signedUpWith, 'google')
  assert.equal(made.services.google.accessToken, undefined)
  assert.equal(made.services.google.idToken, undefined)
  assert.equal(made.services.google.refreshToken, undefined)
  // the next sign-in finds the same account by its Google id
  assert.equal((await updateOrCreate(w, 'google', googleData())).userId, result.userId)
  assert.equal(w.users.length, 1)
})

test('login handler: a verified address signs in to the existing account and links Google to it', async () => {
  const existing = member()
  const w = world({ users: [existing] })
  assert.equal((await updateOrCreate(w, 'google', googleData())).userId, 'm1')
  assert.equal(existing.services.google.id, 'g-1')
  assert.equal(existing.services.password.bcrypt, 'x', 'the password stays')
  assert.deepEqual(w.log, ['google linked to account m1'])
})

test('login handler: an unverified address leaves the existing account untouched (nothing linked)', async () => {
  const existing = member()
  const w = world({ users: [existing] })
  await assert.rejects(updateOrCreate(w, 'google', googleData({ verified_email: false })), /has not verified/)
  assert.equal(existing.services.google, undefined)
  // GitHub's unverified public address: refused, and no account is made at that address
  await assert.rejects(updateOrCreate(w, 'github', { id: 9, email: 'ann@example.com', emails: [{ email: 'ann@example.com', primary: true, verified: false }] }), /did not share a verified email/)
  assert.equal(existing.services.github, undefined)
  assert.equal(w.users.length, 1)
})

test('login handler: a team that requires single sign-on keeps its domain and members off the providers', async () => {
  const covered = member({ _id: 'acme1', orgId: 'acme', emails: [{ address: 'bo@acme.com', verified: true }] })
  const w = world({ users: [covered], requireSsoDomains: ['acme.com'], requireSsoMembers: ['acme1'] })
  // an existing member: refused before Google is linked
  await assert.rejects(updateOrCreate(w, 'google', googleData({ id: 'g-bo', email: 'bo@acme.com' })), /single sign-on/)
  assert.equal(covered.services.google, undefined)
  // already linked earlier (before the team required it): refused all the same
  covered.services.google = { id: 'g-bo-old' }
  await assert.rejects(updateOrCreate(w, 'google', googleData({ id: 'g-bo-old', email: 'bo@acme.com' })), /single sign-on/)
  // a new account at the domain: never made
  await assert.rejects(updateOrCreate(w, 'microsoft', { id: 't.o', tid: social.MICROSOFT_CONSUMER_TENANT, email: 'new@acme.com' }), /single sign-on/)
  assert.equal(w.users.length, 1)
})

test('login handler: under SSO only nothing signs in or is made', async () => {
  const w = world({ users: [member()], ssoOnly: true })
  await assert.rejects(updateOrCreate(w, 'google', googleData()), /SSO only/)
  await assert.rejects(updateOrCreate(w, 'google', googleData({ id: 'g-2', email: 'new@example.com' })), /SSO only/)
  assert.equal(w.users.length, 1)
})

test('the server wires these hooks into Meteor, and checks single sign-on before linking', () => {
  const meteor = read('server/social-signin/meteor.js')
  assert.match(meteor, /Accounts\.setAdditionalFindUserOnExternalLogin\(hooks\.findUser\)/)
  assert.match(meteor, /Accounts\.beforeExternalLogin\(hooks\.beforeLogin\)/)
  assert.match(meteor, /Accounts\.validateNewUser\(hooks\.validateNewUser\)/)
  assert.match(meteor, /signInRefusal: socialSignInRefusal/)
  assert.match(meteor, /newAccountRefusal: socialNewAccountRefusal/)
  const sso = read('server/sso/index.js')
  // break-glass accounts keep passwords and passkeys, not a provider
  assert.match(sso, /export async function socialSignInRefusal\(user\)[\s\S]{0,900}connection\?\.policy\?\.requireSso && connection\.enabled && isMemberOf\(user, connection\.orgId\)\) return REQUIRE_SSO_MESSAGE/, 'a member of the requiring team, whichever of their teams is current (server/teams)')
  assert.match(sso, /export async function socialNewAccountRefusal\(email\)[\s\S]{0,200}if \(sso\?\.only\) return SSO_ONLY_MESSAGE/)
  // the new account gets its address and name where every account is made
  assert.match(read('server/common/accounts.js'), /const social = socialAccountFields\(user\)/)
  assert.match(read('server/main.js'), /import '\.\/social-signin\/meteor'/)
  const packages = read('.meteor/packages')
  for (const name of ['accounts-oauth', 'oauth', 'oauth2', 'service-configuration', 'accounts-google', 'accounts-github']) assert.match(packages, new RegExp(`^${name}@`, 'm'), name)
})

// ---------- a guest's slates ----------

test('a guest who continues with a provider brings their slates and where they came from, once', async () => {
  const users = {
    g1: { _id: 'g1', isAnonymous: true, tokens: ['h:guest-token'], createdAt: new Date(1000), firstTouch: { source: 'hn', day: '2026-12-02' }, referredBy: 'friend42' },
    m9: { _id: 'm9', isAnonymous: false, tokens: [], createdAt: new Date(5000), referredBy: 'slatebox', signedUpWith: 'google' },
  }
  const slates = [{ userId: 'g1' }, { userId: 'g1' }]
  const deps = {
    hashToken: (t) => 'h:' + t,
    findGuest: async (h) => Object.values(users).find((u) => u.isAnonymous && u.tokens.includes(h)) || null,
    findMember: async (id) => users[id] || null,
    moves: [{ name: 'slates', move: async (from, to) => { let n = 0; for (const s of slates) if (s.userId === from) { s.userId = to; n += 1 } return n } }],
    carryAttribution: async (guestId, memberId) => { Object.assign(users[memberId], handover.attributionToCarry(users[guestId], users[memberId]) || {}) },
    endGuestSession: async (guestId, memberId) => { users[guestId].tokens = []; users[guestId].handedOverTo = memberId },
  }
  assert.equal((await handover.handOverGuest(deps, { memberId: 'm9', guestToken: 'guest-token' })).moved, 2)
  assert.deepEqual(users.m9.firstTouch, { source: 'hn', day: '2026-12-02' })
  assert.equal(users.m9.referredBy, 'friend42')
  // the guest cannot be resumed (never bounced back to it), and it is not handed over twice
  assert.deepEqual(users.g1.tokens, [])
  assert.equal((await handover.handOverGuest(deps, { memberId: 'm9', guestToken: 'guest-token' })).moved, 0)
  // an older account keeps its own attribution
  assert.equal(handover.attributionToCarry({ createdAt: new Date(5000), firstTouch: { source: 'x' } }, { createdAt: new Date(1000) }), null)
})

test('the page hands the guest over after a provider\'s sign-in, popup or redirect', () => {
  const client = read('imports/api/client/social-signin.js')
  // (what the button writes down: guest-reload.test.mjs presses it)
  assert.match(client, /Accounts\.onLogin\(/)
  assert.match(client, /if \(!isMember\(user\)\) return/)
  assert.match(client, /handOverGuest\(started\.guestToken\)/)
  assert.match(client, /Accounts\.onLoginFailure\(/)
  // loaded with the page (client/main.jsx imports the component that imports it), so a redirect's login is seen
  const main = read('client/main.jsx')
  assert.match(main, /^import SocialSignInReturn from '\.\.\/imports\/ui\/social\/SocialSignInReturn'$/m)
  assert.match(main, /<SocialSignInReturn \/>/)
  // the service worker never answers the provider's return to /_oauth/
  assert.match(read('public/sw.js'), /\/\^\\\/_oauth\\\/\//)
})

test('the page keeps a sign-in under way for 15 minutes, in this tab, and only a path on this site', () => {
  const store = new Map()
  const storage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) }
  assert.equal(social.rememberSocialStart(storage, { service: 'google', guestToken: 'tok', next: '//evil.example/x', now: 1000 }), true)
  assert.equal(social.socialStartPending(storage, { now: 2000 }), true)
  assert.deepEqual(social.takeSocialStart(storage, { now: 2000 }), { service: 'google', guestToken: 'tok', next: '/' })
  assert.equal(social.takeSocialStart(storage, { now: 2000 }), null, 'taken once')
  social.rememberSocialStart(storage, { service: 'github', next: '/projects?x=1', now: 0 })
  assert.equal(social.takeSocialStart(storage, { now: social.SOCIAL_START_MS + 1 }), null, 'stale')
  assert.equal(social.rememberSocialStart(storage, { service: 'twitter', now: 0 }), false)
  assert.equal(social.safeNext('/projects?x=1'), '/projects?x=1')
  assert.equal(social.safeNext('https://evil.example'), '/')
  assert.equal(social.safeNext('/\\evil.example'), '/')
})

test('popup on a computer; the whole page on a phone, an installed app or an app\'s browser, or when set to redirect', () => {
  assert.equal(social.chooseLoginStyle('auto', {}), 'popup')
  assert.equal(social.chooseLoginStyle('popup', { phone: true }), 'redirect')
  assert.equal(social.chooseLoginStyle('auto', { standalone: true }), 'redirect')
  assert.equal(social.chooseLoginStyle('auto', { inAppBrowser: true }), 'redirect')
  assert.equal(social.chooseLoginStyle('redirect', {}), 'redirect')
  assert.equal(social.inAppBrowser('Mozilla/5.0 (iPhone) Instagram 300.0'), true)
  assert.equal(social.inAppBrowser('Mozilla/5.0 (Macintosh) Chrome/131'), false)
})

// The page's part stands in a file of its own (2026-12-30): the server still has every rule, and both sides read the same one.
test('the server has every rule it had, the page has its own part of them and nothing of the server\'s', async () => {
  const page = await import(app + 'imports/api/common/social-signin-page.mjs')
  const ofThePage = ['PROVIDERS', 'SERVED_WAIT_MS', 'SIGN_IN_SCOPES', 'SOCIAL_SERVICES', 'SOCIAL_START_KEY', 'SOCIAL_START_MS', 'chooseLoginStyle', 'inAppBrowser', 'isSocialService',
    'rememberSocialStart', 'safeNext', 'shownProviders', 'socialErrorText', 'socialStartPending', 'startedSession', 'takeSocialStart']
  const ofTheServer = ['LOGIN_STYLES', 'MICROSOFT_CONSUMER_TENANT', 'WORDS', 'clientIdProblem', 'configuredOutsideAdmin', 'decideSocialAccount', 'envNamesFor', 'hasCredentials', 'keepIdentityOnly',
    'redirectUriFor', 'socialAccountFields', 'socialIdentity', 'socialIdentityOfNewUser']
  assert.deepEqual(Object.keys(page).sort(), ofThePage)
  assert.deepEqual(Object.keys(social).sort(), [...ofThePage, ...ofTheServer].sort())
  for (const name of ofThePage) assert.equal(social[name], page[name], name + ' is one and the same on both sides')
})

test('a cancelled popup says nothing; a refusal says why', () => {
  assert.equal(social.socialErrorText({ errorType: 'Accounts.LoginCancelledError', message: 'No matching login attempt found' }, 'google'), null)
  assert.equal(social.socialErrorText({ error: 403, reason: 'Your company signs in with single sign-on. Choose "Sign in with SSO".' }, 'google'), 'Your company signs in with single sign-on. Choose "Sign in with SSO".')
  assert.match(social.socialErrorText({ message: 'boom' }, 'github'), /Signing in with GitHub did not work/)
  // a blocked popup: Meteor throws it as the window opens (OAuth.showPopup), so startSocialSignIn catches it and ends the same way
  assert.match(social.socialErrorText(new Error('The login popup was blocked by the browser'), 'google'), /Your browser blocked the Google window/)
  assert.match(read('imports/api/client/social-signin.js'), /\} catch \(error\) \{\n(\s*\/\/[^\n]*\n)+\s*ended\(error\)/)
})

// ---------- the buttons: only where a provider is set up ----------

test('buttons only for providers set up here, none under SSO only (no dead controls)', () => {
  const client = read('imports/api/client/social-signin.js')
  assert.match(client, /if \(!Accounts\.loginServicesConfigured\(\)\) return \[\]/)
  assert.match(client, /config\?\.clientId && typeof Meteor\[LOGIN\[config\.service\]\] === 'function'/)
  const ui = read('imports/ui/social/SocialSignIn.jsx')
  assert.match(ui, /return sso\.only \? \[\] : providers/)
  assert.match(ui, /if \(!providers\.length\) return null/)
  // on /login (not under SSO only), the guest's Save your work, and the account menu's Sign in dialog
  const login = read('imports/ui/pages/Login.jsx')
  assert.ok(login.indexOf('{sso.only ? null : <>') < login.indexOf('<SocialSignIn next={destination}'))
  assert.match(read('imports/ui/common/Register.jsx'), /\{isAnon && \(\s*<SocialSignIn/)
  assert.match(read('imports/ui/components/AccountMenu.jsx'), /<SocialSignIn next=/)
})

// ---------- Admin > Sign-in providers: sealed secrets, settings fallback ----------

function memoryRows() {
  const docs = new Map()
  return {
    docs,
    get: async (id) => (docs.has(id) ? { _id: id, ...docs.get(id) } : null),
    all: async () => [...docs.entries()].map(([id, doc]) => ({ _id: id, ...doc })),
    put: async (id, doc) => docs.set(id, { ...(docs.get(id) || {}), ...doc }),
    remove: async (id) => docs.delete(id),
  }
}
const master = { key: randomBytes(32), keyId: 'test0001' }
const GOOGLE_ID = '123-abc.apps.googleusercontent.com'

test('a saved secret is sealed, never listed, and used only with its own client id', async () => {
  const rows = memoryRows()
  const providers = createSignInProviders({ rows, master, origin: () => 'https://app.slatebox.com', cacheMs: 0 })
  await providers.set({ service: 'google', clientId: GOOGLE_ID, secret: 'GOCSPX-supersecret' }, { userId: 'admin1' })
  const stored = JSON.stringify([...rows.docs.values()])
  assert.doesNotMatch(stored, /GOCSPX-supersecret/)
  const listed = await providers.list()
  assert.doesNotMatch(JSON.stringify(listed), /GOCSPX-supersecret/)
  const google = listed.providers.find((p) => p.service === 'google')
  assert.equal(google.on, true)
  assert.equal(google.source, 'admin')
  assert.equal(google.redirectUri, 'https://app.slatebox.com/_oauth/google')
  assert.match(google.secretFingerprint, /^sha256:[0-9a-f]{8}…cret$/)
  assert.equal((await providers.effective('google')).secret, 'GOCSPX-supersecret')
  // the secret may be left out to keep it, only for the same client
  await providers.set({ service: 'google', clientId: GOOGLE_ID, loginStyle: 'redirect' }, { userId: 'admin1' })
  assert.equal((await providers.effective('google')).loginStyle, 'redirect')
  await assert.rejects(providers.set({ service: 'google', clientId: '999-other.apps.googleusercontent.com' }, { userId: 'admin1' }), /Enter the client secret/)
  await assert.rejects(providers.set({ service: 'google', clientId: 'not-a-google-id', secret: 's' }, { userId: 'admin1' }), /apps\.googleusercontent\.com/)
  await assert.rejects(providers.set({ service: 'twitter', clientId: 'x', secret: 's' }, { userId: 'admin1' }), /Google, GitHub or Microsoft/)
  // what every browser sees: the client id and login style, never the secret
  const published = serviceConfigurationDoc('google', await providers.effective('google'))
  assert.deepEqual(published, { service: 'google', clientId: GOOGLE_ID, loginStyle: 'redirect', slateboxLoginStyle: 'redirect' })
  await providers.clear({ service: 'google' })
  assert.equal(await providers.effective('google'), null)
  assert.equal(serviceConfigurationDoc('google', null), null)
})

test('no master key: nothing is stored here; a self-hosted server uses its settings file or environment', async () => {
  const settings = { signInProviders: { github: { clientId: 'Iv1.abc', secret: 'gh-secret', loginStyle: 'popup' } } }
  const env = { SLATEBOX_MICROSOFT_CLIENT_ID: '1b2c3d4e-0000-4000-8000-000000000000', SLATEBOX_MICROSOFT_CLIENT_SECRET: 'ms-secret' }
  const providers = createSignInProviders({ rows: memoryRows(), master: null, settings: () => settings, env: () => env, cacheMs: 0 })
  await assert.rejects(providers.set({ service: 'github', clientId: 'Iv1.abc', secret: 'x' }, { userId: 'a' }), /SLATEBOX_KEY_ENCRYPTION_KEY/)
  assert.deepEqual(await providers.effective('github'), { clientId: 'Iv1.abc', secret: 'gh-secret', loginStyle: 'popup', source: 'settings' })
  assert.equal((await providers.effective('microsoft')).source, 'env')
  assert.equal(await providers.effective('google'), null)
  const listed = await providers.list()
  assert.doesNotMatch(JSON.stringify(listed), /gh-secret|ms-secret/)
  assert.deepEqual(listed.providers.map((p) => [p.service, p.on, p.source]), [['google', false, 'none'], ['github', true, 'settings'], ['microsoft', true, 'env']])
})

test('under SSO only every provider is off, whatever is saved', async () => {
  const providers = createSignInProviders({ rows: memoryRows(), master, settings: () => ({ signInProviders: { github: { clientId: 'Iv1.abc', secret: 's' } } }), ssoOnly: () => true, cacheMs: 0 })
  assert.equal(await providers.effective('github'), null)
  await assert.rejects(providers.set({ service: 'github', clientId: 'Iv1.abc', secret: 's' }, { userId: 'a' }), /single sign-on only/)
})

test('the admin methods are for a server administrator, and the server only ever publishes the client id', () => {
  const meteor = read('server/social-signin/meteor.js')
  assert.match(meteor, /async function requireAdmin\(userId\) \{\s*if \(!userId \|\| !\(await isInstanceAdmin\(userId\)\)\)/)
  for (const name of ['list', 'set', 'clear']) assert.match(meteor, new RegExp(`async \\[M\\.${name}\\]\\([^)]*\\) \\{[\\s\\S]{0,200}await requireAdmin\\(this\\.userId\\)`), name)
  assert.match(meteor, /upsertAsync\(\{ service \}, \{ \$set: doc, \$unset: \{ secret: '' \} \}\)/)
  assert.match(meteor, /configurations\.findOneAsync = async function findWithSecret/)
})

// ---------- Microsoft's ID token ----------

const jwt = (claims) => `e30.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.sig`
const TID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'
const OID = '11111111-2222-4333-8444-555555555555'
const CLIENT = '1b2c3d4e-0000-4000-8000-000000000000'
const NOW = Date.UTC(2026, 11, 2, 12)
const good = { iss: `https://login.microsoftonline.com/${TID}/v2.0`, aud: CLIENT, tid: TID, oid: OID, exp: NOW / 1000 + 3600, email: 'Ann@Acme.com', xms_edov: true, name: 'Ann Lee', given_name: 'Ann' }

test('Microsoft: the ID token must be Microsoft\'s, for this app, and current', () => {
  const claims = microsoft.checkedMicrosoftClaims(jwt(good), { clientId: CLIENT, now: NOW })
  assert.deepEqual(microsoft.microsoftServiceData(claims), { id: `${TID}.${OID}`, tid: TID, oid: OID, email: 'ann@acme.com', xms_edov: true, name: 'Ann Lee', given_name: 'Ann' })
  assert.throws(() => microsoft.checkedMicrosoftClaims(jwt({ ...good, aud: 'other' }), { clientId: CLIENT, now: NOW }), /another app/)
  assert.throws(() => microsoft.checkedMicrosoftClaims(jwt({ ...good, iss: 'https://evil.example/v2.0' }), { clientId: CLIENT, now: NOW }), /another issuer/)
  assert.throws(() => microsoft.checkedMicrosoftClaims(jwt({ ...good, exp: NOW / 1000 - 3600 }), { clientId: CLIENT, now: NOW }), /expired/)
  assert.throws(() => microsoft.checkedMicrosoftClaims('not-a-jwt', { clientId: CLIENT, now: NOW }), /no readable/)
  const url = new URL(microsoft.microsoftAuthorizeUrl({ clientId: CLIENT, redirectUri: 'https://app.slatebox.com/_oauth/microsoft', state: 'abc+/=' }))
  assert.equal(url.origin + url.pathname, 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize')
  assert.equal(url.searchParams.get('scope'), 'openid email profile')
  assert.equal(url.searchParams.get('state'), 'abc+/=')
  assert.equal(url.searchParams.get('redirect_uri'), 'https://app.slatebox.com/_oauth/microsoft')
})

test('only who the person is is kept of a provider\'s answer, never a token', () => {
  const data = { id: '1', email: 'a@b.co', accessToken: 'secret', refreshToken: 'r', idToken: 'i', expiresAt: 1, scope: ['x'] }
  social.keepIdentityOnly('google', data)
  assert.deepEqual(Object.keys(data).sort(), ['email', 'id'])
  const gh = { id: 1, accessToken: 'secret', emails: [{ email: 'a@b.co', primary: true, verified: true, visibility: 'private' }] }
  social.keepIdentityOnly('github', gh)
  assert.deepEqual(gh, { id: 1, emails: [{ email: 'a@b.co', primary: true, verified: true }] })
})

// ---------- review fixes (2026-12-02) ----------

test('Google vouches today only for a Gmail address or one in its own Workspace domain: anything else never links', async () => {
  const gmail = socialIdentity('google', { id: '1', email: 'ann@gmail.com', verified_email: true })
  assert.equal(gmail.emailAuthoritative, true)
  const workspace = socialIdentity('google', { id: '2', email: 'ann@acme.com', verified_email: true, hd: 'acme.com' })
  assert.equal(workspace.emailAuthoritative, true)
  // a personal Google account that keeps a work address it was verified with once (the person may have left)
  const kept = socialIdentity('google', { id: '3', email: 'ann@acme.com', verified_email: true })
  assert.equal(kept.emailVerified, true)
  assert.equal(kept.emailAuthoritative, false)
  // another Workspace domain's account cannot vouch for acme.com
  assert.equal(socialIdentity('google', { id: '4', email: 'ann@acme.com', verified_email: true, hd: 'evil.example' }).emailAuthoritative, false)
  assert.equal(socialIdentity('google', { id: '5', email: 'ann@gmail.com', verified_email: false }).emailAuthoritative, false)
  // the existing account stays untouched; a new person with such an address still gets an account
  const ann = member({ emails: [{ address: 'ann@acme.com', verified: true }] })
  const w = world({ users: [ann] })
  await assert.rejects(updateOrCreate(w, 'google', { id: 'g-kept', email: 'ann@acme.com', verified_email: true }), /cannot confirm the address is still yours/)
  assert.equal(ann.services.google, undefined)
  const made = await updateOrCreate(w, 'google', { id: 'g-new', email: 'new@acme.com', verified_email: true, given_name: 'New' })
  assert.equal(w.users.find((u) => u._id === made.userId).emails[0].address, 'new@acme.com')
  // hd is kept with the identity (the server adds it to google-oauth's fields)
  assert.equal(social.keepIdentityOnly('google', { id: '1', hd: 'acme.com', accessToken: 'x' }).hd, 'acme.com')
  const meteor = read('server/social-signin/meteor.js')
  assert.match(meteor, /\['google-oauth'\]\?\.Google\?\.whitelistedFields/)
  assert.match(meteor, /googleFields\.push\('hd'\)/)
  // the address is marked verified after a sign-in only when the provider vouches for it today
  assert.match(meteor, /if \(identity\.email && identity\.emailAuthoritative\) \{/)
})

test('a provider whose saved secret cannot be read here shows no button (no dead control)', async () => {
  const rows = memoryRows()
  const before = createSignInProviders({ rows, master, cacheMs: 0 })
  await before.set({ service: 'google', clientId: GOOGLE_ID, secret: 'GOCSPX-supersecret' }, { userId: 'admin1' })
  const otherKey = createSignInProviders({ rows, master: { key: randomBytes(32), keyId: 'test0002' }, cacheMs: 0 })
  const current = await otherKey.effective('google')
  assert.equal(current.secretUnreadable, true)
  assert.equal(serviceConfigurationDoc('google', current), null)
  assert.equal((await otherKey.list()).providers.find((p) => p.service === 'google').on, false)
})

test('the provider\'s tokens are never parked in Meteor\'s pending credentials, and the redirect URI is the one Meteor sends', () => {
  const meteor = read('server/social-signin/meteor.js')
  assert.match(meteor, /OAuth\._storePendingCredential = async function storeIdentityOnly\(key, credential, \.\.\.rest\) \{[\s\S]{0,200}isSocialService\(credential\.serviceName\)[\s\S]{0,80}keepIdentityOnly\(credential\.serviceName, credential\.serviceData\)/)
  // what the wrapper leaves of GitHub's answer: no token (GitHub's do not expire)
  const parked = { serviceName: 'github', serviceData: { id: 7, accessToken: 'gho_secret', username: 'ann', emails: [{ email: 'a@b.co', primary: true, verified: true, visibility: 'private' }] } }
  social.keepIdentityOnly(parked.serviceName, parked.serviceData)
  assert.doesNotMatch(JSON.stringify(parked), /gho_secret/)
  // OAuth._redirectUri is Meteor.absoluteUrl('_oauth/<service>'): the admin page shows that address
  assert.match(meteor, /const origin = \(\) => String\(Meteor\.absoluteUrl\(\)\)/)
})

test('the page waits for the guest flag before deciding a provider\'s sign-in made a member (no skipped handover)', () => {
  const client = read('imports/api/client/social-signin.js')
  assert.match(client, /if \(!user \|\| typeof user\.isAnonymous !== 'boolean'\) return\s+computation\.stop\(\)\s+if \(!isMember\(user\)\) return/)
})

test('login handler: a student signs in with a linked Google or Microsoft only while the district allows it, 13 and over', async () => {
  const teen = { _id: 's1', isAnonymous: false, classroom: { student: true, ageBand: '13-17', signIn: true }, services: { google: { id: 'g-s1' } } }
  const w = world({ users: [teen] })
  assert.equal((await updateOrCreate(w, 'google', googleData({ id: 'g-s1', email: 'sam@school.example' }))).userId, 's1')
  // the district turns it off: the linked Google no longer signs in
  teen.classroom.signIn = false
  await assert.rejects(updateOrCreate(w, 'google', googleData({ id: 'g-s1', email: 'sam@school.example' })), /has not turned on Google or Microsoft sign-in/)
  // under 13, never, whatever the district says
  const young = { _id: 's2', isAnonymous: false, classroom: { student: true, ageBand: 'under13', signIn: true }, services: { microsoft: { id: 'm-s2' } } }
  await assert.rejects(updateOrCreate(world({ users: [young] }), 'microsoft', { id: 'm-s2', mail: 'kid@school.example' }), /Students under 13/)
})

test('login handler: an address waiting on an account whose person confirmed another is refused in plain words, and nothing is linked', async () => {
  const words = 'ask for an emailed link'
  const users = [{ _id: 'u1', emails: [{ address: 'home@example.com', verified: true }, { address: 'ann@example.com', verified: false }], services: {} }]
  const w = world({ users, vouched: async () => { throw Object.assign(new Error(words), { code: 'second-address' }) } })
  await assert.rejects(updateOrCreate(w, 'google', googleData()), { error: 403, reason: words })
  assert.deepEqual(users[0].services, {})
  assert.equal(users.length, 1)
})
