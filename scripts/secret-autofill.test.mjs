// Browsers must never autofill a saved Slatebox sign-in into a field that takes someone else's secret.
// 2026-12-06 on PROD, while installing "Living architecture: infrastructure", Chrome filled the owner's
// Slatebox password into Hetzner's "Read-only API token" box and the owner's email into Repositories.
// autoComplete="off" is ignored on password-type fields, so every such field spreads secretInputAttrs
// (web/app/imports/ui/common/secretInput.mjs): autocomplete new-password, a name with no sign-in words,
// and the 1Password / LastPass / Bitwarden ignore markers. Only real Slatebox sign-in fields are exempt.
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { fieldName, plainInputAttrs, secretInputAttrs, PASSWORD_MANAGER_IGNORE } from '../web/app/imports/ui/common/secretInput.mjs'
import { INFRA_PROVIDERS } from '../enterprise/common/recipes/infra-providers.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (path) => readFileSync(join(root, path), 'utf8')

// The person's own Slatebox sign-in (sign in, sign up, reset, change password, confirm it is you, claim
// an account): these are meant to be filled from the password manager.
const SIGN_IN_FILES = new Set([
  'web/app/imports/ui/pages/Login.jsx',
  'web/app/imports/ui/common/Register.jsx',
  'web/app/imports/ui/pages/ResetPassword.jsx',
  'web/app/imports/ui/pages/ConfirmAddress.jsx',
  'web/app/imports/ui/pages/Profile.jsx',
  'web/app/imports/ui/components/recipes/InstallAccount.jsx',
  'web/app/imports/ui/components/billing/pay/ClaimStep.jsx',
  'web/app/imports/ui/components/profile/ConnectedSignIns.jsx',
])

const UI_ROOTS = ['web/app/imports/ui', 'web/app/client', 'enterprise/client']
const uiFiles = () => execFileSync('git', ['ls-files', '--', ...UI_ROOTS], { cwd: root, encoding: 'utf8' })
  .split('\n').filter((f) => /\.(jsx|tsx|js)$/.test(f) && !/\.test\./.test(f))

// One JSX element's opening tag, from `<Name` to the `>` or `/>` that closes it (braces skipped).
function elementAt(src, start) {
  let depth = 0
  for (let i = start; i < src.length; i++) {
    const c = src[i]
    if (c === '{') depth++
    else if (c === '}') depth--
    else if (depth === 0 && c === '>') return src.slice(start, i + 1)
  }
  return src.slice(start)
}

// Every input-like element in the app that is (or can be) a password field.
function passwordFields() {
  const out = []
  for (const file of uiFiles()) {
    const src = read(file)
    const opener = /<(TextField|input|Input|OutlinedInput|FilledInput|InputBase)\b/g
    let m
    while ((m = opener.exec(src))) {
      const el = elementAt(src, m.index)
      if (/\btype=(?:"password"|\{[^}]*'password')/.test(el)) out.push({ file, el, line: src.slice(0, m.index).split('\n').length })
    }
  }
  return out
}

test('secret-field attributes: new-password, no sign-in words in the name, every password manager told to ignore it', () => {
  const a = secretInputAttrs('hetzner token')
  assert.equal(a.autoComplete, 'new-password')
  assert.equal(a.name, 'sbx-secret-hetzner-token')
  for (const [k, v] of Object.entries(PASSWORD_MANAGER_IGNORE)) assert.equal(a[k], v, k)
  assert.equal(a['data-1p-ignore'], 'true')
  assert.equal(a['data-lpignore'], 'true')
  assert.equal(a['data-bwignore'], 'true')
  assert.equal(secretInputAttrs('code', { kind: 'one-time-code' }).autoComplete, 'one-time-code')
  for (const name of ['password', 'Email', 'username', 'login password', 'current-password', 'sign-in pwd']) {
    assert.doesNotMatch(fieldName(name), /pass|pwd|mail|user|login|sign-?in|current/i, name)
    assert.doesNotMatch(secretInputAttrs(name).name, /pass|pwd|mail|user|login/i, name)
  }
  const p = plainInputAttrs('recipe repos')
  assert.equal(p.autoComplete, 'off')
  assert.equal(p.name, 'sbx-field-recipe-repos')
  assert.equal(p['data-1p-ignore'], 'true')
})

