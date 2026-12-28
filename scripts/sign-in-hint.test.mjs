// /login is drawn in its place once (2026-12-19: CLS 0.057 on a phone). Two things moved it: the heading's font came after
// the heading and took it from two lines to one, and the buttons for this server's ways to sign in came one by one.
// Run: node --import ./scripts/one-engine.mjs --test scripts/sign-in-hint.test.mjs
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { SIGN_IN_HINT_ID, readSignInHint, signInHintHtml } from '../web/app/imports/api/common/sign-in-hint.mjs'
import { HEADING_FONT, WAYS_WAIT_MS, signInHead, signInWays } from '../web/app/server/first-load/sign-in-head.mjs'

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
  const html = signInHead(await signInWays({ passkeys: () => true, social: async () => { throw new Error('database down') }, school: async () => ['classlink'] }))
  assert.deepEqual(readSignInHint(page(html)), { passkeys: true, social: [], school: ['classlink'] })
  assert.match(html, /^<link rel="preload" href="\/brand\/ArchivoNarrow-Bold\.ttf" as="font" type="font\/ttf" crossorigin>/)
})

test('a slow database does not hold the sign-in page: what has answered by then is told, the page asks for the rest', async () => {
  const started = Date.now()
  let late
  const html = signInHead(await signInWays({ passkeys: () => true, social: () => new Promise((resolve) => { late = resolve }), school: async () => ['clever'] }, { waitMs: 40 }))
  assert.ok(Date.now() - started < 1000)
  assert.deepEqual(readSignInHint(page(html)), { passkeys: true, social: [], school: ['clever'] })
  late(['google'])
  assert.ok(WAYS_WAIT_MS > 0 && WAYS_WAIT_MS <= 500)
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
  assert.match(startup, /pathname === '\/login' \|\| pathname === '\/signup'[\s\S]{0,300}const ways = await signInWays\(waysToSignIn\)\n\s*sink\.appendToHead\(signInHead\(ways\)\)/)
  assert.match(startup, /fields: \{ service: 1, clientId: 1 \}/, 'never a secret')
  // under "SSO only" the page shows none of them (Login.jsx), so it names none (passkeys.available says no by itself)
  assert.match(startup, /const ssoOnly = \(\) => Boolean\(ssoSettings\(Meteor\.settings\)\?\.only\)/)
  for (const way of ['social', 'school']) assert.match(startup, new RegExp(`${way}: async \\(\\) => \\(ssoOnly\\(\\) \\? \\[\\] : `))
  const social = read('imports/ui/social/SocialSignIn.jsx')
  assert.match(social, /const buttons = useTracker\(\(\) => signInButtons\(\), \[\]\)\n\s*const providers = sso\.only \? \[\] : buttons/)
  assert.match(social, /disabled=\{Boolean\(provider\.waiting\)\}/, 'a button whose provider has not arrived cannot start a sign-in')
  assert.match(read('imports/ui/classes/SchoolSignInButtons.jsx'), /useState\(\(\) => readSignInHint\(globalThis\.document\)\.school\)/)
  const passkey = read('imports/ui/passkeys/PasskeySignIn.jsx')
  assert.match(passkey, /readSignInHint\(globalThis\.document\)\.passkeys && browserHasPasskeys\(\)/)
  assert.match(passkey, /setAvailable\(offered\)/)
})

test("the zoom control's room above a cookie notice is in the page's own stylesheet, not in one that comes later", () => {
  assert.match(read('imports/ui/common/main.css'), /\n\.slatebox-zoom-slider\{--slatebox-zoom-offset:var\(--sb-cookie-room,0px\)\}/)
  assert.doesNotMatch(read('imports/ui/components/workshop/boardChromeStyles.js'), /zoom-offset/)
})

test('the side menu of /signup has its room from the first drawing, on a wide screen and until the account is there', () => {
  const main = read('imports/ui/Main.jsx')
  assert.match(main, /const menuComing = mdmq && !loadedUser && \/\^\\\/signup\\\/\?\$\/\.test\(location\.pathname\)/)
  assert.match(main, /\{menuComing && <Box aria-hidden="true" data-side-menu-room=""/)
  assert.match(main, /const menuWidth = menuComing \? SIDE_MENU_WIDTH : drawerWidth\.current/)
  assert.match(main, /marginLeft: `\$\{menuWidth\}px`,\s*width: `calc\(100% - \$\{menuWidth\}px\)`/, 'the header keeps the same room')
})

test("the controls over the canvas's foot are seen once the slate is drawn, never moved up after", () => {
  assert.match(read('imports/ui/common/main.css'), /\nhtml:not\(\.sb-drawn\):has\(\.sb-canvas-page\) :is\(\.slatebox-zoom-slider,\[data-corner-presence\]\)\{visibility:hidden\}/)
  // the zoom control's own wait ends by itself: no fill, so it is never left hidden
  assert.match(read('imports/ui/common/main.css'), /\n@keyframes sb-zoom-wait\{from,to\{visibility:hidden\}\}\nhtml\.sb-drawn \.sb-canvas-page \.slatebox-zoom-slider\{animation:sb-zoom-wait \.4s\}/)
  // the + dock waits the same way from when it comes: Ask Slatebox opening beside a board moved it
  assert.match(read('imports/ui/common/main.css'), /\n\.sb-canvas-page \.sb-add-dock\{animation:sb-zoom-wait \.4s\}/)
  assert.match(read('imports/ui/components/node/QuickNodeActions.jsx'), /className="sb-add-dock"/)
  // whatever happens the page is marked drawn: its own limit (page-drawn.mjs handOffAfter), or leaving the address
  assert.match(read('client/main.jsx'), /useEffect\(\(\) => handOffAfter\(window\), \[\]\)/)
})

test("a board's message box does not move when the check of editing access answers: its line waits for words to send", () => {
  const talk = read('imports/ui/components/workshop/WorkshopConversation.jsx')
  // Restated (chat that flows, 2026-12-26): the line stands under the box; what is sent before the answer waits as the person's next words.
  assert.match(talk, /notice=\{access === null && request\.trim\(\) \? 'Checking editing access\. You can type while you wait\.'/)
  assert.match(talk, /const blocked = Boolean\(doing\) \|\| busy \|\| locked \|\| access === null/)
  assert.match(talk, /if \(blocked \|\| running\.current\) nextWords\.hold\(request, batch\)/)
})
