// /login is drawn in its place once (2026-12-19: CLS 0.057 on a phone). Two things moved it: the heading's font came after
// the heading and took it from two lines to one, and the buttons for this server's ways to sign in came one by one.
// Run: node --import ./scripts/one-engine.mjs --test scripts/sign-in-hint.test.mjs
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { SIGN_IN_HINT_ID, readSignInHint, signInHintHtml } from '../web/app/imports/api/common/sign-in-hint.mjs'
import { HEADING_FONT, signInHead } from '../web/app/server/first-load/sign-in-head.mjs'

const app = new URL('../web/app/', import.meta.url)
const read = (path) => readFileSync(new URL(path, app), 'utf8')
// a document that holds what the server sent
const page = (html) => ({ getElementById: (id) => { const found = new RegExp(`<script type="application/json" id="${id}">(.*?)</script>`).exec(html); return found && { textContent: found[1] } } })
const NONE = { passkeys: false, social: [], school: [] }

test('the page carries the ways this server has, and reads them back in their fixed order', () => {
  const html = signInHintHtml({ passkeys: true, social: ['microsoft', 'google'], school: ['clever'] })
  assert.deepEqual(readSignInHint(page(html)), { passkeys: true, social: ['google', 'microsoft'], school: ['clever'] })
  assert.deepEqual(readSignInHint(page(signInHintHtml({}))), NONE)
})

test('only known names are written or read: nothing a setting holds reaches the page', () => {
  const html = signInHintHtml({ passkeys: 'yes', social: ['google', '</script><script>alert(1)</script>', { service: 'github' }], school: 'clever', clientId: 'abc' })
  assert.equal(html, `<script type="application/json" id="${SIGN_IN_HINT_ID}">{"passkeys":false,"social":["google"],"school":[]}</script>`)
  for (const doc of [undefined, null, {}, page(''), page(`<script type="application/json" id="${SIGN_IN_HINT_ID}">{no</script>`)]) assert.deepEqual(readSignInHint(doc), NONE)
})

test('a way that cannot be read is left out; the sign-in page never fails with it', async () => {
  const html = await signInHead({ passkeys: () => true, social: async () => { throw new Error('database down') }, school: async () => ['classlink'] })
  assert.deepEqual(readSignInHint(page(html)), { passkeys: true, social: [], school: ['classlink'] })
  assert.match(html, /^<link rel="preload" href="\/brand\/ArchivoNarrow-Bold\.ttf" as="font" type="font\/ttf" crossorigin>/)
})

test('the font asked for early is the one the heading uses, and the face that waits for it is as wide', () => {
  const theme = read('imports/ui/common/muiThemes.js')
  assert.ok(existsSync(new URL(`public${HEADING_FONT}`, app)))
  assert.ok(theme.includes(`font-family: 'Archivo Narrow'; font-weight: 700; font-style: normal; src: url('${HEADING_FONT}')`))
  assert.match(theme, /font-family: 'Archivo Narrow Wait'; font-weight: 700; font-style: normal; src: local\('Arial Bold'\)[^;]*; size-adjust: 82%;/)
  assert.match(read('imports/ui/pages/Login.jsx'), /fontFamily: '"Archivo Narrow", "Archivo Narrow Wait", Arial, sans-serif'/)
})

test('/login and /signup send it, and the buttons start from it; the live answer decides', () => {
  const startup = read('server/startup.js')
  assert.match(startup, /pathname === '\/login' \|\| pathname === '\/signup'[\s\S]{0,300}sink\.appendToHead\(await signInHead\(waysToSignIn\)\)/)
  assert.match(startup, /fields: \{ service: 1, clientId: 1 \}/, 'never a secret')
  const social = read('imports/ui/social/SocialSignIn.jsx')
  assert.match(social, /const providers = waiting && !sso\.only \? expected : known/)
  assert.match(social, /disabled=\{waiting\}/, 'a button whose provider has not arrived cannot start a sign-in')
  assert.match(read('imports/ui/classes/SchoolSignInButtons.jsx'), /useState\(\(\) => readSignInHint\(globalThis\.document\)\.school\)/)
  const passkey = read('imports/ui/passkeys/PasskeySignIn.jsx')
  assert.match(passkey, /readSignInHint\(globalThis\.document\)\.passkeys && browserHasPasskeys\(\)/)
  assert.match(passkey, /setAvailable\(offered\)/)
})

test("the zoom control's room above a cookie notice is in the page's own stylesheet, not in one that comes later", () => {
  assert.match(read('imports/ui/common/main.css'), /\n\.slatebox-zoom-slider\{--slatebox-zoom-offset:var\(--sb-cookie-room,0px\)\}/)
  assert.doesNotMatch(read('imports/ui/components/workshop/boardChromeStyles.js'), /zoom-offset/)
})
