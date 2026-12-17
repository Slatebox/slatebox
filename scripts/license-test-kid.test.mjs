// TEST Cloud's license keys never work on a real install (2026-12-17): TEST (test.slatebox.com, Stripe
// test cards) signed bought on-prem keys with the production key, so a 4242 card bought a Business license
// every install accepted offline. Three guards (web/app/server/enterprise-license.mjs):
//   1. installs trust production keys only; TEST Cloud's key only with SLATEBOX_ACCEPT_TEST_LICENSES=1 in
//      the environment, which the published self-host image never sets;
//   2. Cloud refuses to issue with a production key off the production root URL (licenseSignerProblem,
//      used by the issuer's gate), and with a TEST key on production;
//   3. a deny list of license ids, checked offline, holds the one key TEST issued with the production key.
import assert from 'node:assert/strict'
import { generateKeyPairSync } from 'node:crypto'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import {
  installLicenseKeys, LICENSE_KEYS, licenseSignerProblem, PRODUCTION_CLOUD_ORIGIN, REVOKED_LICENSE_IDS, signLicense,
  TEST_LICENSE_KEYS, TEST_LICENSES_ENV, verifyLicense,
} from '../web/app/server/enterprise-license.mjs'
import { licenseIssuerConfigured } from '../web/app/server/licenses/issuer.mjs'
import { planOf } from '../web/app/server/selfhost-options/upgrade.mjs'

const root = new URL('..', import.meta.url).pathname
const read = (path) => readFileSync(join(root, path), 'utf8')
const NOW = Date.parse('2026-12-20T12:00:00Z')
const TEST_KID = 'slatebox-test-2026-12'
const PROD_KID = 'slatebox-2026-11'
const pem = (pair) => pair.privateKey.export({ type: 'pkcs8', format: 'pem' })
const spki = (pair) => pair.publicKey.export({ type: 'spki', format: 'der' }).toString('base64')
// A bought on-prem key as TEST Cloud's upgrade makes it (server-upgrade.mjs), bound to this install.
const bought = (fields = {}) => ({ id: 'onprem_sub_test1', licensee: 'Walk', kind: 'on-prem', issuedAt: '2026-12-17', expiresAt: '2027-01-17', hosts: ['localhost'], seats: 1, term: 'month', ...fields })

test('the key sets: production only by default, TEST Cloud\'s key kept apart', () => {
  assert.deepEqual(Object.keys(LICENSE_KEYS), [PROD_KID], 'LICENSE_KEYS holds production keys only')
  assert.deepEqual(Object.keys(TEST_LICENSE_KEYS), [TEST_KID])
  for (const kid of Object.keys(TEST_LICENSE_KEYS)) assert.equal(Object.hasOwn(LICENSE_KEYS, kid), false)
  for (const value of Object.values(TEST_LICENSE_KEYS)) {
    assert.match(value, /^MCowBQYDK2VwAyEA[\w+/]{43}=$/)
    assert.equal(Object.values(LICENSE_KEYS).includes(value), false, 'TEST never reuses a production key')
  }
  assert.equal(TEST_LICENSES_ENV, 'SLATEBOX_ACCEPT_TEST_LICENSES')
  assert.equal(installLicenseKeys(), LICENSE_KEYS)
  assert.equal(installLicenseKeys({ env: {} }), LICENSE_KEYS)
  for (const value of ['true', 'yes', '0', '', ' 1', 'on']) assert.equal(installLicenseKeys({ env: { [TEST_LICENSES_ENV]: value } }), LICENSE_KEYS, `only exactly "1" turns it on (${JSON.stringify(value)})`)
  const both = installLicenseKeys({ env: { [TEST_LICENSES_ENV]: '1' } })
  assert.deepEqual(both, { ...LICENSE_KEYS, ...TEST_LICENSE_KEYS }, 'with the flag: production keys and TEST Cloud\'s')
})

test('a license signed by the TEST kid is rejected by a default install, and checked against TEST\'s key only with the flag', async () => {
  // Signed under TEST's key id (the real private half lives only in TEST's secrets; any key shows the lookup).
  const someone = generateKeyPairSync('ed25519')
  const key = await signLicense(bought(), { kid: TEST_KID, privateKey: someone.privateKey })
  assert.equal(verifyLicense(key, { host: 'localhost', now: NOW }).reason, 'unknown_key', 'default verifier: TEST kid unknown')
  assert.equal(verifyLicense(key, { keys: installLicenseKeys({ env: {} }), host: 'localhost', now: NOW }).reason, 'unknown_key')
  assert.equal(planOf(key, { host: 'localhost', now: NOW }), null, 'the upgrade keeps nothing (planOf default keys)')
  assert.equal(planOf(key, { host: 'localhost', keys: installLicenseKeys({ env: {} }), now: NOW }), null)
  // With the flag the TEST public key is consulted: this forged one then fails on its signature.
  assert.equal(verifyLicense(key, { keys: installLicenseKeys({ env: { [TEST_LICENSES_ENV]: '1' } }), host: 'localhost', now: NOW }).reason, 'bad_signature')
  // A key that verifies under a TEST-style key set works only where that set is trusted.
  const testPair = generateKeyPairSync('ed25519')
  const real = await signLicense(bought(), { kid: TEST_KID, privateKey: testPair.privateKey })
  assert.equal(planOf(real, { host: 'localhost', keys: { [TEST_KID]: spki(testPair) }, now: NOW })?.active, true)
  assert.equal(planOf(real, { host: 'localhost', keys: LICENSE_KEYS, now: NOW }), null)
})

