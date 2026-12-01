// Phones, sign-up and Keycloak's admin console by how far the address reaches (lib/phones.mjs),
// checked without the image: SLATEBOX_MOBILE, SLATEBOX_SIGNUP and SLATEBOX_SSO_ADMIN_PUBLIC.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { PHONE_REDIRECTS, localHost, phoneSettings, ssoAdminWithTunnel } from '../rootfs/opt/slatebox/lib/phones.mjs'
import { SETTINGS } from '../rootfs/opt/slatebox/lib/settings.mjs'

const settingFrom = env => name => (typeof env[name] === 'string' && env[name].trim() ? env[name].trim() : undefined)
const phones = (address, env = {}, tunnel = false) => phoneSettings({ setting: settingFrom(env), url: new URL(address), tunnel })

test('the settings are ones the image accepts', () => {
  for (const name of ['SLATEBOX_MOBILE', 'SLATEBOX_SIGNUP', 'SLATEBOX_SSO_ADMIN_PUBLIC']) assert.ok(SETTINGS.includes(name), name)
})

test('a team address or own tunnel: phones on and sign-up by invitation, unless set otherwise', () => {
  const team = phones('https://acme.slatebox.team', {}, true)
  assert.deepEqual(team.mobile, { enabled: true, initial: true, setBy: 'default', clientId: 'slatebox-viewer', redirects: [...PHONE_REDIRECTS] })
  assert.equal(team.signup, 'invite')
  assert.equal(team.reach, 'internet')
  assert.equal(team.tunnelKind, 'team')
  assert.equal(team.mobileState, 'on')
  const own = phones('https://boards.example.com', {}, true)
  assert.equal(own.tunnelKind, 'own')
  assert.equal(own.mobile.initial, true)
  assert.equal(own.signup, 'invite')
  const chosen = phones('https://acme.slatebox.team', { SLATEBOX_MOBILE: 'off', SLATEBOX_SIGNUP: 'open' }, true)
  assert.deepEqual(chosen.mobile, { enabled: false, initial: false, setBy: 'SLATEBOX_MOBILE', lockedBy: 'SLATEBOX_MOBILE' })
  assert.equal(chosen.signup, 'open')
  assert.equal(chosen.mobileState, 'off')
})

test('own domain without a tunnel: phones allowed but off until Admin › Phones, sign-up open; SLATEBOX_MOBILE=on starts them on', () => {
  const plain = phones('https://boards.example.com')
  assert.equal(plain.mobile.enabled, true)
  assert.equal(plain.mobile.initial, false)
  assert.deepEqual(plain.mobile.redirects, ['com.slatebox.viewer://oauth'])
  assert.equal(plain.mobileState, 'admin')
  assert.equal(plain.signup, 'open')
  assert.equal(plain.reach, 'internet')
  assert.equal(plain.tunnelKind, null)
  const on = phones('https://boards.example.com', { SLATEBOX_MOBILE: 'ON', SLATEBOX_SIGNUP: 'invite' })
  assert.equal(on.mobile.initial, true)
  assert.equal(on.mobile.setBy, 'SLATEBOX_MOBILE')
  assert.equal(on.signup, 'invite')
})

test('localhost, an IP, a one-word name or plain http: phones locked off; SLATEBOX_MOBILE=on is refused at start', () => {
  for (const address of ['http://localhost:7070', 'https://localhost:8443', 'https://192.168.1.20', 'http://boards.example.com', 'https://slatebox', 'https://box.localhost']) {
    const off = phones(address)
    assert.equal(off.mobile.enabled, false, address)
    assert.equal(off.mobile.lockedBy, 'address', address)
    assert.equal(off.mobile.redirects, undefined, address)
    assert.match(off.summary.phones, /https address with a public name/)
    assert.throws(() => phones(address, { SLATEBOX_MOBILE: 'on' }), /SLATEBOX_MOBILE=on needs an https address with a public name/, address)
  }
  assert.equal(phones('http://localhost:7070').reach, 'local')
  assert.ok(localHost('10.0.0.4') && localHost('intranet') && !localHost('acme.slatebox.team'))
})

