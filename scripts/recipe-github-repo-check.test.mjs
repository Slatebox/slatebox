// Sync to GitHub's write check (vendor repoCheck) reads the installation's granted permissions, never
// the repository's permissions.push. PROD 2026-12-06: the Slatebox org installation (contents:write,
// pull_requests:write) was kept without permissions (the webhook never stored them), so the check fell
// back to GET /repos' permissions.push, read false, and Recipe Settings › Sync to GitHub said "The
// Slatebox GitHub App cannot write here yet" (with a personal settings link for an org installation).
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-github-repo-check.test.mjs
import assert from 'node:assert/strict'
import { generateKeyPairSync, randomBytes } from 'node:crypto'
import { test } from 'node:test'
import { createVendor } from '../enterprise/server/recipes/vendors/github/index.mjs'
import { keptPermissions, memoryCollection } from '../enterprise/server/recipes/vendors/github/store.mjs'
import { loadMasterKey } from '../web/app/server/metering/vault.mjs'

const NOW = Date.parse('2026-12-06T21:00:00Z')
const REPO = 'Slatebox/slatebox'
const ID = '187540924'
const GRANTED = { metadata: 'read', contents: 'write', pull_requests: 'write', checks: 'write' }
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const settings = { appId: '123', slug: 'slatebox', clientId: 'Iv1.abc', clientSecret: 'cs_test', privateKey: privateKey.export({ type: 'pkcs1', format: 'pem' }), webhookSecret: 'whsec_x' }

// GitHub as an installation token sees it: the repository's permissions say push:false, whatever the App was granted
function fakeGithub({ installation = { permissions: GRANTED }, installationAnswers = true } = {}) {
  const calls = []
  const json = (status, data) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } })
  const fetch = async (input, init = {}) => {
    const url = new URL(String(input))
    const method = init.method || 'GET'
    calls.push({ method, path: url.pathname })
    if (url.pathname === `/app/installations/${ID}/access_tokens` && method === 'POST') return json(201, { token: 'ghs_test', expires_at: new Date(NOW + 3600e3).toISOString() })
    if (url.pathname === `/app/installations/${ID}`) {
      if (!installationAnswers) return json(502, { message: 'Bad gateway' })
      return json(200, { id: Number(ID), app_slug: 'slatebox', account: { login: 'Slatebox', type: 'Organization' }, repository_selection: 'selected', suspended_at: null, ...installation })
    }
    if (url.pathname === `/repos/${REPO}`) return json(200, { full_name: REPO, private: false, default_branch: 'main', permissions: { admin: false, maintain: false, push: false, triage: false, pull: true } })
    if (url.pathname === `/repos/${REPO}/branches/main`) return json(200, { name: 'main', protected: true })
    if (url.pathname === `/repos/${REPO}/branches/slatebox/architecture`) return json(200, { name: 'slatebox/architecture', protected: false })
    return json(404, { message: 'Not Found' })
  }
  return { fetch, calls }
}

async function world(github, doc) {
  const collections = { installations: memoryCollection(), deliveries: memoryCollection(), appSettings: memoryCollection(), flows: memoryCollection() }
  const vendor = createVendor({ collections, master: loadMasterKey({ SLATEBOX_KEY_ENCRYPTION_KEY: randomBytes(32).toString('base64') }), settings: () => settings, fetch: github.fetch, now: () => NOW, origin: () => 'https://app.test', later: () => {} })
  await vendor.stores.installations.upsert(ID, doc)
  await vendor.stores.installations.linkUser(ID, 'tim')
  return vendor
}

// the PROD record of the Slatebox org installation: no permissions kept
const PROD_DOC = { account: 'Slatebox', accountType: 'Organization', allRepos: true, repos: [REPO], suspended: false }

test('an org installation granted contents and pull requests write can write, though GET /repos says push:false', async () => {
  const github = fakeGithub()
  const vendor = await world(github, PROD_DOC)
  const out = await vendor.repoCheck('tim', REPO, { branch: 'slatebox/architecture' })
  assert.equal(out.installed, true)
  assert.equal(out.canRead, true)
  assert.equal(out.canWrite, true)
  assert.equal(out.branchExists, true)
  assert.equal(out.branchProtected, false)
  assert.equal(out.settingsUrl, `https://github.com/organizations/Slatebox/settings/installations/${ID}`)
  // reads only
  assert.deepEqual(github.calls.filter((c) => c.method !== 'GET' && !c.path.endsWith('/access_tokens')), [])
})

test('an installation without pull_requests:write (a pending permission change not yet accepted) cannot write, with the org settings link', async () => {
  const github = fakeGithub({ installation: { permissions: { metadata: 'read', contents: 'write', checks: 'write' } } })
  const vendor = await world(github, PROD_DOC)
  const out = await vendor.repoCheck('tim', REPO)
  assert.equal(out.canWrite, false)
  assert.equal(out.settingsUrl, `https://github.com/organizations/Slatebox/settings/installations/${ID}`)
})

test('when GitHub does not answer for the installation: the kept permissions decide, and none kept is not a refusal', async () => {
  const kept = await world(fakeGithub({ installationAnswers: false }), { ...PROD_DOC, permissions: { contents: 'read', metadata: 'read' } })
  const refused = await kept.repoCheck('tim', REPO)
  assert.equal(refused.canWrite, false)
  assert.equal(refused.settingsUrl, `https://github.com/organizations/Slatebox/settings/installations/${ID}`)
  const unknown = await world(fakeGithub({ installationAnswers: false }), PROD_DOC)
  assert.equal((await unknown.repoCheck('tim', REPO)).canWrite, true)
})

test('kept permissions: GitHub\'s names and levels only', () => {
  assert.deepEqual(keptPermissions({ ...GRANTED, evil: 'root', 'bad key': 'write' }), GRANTED)
  assert.equal(keptPermissions(null), null)
  assert.equal(keptPermissions(['contents']), null)
})