test('the deny list: the key TEST issued with the production key is refused offline, by id', async () => {
  assert.ok(REVOKED_LICENSE_IDS.includes('onprem_sub_0Unijh0kGBdxtSKoFf7lQ3oI'))
  assert.ok(Object.isFrozen(REVOKED_LICENSE_IDS))
  const pair = generateKeyPairSync('ed25519')
  const keys = { [PROD_KID]: spki(pair) }
  // Same id, kind, host and dates as the leaked key, signed by a key the verifier trusts.
  for (const seats of [1, 2]) {
    const leaked = await signLicense(bought({ id: 'onprem_sub_0Unijh0kGBdxtSKoFf7lQ3oI', seats }), { kid: PROD_KID, privateKey: pair.privateKey })
    const checked = verifyLicense(leaked, { keys, host: 'localhost', now: NOW })
    assert.equal(checked.valid, false)
    assert.equal(checked.reason, 'revoked')
    assert.equal(checked.license.id, 'onprem_sub_0Unijh0kGBdxtSKoFf7lQ3oI')
    assert.equal(planOf(leaked, { host: 'localhost', keys, now: NOW }), null)
  }
  // Another id under the same key still works; a caller's own list adds to the shipped one.
  const fine = await signLicense(bought({ id: 'onprem_sub_fine' }), { kid: PROD_KID, privateKey: pair.privateKey })
  assert.equal(verifyLicense(fine, { keys, host: 'localhost', now: NOW }).valid, true)
  assert.equal(verifyLicense(fine, { keys, host: 'localhost', now: NOW, revoked: ['onprem_sub_fine'] }).reason, 'revoked')
  assert.equal(verifyLicense(fine, { keys, host: 'localhost', now: NOW, revoked: [] }).valid, true)
})

test('Cloud refuses to issue with a production key on a root URL that is not production', () => {
  const prod = generateKeyPairSync('ed25519')
  const test_ = generateKeyPairSync('ed25519')
  const productionKeys = { [PROD_KID]: spki(prod) }
  const testKeys = { [TEST_KID]: spki(test_) }
  const at = (signer, baseUrl, ROOT_URL) => licenseSignerProblem({ settings: { public: { baseUrl }, licenses: { signer } }, env: ROOT_URL ? { ROOT_URL } : {}, productionKeys, testKeys })
  const prodSigner = { kid: PROD_KID, privateKey: pem(prod) }
  const testSigner = { kid: TEST_KID, privateKey: pem(test_) }
  assert.equal(PRODUCTION_CLOUD_ORIGIN, 'https://app.slatebox.com')
  // production key, production root: allowed (trailing slash and path do not matter, the origin does)
  assert.equal(at(prodSigner, 'https://app.slatebox.com', 'https://app.slatebox.com'), null)
  assert.equal(at(prodSigner, 'https://app.slatebox.com/', undefined), null)
  // production key anywhere else: refused, whichever of baseUrl / ROOT_URL says so, or when neither says
  assert.equal(at(prodSigner, 'https://test.slatebox.com', 'https://test.slatebox.com'), 'production_key_off_production')
  assert.equal(at(prodSigner, 'https://app.slatebox.com', 'https://test.slatebox.com'), 'production_key_off_production')
  assert.equal(at(prodSigner, 'https://test.slatebox.com', 'https://app.slatebox.com'), 'production_key_off_production')
  assert.equal(at(prodSigner, undefined, undefined), 'production_key_off_production')
  assert.equal(at(prodSigner, 'http://app.slatebox.com', undefined), 'production_key_off_production')
  assert.equal(at(prodSigner, 'https://app.slatebox.com.evil.test', undefined), 'production_key_off_production')
  assert.equal(at(prodSigner, 'http://localhost:3000', undefined), 'production_key_off_production')
  // the production private key under another (or TEST's) key id is still the production key: by its public half
  assert.equal(at({ kid: 'renamed', privateKey: pem(prod) }, 'https://test.slatebox.com', undefined), 'production_key_off_production')
  assert.equal(at({ kid: TEST_KID, privateKey: pem(prod) }, 'https://test.slatebox.com', undefined), 'production_key_off_production')
  // TEST's own key on TEST: allowed. TEST's key on production: refused. A known key id with another private key: refused.
  assert.equal(at(testSigner, 'https://test.slatebox.com', 'https://test.slatebox.com'), null)
  assert.equal(at(testSigner, 'https://app.slatebox.com', 'https://app.slatebox.com'), 'test_key_on_production')
  assert.equal(at({ kid: TEST_KID, privateKey: pem(generateKeyPairSync('ed25519')) }, 'https://test.slatebox.com', undefined), 'signer_mismatch')
  assert.equal(at({ kid: PROD_KID, privateKey: pem(generateKeyPairSync('ed25519')) }, 'https://app.slatebox.com', undefined), 'signer_mismatch')
  assert.equal(at({ kid: TEST_KID, privateKey: '-----BEGIN PRIVATE KEY-----' }, 'https://test.slatebox.com', undefined), 'signer_unreadable')
  // no signer: nothing to refuse (nothing is issued anyway)
  assert.equal(licenseSignerProblem({ settings: { public: { baseUrl: 'https://test.slatebox.com' } } }), null)
  // The real key ids: the production id off production is refused with the shipped key sets too.
  assert.equal(licenseSignerProblem({ settings: { public: { baseUrl: 'https://test.slatebox.com' }, licenses: { signer: { kid: PROD_KID, privateKey: pem(prod) } } }, env: { ROOT_URL: 'https://test.slatebox.com' } }), 'production_key_off_production')
  assert.equal(licenseSignerProblem({ settings: { public: { baseUrl: 'https://test.slatebox.com' }, licenses: { signer: { kid: TEST_KID, privateKey: pem(prod) } } }, env: { ROOT_URL: 'https://test.slatebox.com' } }), 'signer_mismatch', 'a key that is not TEST\'s under TEST\'s id')
})