test('every password-type field outside the Slatebox sign-in spreads secretInputAttrs', () => {
  const fields = passwordFields()
  assert.ok(fields.length >= 20, `found only ${fields.length} password fields: the scan is broken`)
  const bad = fields
    .filter((f) => !SIGN_IN_FILES.has(f.file))
    .filter((f) => !/secretInputAttrs\(/.test(f.el))
    .map((f) => `${f.file}:${f.line}`)
  assert.deepEqual(bad, [], `password fields a browser can autofill a saved sign-in into:\n${bad.join('\n')}`)
  // none still leans on autoComplete="off", which browsers ignore on password fields
  const off = fields.filter((f) => /autoComplete(?:="off"|: 'off')/.test(f.el)).map((f) => `${f.file}:${f.line}`)
  assert.deepEqual(off, [])
})

test('the real sign-in fields stay fillable: each names current-password or new-password itself', () => {
  for (const f of passwordFields().filter((x) => SIGN_IN_FILES.has(x.file))) {
    assert.match(f.el, /autoComplete="(current-password|new-password)"/, `${f.file}:${f.line}`)
  }
})

// The fields named in the 2026-12-06 report, by where they live
const SECRET_FIELDS = [
  ['cloud provider keys (Hetzner, Linode, Scaleway; AWS account; DigitalOcean, OVHcloud, Vultr sign in by OAuth)', 'enterprise/client/recipes/ConfigForm.jsx', /f\.secret \? secretInputAttrs\(`\$\{o\.value\} \$\{f\.key\}`\) : plainInputAttrs\(/],
  ['BYOK model keys (profile)', 'web/app/imports/ui/components/profile/AISettings.jsx', /secretInputAttrs\('model key'\)/],
  ['BYOK model keys (billing)', 'web/app/imports/ui/components/billing/OwnKeys.jsx', /secretInputAttrs\('own model key'\)/],
  ['the address beside an own model\'s key', 'web/app/imports/ui/components/billing/OwnKeys.jsx', /plainInputAttrs\('own model address'\)/],
  ['the model name beside an own model\'s key', 'web/app/imports/ui/components/billing/OwnKeys.jsx', /plainInputAttrs\('own model'\)/],
  ['compliance-tool keys (Drata, Sprinto, Vanta, …)', 'enterprise/client/ComplianceTools.jsx', /f\.mask \? secretInputAttrs\(/],
  ['agent keys and tokens', 'enterprise/client/InviteWalkthrough.jsx', /secretInputAttrs\('agent key'\)/],
  ['integration client secrets', 'web/app/imports/ui/pages/admin/ai/IntegrationApps.jsx', /secretInputAttrs\(`\$\{app\.provider\} client secret`\)/],
  ['integration signing and webhook secrets', 'web/app/imports/ui/pages/admin/ai/IntegrationApps.jsx', /secretInputAttrs\(`\$\{app\.provider\} signing secret`\)/],
  ['self-host model provider keys', 'web/app/imports/ui/pages/admin/ai/Providers.jsx', /secretInputAttrs\('provider key'\)/],
  ['self-host sign-in provider secrets', 'web/app/imports/ui/pages/admin/SignInProviders.jsx', /secretInputAttrs\('provider client secret'\)/],
  ['single sign-on secrets', 'web/app/imports/ui/components/teams/security/SsoConnectionsCard.jsx', /f\.secret \? secretInputAttrs\(/],
  ['roster (LTI / OneRoster) client secret', 'web/app/imports/ui/pages/Classes.jsx', /secretInputAttrs\('roster client secret'\)/],
  ['the fields beside a roster client secret', 'web/app/imports/ui/pages/Classes.jsx', /plainInputAttrs\('roster address'\)[^]*plainInputAttrs\('roster client id'\)[^]*plainInputAttrs\('roster token address'\)/],
  ['the client id beside an integration secret', 'web/app/imports/ui/pages/admin/ai/IntegrationApps.jsx', /plainInputAttrs\(`\$\{app\.provider\} client id`\)/],
  ['the organization on the page of the GitHub App\'s secrets', 'web/app/imports/ui/pages/admin/ai/GithubAppCard.jsx', /plainInputAttrs\('github organization'\)/],
  ['the organization beside an agent\'s key', 'enterprise/client/InviteWalkthrough.jsx', /plainInputAttrs\('agent organization'\)/],
  ['the name beside single sign-on secrets', 'web/app/imports/ui/components/teams/security/SsoConnectionsCard.jsx', /plainInputAttrs\('sso button'\)/],
  ['LTI platform fields', 'web/app/imports/ui/pages/admin/ai/LtiPlatforms.jsx', /plainInputAttrs\(`lti \$\{key\}`\)/],
  ['Slatebox Cloud library token', 'web/app/imports/ui/components/library/packages/LibrarySyncCard.jsx', /secretInputAttrs\('cloud api token'\)/],
  ['export and import passphrases', 'web/app/imports/ui/components/teams/ExportEverything.jsx', /secretInputAttrs\('export phrase again'\)/],
  ['import passphrase', 'web/app/imports/ui/pages/admin/TeamImports.jsx', /secretInputAttrs\('import phrase'\)/],
  ['link passwords', 'web/app/imports/ui/components/slate/LinkProtection.jsx', /secretInputAttrs\('link guard'\)/],
  ['link gate', 'web/app/imports/ui/pages/LinkGate.jsx', /secretInputAttrs\('link guard'\)/],
  ['link password in chat', 'web/app/imports/ui/components/chat-cards/share-present.jsx', /secretInputAttrs\('link guard'\)/],
]

test('each secret field named in the 2026-12-06 report takes the secret-field attributes', () => {
  for (const [what, file, pattern] of SECRET_FIELDS) assert.match(read(file), pattern, what)
})

test('every cloud key field marked secret is one ConfigForm renders with the secret attributes', () => {
  const keyed = INFRA_PROVIDERS.filter((p) => p.via === 'key')
  assert.ok(keyed.some((p) => p.id === 'hetzner'))
  for (const p of keyed) assert.ok((p.fields || []).some((f) => f.secret), `${p.id} has a secret field`)
  const form = read('enterprise/client/recipes/ConfigForm.jsx')
  const keyFields = form.slice(form.indexOf('const keyFields'), form.indexOf('return (', form.indexOf('const keyFields')))
  assert.match(keyFields, /type=\{f\.secret \? 'password' : 'text'\}/)
  assert.match(keyFields, /secretInputAttrs\(/)
  assert.doesNotMatch(keyFields, /autoComplete="off"/)
})

test('the plain recipe fields (Repositories and the rest) are named off-pattern with autocomplete off', () => {
  const form = read('enterprise/client/recipes/ConfigForm.jsx')
  const picker = form.slice(form.indexOf('function PickerField'), form.indexOf('function FilesField'))
  assert.match(picker, /inputProps=\{\{ \.\.\.params\.inputProps, \.\.\.plainInputAttrs\(`recipe \$\{field\.key\}`\) \}\}/, 'Repositories picker')
  // every Autocomplete and text field in the form gets the plain attributes
  const renders = form.match(/renderInput=\{\(params\) => <TextField \{\.\.\.params\}[^>]*/g) || []
  assert.ok(renders.length >= 4)
  for (const r of renders) assert.match(r, /plainInputAttrs\(/, r.slice(0, 120))
})