test('a value that is not a choice is refused with the choices named', () => {
  assert.throws(() => phones('https://acme.slatebox.team', { SLATEBOX_MOBILE: 'yes' }, true), /SLATEBOX_MOBILE must be on or off/)
  assert.throws(() => phones('https://acme.slatebox.team', { SLATEBOX_SIGNUP: 'closed' }, true), /SLATEBOX_SIGNUP must be invite or open/)
})

test('the rendered settings switch the phone app client on (viewer.mjs), and off when locked', async () => {
  const { viewerClient } = await import('../../web/app/server/oauth/viewer.mjs')
  const client = viewerClient({ mobile: phones('https://acme.slatebox.team', {}, true).mobile })
  assert.equal(client.clientId, 'slatebox-viewer')
  assert.deepEqual(client.redirects, ['com.slatebox.viewer://oauth'])
  assert.ok(viewerClient({ mobile: phones('https://boards.example.com').mobile }), 'allowed (Admin › Phones decides whether it is on)')
  assert.equal(viewerClient({ mobile: phones('http://localhost:7070').mobile }), null)
  assert.equal(viewerClient({ mobile: phones('https://acme.slatebox.team', { SLATEBOX_MOBILE: 'off' }, true).mobile }), null)
})

test('Keycloak admin console with a tunnel: closed on the public address unless SLATEBOX_SSO_ADMIN=open and SLATEBOX_SSO_ADMIN_PUBLIC=yes', () => {
  const sso = { enabled: true, adminOpen: true }
  const admin = (env, tunnel = true, given = sso) => ssoAdminWithTunnel({ setting: settingFrom(env), sso: given, tunnel })
  assert.deepEqual(admin({}), { adminOpen: false, localOnly: true })
  assert.deepEqual(admin({ SLATEBOX_SSO_ADMIN: 'open' }), { adminOpen: false, localOnly: true })
  assert.deepEqual(admin({ SLATEBOX_SSO_ADMIN: 'open', SLATEBOX_SSO_ADMIN_PUBLIC: 'yes' }), { adminOpen: true, localOnly: false })
  assert.deepEqual(admin({}, false), { adminOpen: true, localOnly: false }, 'no tunnel: as before')
  assert.deepEqual(admin({}, true, { enabled: true, adminOpen: false }), { adminOpen: false, localOnly: false }, 'closed everywhere stays closed everywhere')
  assert.throws(() => admin({ SLATEBOX_SSO_ADMIN_PUBLIC: 'true' }), /SLATEBOX_SSO_ADMIN_PUBLIC must be yes/)
  assert.throws(() => admin({ SLATEBOX_SSO_ADMIN_PUBLIC: 'yes' }, true, { enabled: false, adminOpen: true }), /also needs SLATEBOX_SSO=keycloak/)
})

test('configure.mjs renders settings.mobile and selfHosted.signup after SLATEBOX_SETTINGS, so they cannot be switched on past the address', () => {
  const source = readFileSync(new URL('../rootfs/opt/slatebox/lib/configure.mjs', import.meta.url), 'utf8')
  const merged = source.indexOf('const settings = mergeSettings(extra')
  const mobile = source.indexOf('settings.mobile = {')
  assert.ok(merged > 0 && mobile > merged, 'settings.mobile is set after the operator\'s SLATEBOX_SETTINGS')
  assert.match(source, /\.\.\.phones\.mobile \}/, 'the rendered values win over SLATEBOX_SETTINGS.mobile')
  assert.match(source, /signup: phones\.signup, reach: phones\.reach, tunnel: phones\.tunnelKind/)
  assert.match(source, /HTTPS ends at Cloudflare; your slates, files and database stay on your server\./)
  assert.match(source, /SLATEBOX_MOBILE: phones\.mobileState/)
  assert.match(source, /host \$\{url\.hostname\}/, 'the tunnel closes the console by host, so localhost still reaches it')
})