test('the issuer gate (licenseIssuerConfigured) is closed whenever the signer is refused', () => {
  const prod = generateKeyPairSync('ed25519')
  const settingsAt = (baseUrl, kid) => ({ public: { baseUrl }, licenses: { signer: { kid, privateKey: pem(prod) } } })
  // the shipped production key id with any private key off production: closed
  assert.equal(licenseIssuerConfigured(settingsAt('https://test.slatebox.com', PROD_KID), { ROOT_URL: 'https://test.slatebox.com' }), false)
  assert.equal(licenseIssuerConfigured(settingsAt('https://test.slatebox.com', PROD_KID)), false, 'env defaults to none: still closed')
  assert.equal(licenseIssuerConfigured(settingsAt('https://test.slatebox.com', TEST_KID), { ROOT_URL: 'https://test.slatebox.com' }), false, 'mismatch: closed')
  // an unknown key id off production: open (nobody trusts its keys)
  assert.equal(licenseIssuerConfigured(settingsAt('https://test.slatebox.com', 'dev-key'), { ROOT_URL: 'https://test.slatebox.com' }), true)
})

test('wiring: Cloud\'s issuer and device purpose use the env-aware gate; the install checks bought keys with installLicenseKeys', () => {
  const licenses = read('web/app/server/licenses/meteor.js')
  assert.match(licenses, /const gate = \(\) => cloudOn\(\) && licenseIssuerConfigured\(Meteor\.settings, process\.env\)/)
  assert.match(licenses, /licenseSignerProblem\(\{ settings: Meteor\.settings, env: process\.env \}\)/, 'startup says why it refuses')
  // every signer use sits behind the gate
  assert.equal((licenses.match(/Meteor\.settings\.licenses\.signer/g) || []).length, 2)
  assert.match(licenses, /const upgradeGate = \(\) => gate\(\) &&/)
  assert.match(licenses, /if \(!upgradeGate\(\)\) return null/)
  assert.match(read('web/app/server/oauth/meteor.js'), /licenseIssuerConfigured\(Meteor\.settings, process\.env\)/)
  assert.doesNotMatch(read('web/app/server/oauth/meteor.js'), /licenseIssuerConfigured\(Meteor\.settings\)/)
  const install = read('web/app/server/selfhost-options/meteor.js')
  assert.match(install, /keys: installLicenseKeys\(\{ env: process\.env \}\)/)
  // the install's verifier defaults to production keys
  assert.match(read('web/app/server/selfhost-options/upgrade.mjs'), /export function planOf\(key, \{ host, keys = LICENSE_KEYS,/)
})

test('the published self-host image and its kit never set the TEST flag', () => {
  const files = []
  const walk = (dir) => {
    for (const name of readdirSync(join(root, dir))) {
      if (name === 'node_modules' || name === 'tests') continue
      const path = join(dir, name)
      if (statSync(join(root, path)).isDirectory()) walk(path)
      else files.push(path)
    }
  }
  walk('self-host')
  assert.ok(files.some((path) => path.endsWith('Dockerfile')) && files.some((path) => path.endsWith('compose.yaml')))
  for (const path of [...files, 'web/app/settings.example.json'].filter((path) => !/\.(png|jpe?g|gif|webp|ico|woff2?|tgz|gz)$/i.test(path))) {
    let text
    try {
      text = read(path)
    } catch {
      continue
    }
    assert.doesNotMatch(text, new RegExp(TEST_LICENSES_ENV), `${path} must not set ${TEST_LICENSES_ENV}`)
    assert.doesNotMatch(text, new RegExp(TEST_KID), `${path} must not name TEST Cloud's key`)
  }
})
