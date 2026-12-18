// A Living architecture slate's viewer bar, painted by the server and kept by the app (app-drawn LCP, 2026-12-14).
// PROD /canvas/4a3f28d306 read Lighthouse mobile LCP 9.5-11 s: the app's bar ("Architecture of Slatebox/slatebox, kept
// live by Slatebox", 9381 px²) painted after the whole app, larger than the shell's name (8811 px²). The server now
// paints the signed-out bar from the HTML (server/first-load/arch-bar-shell.mjs) and the app keeps it on screen instead
// of drawing its own (imports/api/client/arch-bar-hand-off.mjs), so the words are painted once, in the first frame.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ARCH_BAR_ID, ARCH_BAR_RECIPE, archBarShellHtml } from '../web/app/server/first-load/arch-bar-shell.mjs'
import { ARCH_BAR_ID as CLIENT_BAR_ID, dropServerArchBar, serverBarHolds, takeServerArchBar, wireServerArchBar } from '../web/app/imports/api/client/arch-bar-hand-off.mjs'
import { plainShellTitle, canvasShellTitle, CANVAS_SHELL_WORDS } from '../web/app/server/first-load/canvas-shell.mjs'
import { ARCH_BAR_BOTTOM, ARCH_BAR_BOTTOM_WIDE, ARCH_BAR_LIFT, ARCH_BAR_LIFT_WIDE, ARCH_BAR_PHONE_LEFT, ARCH_BAR_PHONE_RIGHT, ARCH_BAR_TABLET_QUERY, CORNER_ROW_TOP, CORNER_ROW_TOP_WIDE, archBarBottom, viewerBarWords } from '../web/app/imports/api/common/architecture-public.mjs'
import { recipeInstallPath } from '../web/app/imports/api/common/login-return.mjs'
import { CARD } from '../web/app/imports/api/common/card-tokens.mjs'
import { SERVER_PAGES, SERVER_PARTS } from './boot-tbt-budget.mjs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('the server paints the bar a visitor who is not signed in sees: the same words and links as the app', () => {
  const html = archBarShellHtml({ shareId: '4a3f28d306', repo: 'Slatebox/slatebox' })
  const words = viewerBarWords({ repo: 'Slatebox/slatebox', signedOut: true })
  assert.equal(ARCH_BAR_ID, CLIENT_BAR_ID)
  assert.match(html, new RegExp(`<div id="${ARCH_BAR_ID}" role="region" aria-label="About this architecture" data-arch-viewer-bar="" data-sb-card="arch-bar" data-sb-card-variant="bar" data-share="4a3f28d306" hidden>`))
  assert.ok(html.includes(`<p>${words.head}<span data-arch-tail="">${words.tail}</span></p>`), 'the lead')
  assert.ok(html.includes(`<a href="${recipeInstallPath(ARCH_BAR_RECIPE)}" data-arch-make=""><span data-arch-long="">${words.make}</span><span data-arch-short="">${words.makeShort}</span></a>`), 'make one')
  assert.ok(html.includes(`<a href="/signup" data-arch-try="">${words.try}</a>`), 'try')
  assert.match(html, /<button type="button" aria-label="Close" data-arch-close="" data-sb-card-close="">/)
  // never a team's name nor a join offer (the server does not know who is reading)
  assert.doesNotMatch(html, /join/i)
  // the repository is escaped; no slate id, no bar
  assert.ok(archBarShellHtml({ shareId: 'a1', repo: 'x/<b>' }).includes('Architecture of x/&lt;b&gt;<span data-arch-tail="">, kept live by Slatebox'))
  assert.equal(archBarShellHtml({ shareId: 'bad id', repo: 'a/b' }), '')
  assert.equal(archBarShellHtml({}), '')
})

test('the server\'s bar sits where the app draws it, in the app\'s sizes (ArchitectureViewerBar.jsx, muiThemes.js)', () => {
  const html = archBarShellHtml({ shareId: 'a1', repo: 'a/b' })
  const bar = read('web/app/imports/ui/components/ArchitectureViewerBar.jsx')
  const theme = read('web/app/imports/ui/common/muiThemes.js')
  const card = read('web/app/imports/ui/components/cards/BalancedCard.jsx')
  // the app's bar is the BalancedCard bar (card-tokens.mjs): one row, the X inline, never wrapped onto its own line
  assert.match(bar, /<BalancedCard variant="bar" kind="arch-bar"/)
  assert.match(bar, /position: 'fixed', zIndex: 5, width: 'max-content',/)
  assert.match(card, /display: 'flex', alignItems: 'flex-start', gap: `\$\{CARD\.gap\}px`, px: `\$\{CARD\.barPadX\}px`, py: `\$\{CARD\.barPadY\}px`, maxWidth: `min\(\$\{CARD\.barMaxWidth\}px, calc\(100vw - 24px\)\)`/)
  assert.match(card, /flex: '1 1 auto', minWidth: 0, display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: `\$\{CARD\.gap\}px`, rowGap: '6px', minHeight: CARD\.barLine/)
  assert.match(card, /borderRadius: `\$\{CARD\.radius\}px`/)
  assert.match(bar, /<Typography variant="body2" sx=\{\{ fontWeight: 600 \}\} data-arch-lead="">\{words\.head\}<span data-arch-tail="">\{words\.tail\}<\/span><\/Typography>/)
  assert.match(theme, /fontSize: 14,/)
  assert.match(html, new RegExp(`#sb-arch-bar\\{position:fixed;left:50%;transform:translateX\\(-50%\\);bottom:calc\\(${ARCH_BAR_LIFT_WIDE}px \\+ var\\(--sb-cookie-room, 0px\\)\\);z-index:5;width:max-content;max-width:min\\(${CARD.barMaxWidth}px,calc\\(100vw - 24px\\)\\);`))
  assert.match(html, new RegExp(`display:flex;align-items:flex-start;gap:${CARD.gap}px;padding:${CARD.barPadY}px ${CARD.barPadX}px;border-radius:${CARD.radius}px;`))
  assert.match(html, new RegExp(`#sb-arch-bar>div\\{flex:1 1 auto;min-width:0;display:flex;flex-wrap:wrap;align-items:center;column-gap:${CARD.gap}px;row-gap:6px;min-height:${CARD.barLine}px\\}`))
  // the words and links in the row, the close button beside it (never inside the wrapping row)
  assert.match(html, /<div data-sb-card-row=""><p>[^<]*<span data-arch-tail="">[^<]*<\/span><\/p><a [^>]*data-arch-make=""[^>]*><span data-arch-long="">[^<]*<\/span><span data-arch-short="">[^<]*<\/span><\/a><a [^>]*data-arch-try=""[^>]*>[^<]*<\/a><\/div><button type="button" aria-label="Close" data-arch-close="" data-sb-card-close="">/)
  // one place at every width: no wider window's own
  assert.doesNotMatch(html, /@media \(min-width:600px\)\{#sb-arch-bar\{bottom/)
  // body2: 14 px, line-height 1.43, semibold; in Manrope (the shell's own face of it)
  assert.match(html, /font:14px\/1\.43 sb-canvas-title,Manrope,system-ui,sans-serif/)
  assert.match(html, /#sb-arch-bar p\{margin:0;font-weight:600\}/)
  // hidden until its script runs; never hidden by the shell's hand-off (it is outside #sb-canvas)
  assert.match(html, /#sb-arch-bar\[hidden\]\{display:none\}/)
  assert.doesNotMatch(html, /sb-drawn/)
})

function runScript(html, { token = null, dark = false, search = '', framed = false } = {}) {
  const script = /<script>([\s\S]*?)<\/script>/.exec(html)[1]
  const classes = new Set()
  const bar = { hidden: true, classList: { add: (c) => classes.add(c) } }
  const document = { getElementById: (id) => (id === ARCH_BAR_ID ? bar : null) }
  const localStorage = { getItem: (key) => (key === 'Meteor.loginToken' ? token : key === 'mui-mode' && dark ? 'dark' : null) }
  const top = {}
  const window = { top: framed ? top : null, self: null }
  if (!framed) window.top = window
  window.self = window
  // eslint-disable-next-line no-new-func
  new Function('document', 'window', 'location', 'localStorage', script)(document, window, { search }, localStorage)
  return { shown: bar.hidden === false, dark: classes.has('sb-dark') }
}

test('its script shows it before the first paint to a visitor the app shows these words, and to nobody else', () => {
  const html = archBarShellHtml({ shareId: 'a1', repo: 'a/b' })
  assert.deepEqual(runScript(html), { shown: true, dark: false })
  assert.deepEqual(runScript(html, { dark: true }), { shown: true, dark: true })
  // someone signed in (the team's people, or someone who may ask to join): the app draws their bar
  assert.equal(runScript(html, { token: 'tok' }).shown, false)
  // an embed, in a frame or by its flag
  assert.equal(runScript(html, { framed: true }).shown, false)
  assert.equal(runScript(html, { search: '?isEmbedded=true' }).shown, false)
  assert.equal(runScript(html, { search: '?ref=github-arch' }).shown, true)
})

function fakeBar({ share = 'a1', hidden = false } = {}) {
  const attrs = new Map([['data-share', share]])
  const listeners = {}
  const control = (name) => ({
    getAttribute: (key) => (key === 'href' ? ({ make: '/recipes/install/github-architecture', try: '/signup' })[name] : null),
    addEventListener: (type, fn) => { listeners[name] = fn },
    removeEventListener: (type, fn) => { if (listeners[name] === fn) delete listeners[name] },
  })
  const controls = { '[data-arch-make]': control('make'), '[data-arch-try]': control('try'), '[data-arch-close]': control('close') }
  const bar = {
    hidden,
    removed: false,
    getAttribute: (key) => attrs.get(key) ?? null,
    setAttribute: (key, value) => attrs.set(key, value),
    hasAttribute: (key) => attrs.has(key),
    querySelector: (selector) => controls[selector] ?? null,
    remove() { this.removed = true; doc.bar = null },
    listeners,
    controls,
  }
  const doc = { bar, getElementById: (id) => (id === CLIENT_BAR_ID ? doc.bar : null) }
  return { bar, doc }
}

test('the app takes the server\'s bar for its own slate, shown; never a hidden one or another slate\'s', () => {
  const { bar, doc } = fakeBar()
  assert.equal(takeServerArchBar('a1', doc), bar)
  assert.ok(bar.hasAttribute('data-adopted'))
  assert.equal(takeServerArchBar('a2', fakeBar().doc), null, 'another slate')
  assert.equal(takeServerArchBar('a1', fakeBar({ hidden: true }).doc), null, 'hidden (signed in, an embed)')
  assert.equal(takeServerArchBar('a1', { getElementById: () => null }), null)
  assert.equal(takeServerArchBar('', doc), null)
  // leaving the first address drops one the app never took, and leaves the one it did
  assert.equal(dropServerArchBar(doc, { unlessTaken: true }), false)
  assert.equal(bar.removed, false)
  const other = fakeBar()
  assert.equal(dropServerArchBar(other.doc, { unlessTaken: true }), true)
  assert.equal(other.bar.removed, true)
})

test('the server\'s bar holds while the answer says the same words: not answered yet, or a visitor not signed in', () => {
  assert.equal(serverBarHolds(undefined), true, 'not answered yet')
  assert.equal(serverBarHolds({ repo: 'a/b', team: null, join: null, member: false }, { signedOut: true }), true)
  assert.equal(serverBarHolds({ repo: 'a/b', team: { id: 't', name: 'T' }, join: 'open', member: false }, { signedOut: false }), false, 'signed in: the app draws the join offer')
  assert.equal(serverBarHolds({ repo: 'a/b', team: null, join: null, member: true }, { signedOut: false }), false, 'the team\'s own people: no bar')
  assert.equal(serverBarHolds(null, { signedOut: true }), false, 'the slate does not open this way (any more)')
})

test('its controls go through the app: Make and Try by the router (counted), Close takes it away', () => {
  const { bar } = fakeBar()
  const went = []
  const told = []
  let closed = 0
  const unwire = wireServerArchBar(bar, { go: (to) => went.push(to), tell: (step) => told.push(step), close: () => { closed += 1 } })
  const click = (name, extra = {}) => {
    let prevented = false
    bar.listeners[name]({ button: 0, defaultPrevented: false, currentTarget: bar.controls[`[data-arch-${name}]`], preventDefault: () => { prevented = true }, ...extra })
    return prevented
  }
  assert.equal(click('make'), true)
  assert.equal(click('try'), true)
  assert.deepEqual(went, ['/recipes/install/github-architecture', '/signup'])
  assert.deepEqual(told, ['make', 'make'])
  // a new tab is the browser's own
  assert.equal(click('make', { metaKey: true }), false)
  assert.equal(went.length, 2)
  bar.listeners.close({})
  assert.equal(closed, 1)
  unwire()
  assert.deepEqual(Object.keys(bar.listeners), [])
})

test('wiring: the slate\'s page carries the bar; the app keeps it and draws none of its own while it holds', () => {
  const startup = read('web/app/server/startup.js')
  // one read for the robots meta and the bar
  assert.match(startup, /const archView = \(pathType === 'canvas' \|\| \(pathType === 'present' && !presentation\)\) && \/\^\[A-Za-z0-9_-\]\{1,80\}\$\/\.test\(slateId\)\n\s+\? await architectureViewOf\(slateId\)/)
  assert.match(startup, /if \(archView && !archView\.indexable && \(\(pathType === 'canvas' && !shared\) \|\| pathType === 'present'\)\) \{\n\s+sink\.appendToHead\('<meta name="robots" content="noindex">'\)/)
  // every architecture slate gets the shell (its name, the plain one for an unnamed slate) and the bar after it
  assert.match(startup, /\|\| \(archView && plainShellTitle\(archView\.name\)\)\)/)
  assert.match(startup, /sink\.appendToBody\(canvasShellHtml\(shellTitle, \{ board, settings: Meteor\.settings, header \}\) \+ \(archView \? archBarShellHtml\(\{ shareId: slateId, repo: archView\.repo \}\) : ''\)\)/)
  assert.match(startup, /async function architectureViewOf\(shareId\) \{[\s\S]*?projectAccess\.slatePublicView\(slate\)[\s\S]*?return found \? \{ repo: found\.repo, indexable: Boolean\(found\.indexable\), name: slate\.options\?\.name \?\? '' \} : null/)
  const bar = read('web/app/imports/ui/components/ArchitectureViewerBar.jsx')
  assert.match(bar, /const \[server, setServer\] = useState\(\(\) => takeServerArchBar\(shareId\)\)/)
  assert.match(bar, /if \(serverHolds \|\| !view \|\| closed \|\| view\.member \|\| !turn\) return null/)
  assert.match(bar, /const serverHolds = Boolean\(server\) && serverBarHolds\(accountKnown \? view : undefined, \{ signedOut \}\)/)
  assert.match(bar, /const \[view, setView\] = useState\(undefined\)/)
  const main = read('web/app/client/main.jsx')
  assert.match(main, /function ServerPageHandOff\(\) \{[\s\S]*?useEffect\(\(\) => \{ if \(pathname !== first\.current\) dropServerArchBar\(document, \{ unlessTaken: true \}\) \}, \[pathname\]\)/)
  // the runtime budget counts the bar as the server's paint (boot-tbt-budget.mjs)
  assert.deepEqual([...SERVER_PARTS], ['sb-arch-bar'])
  assert.ok(!SERVER_PAGES.includes('sb-arch-bar'))
})

test('an architecture slate\'s shell title: its own name, or the plain one', () => {
  assert.equal(plainShellTitle('  How it  ships — slatebox '), 'How it ships — slatebox')
  assert.equal(plainShellTitle('Untitled slate'), CANVAS_SHELL_WORDS.kind)
  assert.equal(plainShellTitle(''), CANVAS_SHELL_WORDS.kind)
  assert.equal(plainShellTitle(null), CANVAS_SHELL_WORDS.kind)
  // the unlisted slate's rule is unchanged
  assert.equal(canvasShellTitle({ options: { isUnlisted: true, name: 'Plan' } }, { openLink: true }), 'Plan')
  assert.equal(canvasShellTitle({ options: { isUnlisted: true, name: 'Plan' } }, { openLink: false }), null)
})

// r20 walk (2026-12-15): on a 412 px phone the bar (72 px up) covered "Made with Slatebox" and the presence pill, the
// canvas's corner row, which a first visit's cookie notice raises to 106 px over the foot. The bar sits above that row at
// every width, from the first paint (the app's bar in the same place), so nothing moves.
// Review 2026-12-17: from 600 px up the row stands at 138 px (the cookie notice's room is 80 px there), and the one-row
// bar at 1280 lay over the zoom pill's Fit and zoom-out buttons; on a 390 px phone the 366 px bar covered the zoom
// column's zoom in and zoom out. The bar sits above the wide row, and on a phone stops short of the zoom column.
test('the bar sits above the canvas\'s corner row at every width, the server\'s and the app\'s alike', () => {
  assert.ok(ARCH_BAR_BOTTOM >= CORNER_ROW_TOP + 8, `${ARCH_BAR_BOTTOM} px clears the corner row (${CORNER_ROW_TOP} px) by 8 px or more`)
  assert.ok(ARCH_BAR_BOTTOM_WIDE >= CORNER_ROW_TOP_WIDE + 8, `${ARCH_BAR_BOTTOM_WIDE} px clears the wide corner row (${CORNER_ROW_TOP_WIDE} px)`)
  // the bar waits for the cookie notice (owner 2026-12-17), whose room (56 px on a phone, 80 px wider: main.css) the
  // corner row drops by once it is answered: the bar keeps the same gap over the row with the notice and without
  assert.equal(ARCH_BAR_LIFT + 56, ARCH_BAR_BOTTOM)
  assert.equal(ARCH_BAR_LIFT_WIDE + 80, ARCH_BAR_BOTTOM_WIDE)
  assert.equal(archBarBottom(64), 'calc(64px + var(--sb-cookie-room, 0px))')
  assert.match(read('web/app/imports/ui/common/main.css'), /body:has\(\.sb-cookie\)\{--sb-cookie-strip:68px;--sb-cookie-room:80px\}/)
  assert.match(read('web/app/imports/ui/common/main.css'), /@media\(max-width:599\.95px\)\{body:has\(\.sb-cookie\)\{--sb-cookie-strip:48px;--sb-cookie-room:56px\}\}/)
  assert.ok(ARCH_BAR_PHONE_RIGHT >= 12 + 40 + 8, 'a phone\'s bar stops short of the zoom column (12 px in, 40 px wide) by 8 px or more')
  const html = archBarShellHtml({ shareId: 'a1', repo: 'a/b' })
  const bottoms = [...html.matchAll(/#sb-arch-bar\{[^}]*?bottom:calc\((\d+)px \+ var\(--sb-cookie-room, 0px\)\)/g)].map((m) => Number(m[1]))
  assert.deepEqual(bottoms, [ARCH_BAR_LIFT_WIDE, ARCH_BAR_LIFT])
  assert.ok(html.includes(`@media (max-width:599.95px){#sb-arch-bar{bottom:${archBarBottom(ARCH_BAR_LIFT)};left:${ARCH_BAR_PHONE_LEFT}px;transform:none;max-width:calc(100vw - ${ARCH_BAR_PHONE_LEFT + ARCH_BAR_PHONE_RIGHT}px)}`))
  const bar = read('web/app/imports/ui/components/ArchitectureViewerBar.jsx')
  // signed out (the server's bar's people): the server's places; signed in (the app's bar alone): above the dock too
  assert.match(bar, /\? \{ xs: archBarBottom\(ARCH_BAR_LIFT\), sm: archBarBottom\(ARCH_BAR_LIFT_WIDE\) \}\n\s+: \{ xs: archBarEditorBottom\(archBarBottom\(ARCH_BAR_LIFT\)\), sm: archBarEditorBottom\(archBarBottom\(ARCH_BAR_LIFT_WIDE\)\) \}/)
  assert.match(bar, /left: \{ xs: ARCH_BAR_PHONE_LEFT, sm: '50%' \}, transform: \{ xs: 'none', sm: 'translateX\(-50%\)' \}/)
  assert.match(bar, /maxWidth: \{ xs: `calc\(100vw - \$\{ARCH_BAR_PHONE_LEFT \+ ARCH_BAR_PHONE_RIGHT\}px\)`, sm: `min\(\$\{CARD\.barMaxWidth\}px, calc\(100vw - 24px\)\)` \}/)
})

// Owner 2026-12-17: at 390 px the wrapped bar (132 px tall) covered the zoom column. On a phone it is one compact row:
// the repository's name (two short lines at most), Make yours free and the X; "kept live by Slatebox" and "Try Slatebox
// free" are for wider windows. The server's and the app's alike.
test('on a phone the bar is one compact row: the name, one action, the X', () => {
  const html = archBarShellHtml({ shareId: 'a1', repo: 'a/b' })
  const phone = html.slice(html.indexOf('@media (max-width:599.95px){#sb-arch-bar{'), html.indexOf('@media (pointer: coarse)'))
  assert.match(phone, /#sb-arch-bar>div\{flex-wrap:nowrap\}/)
  assert.match(phone, /#sb-arch-bar p\{[^}]*-webkit-line-clamp:2;overflow:hidden/)
  assert.match(phone, /#sb-arch-bar \[data-arch-tail\],#sb-arch-bar \[data-arch-long\],#sb-arch-bar a\[data-arch-try\]\{display:none\}#sb-arch-bar \[data-arch-short\]\{display:inline\}/)
  assert.match(html, /#sb-arch-bar \[data-arch-short\]\{display:none\}/)
  const words = viewerBarWords({ repo: 'a/b', signedOut: true })
  assert.equal(words.head + words.tail, words.lead)
  assert.equal(words.makeShort, 'Make yours free')
  const bar = read('web/app/imports/ui/components/ArchitectureViewerBar.jsx')
  assert.match(bar, /'& \[data-sb-card-row\]': \{ flexWrap: 'nowrap' \}/)
  assert.match(bar, /'& \[data-arch-tail\], & \[data-arch-long\], & \[data-arch-try\], & \[data-arch-join\]': \{ display: 'none' \}/)
  assert.match(bar, /<span data-arch-long="">\{words\.make\}<\/span><span data-arch-short="">\{words\.makeShort\}<\/span>/)
})

// 2026-12-18: at 768 px (a tablet) the bar wrapped onto two lines (86 px tall: the name, Make one and Try Slatebox free
// did not fit 744 px). From 600 px to where it all fits it is one row too: the name on one line without "kept live by
// Slatebox" (a long name ends in an ellipsis), the buttons whole. The server's and the app's alike; the browser check
// (card-balance.spec.mjs, 600 and 768 px) measures it, with Request to join a team with a long name too.
test('on a tablet the bar is one row: the name on one line, the buttons whole', () => {
  assert.equal(ARCH_BAR_TABLET_QUERY, '(min-width:600px) and (max-width:959.95px)')
  const html = archBarShellHtml({ shareId: 'a1', repo: 'a/b' })
  const start = html.indexOf(`@media ${ARCH_BAR_TABLET_QUERY}{`)
  assert.ok(start > 0, 'the server\'s bar has a tablet rule')
  const tablet = html.slice(start, html.indexOf('@media', start + 1))
  assert.match(tablet, /#sb-arch-bar>div\{flex-wrap:nowrap\}/)
  assert.match(tablet, /#sb-arch-bar p\{flex:0 1 auto;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis\}/)
  assert.match(tablet, /#sb-arch-bar a\{flex-shrink:0;white-space:nowrap\}#sb-arch-bar \[data-arch-tail\]\{display:none\}\}$/)
  const bar = read('web/app/imports/ui/components/ArchitectureViewerBar.jsx')
  // the app's: one row (the same rules) plus Request to join, whose team name may be long, ending in an ellipsis (the
  // whole of it in its title) rather than running past the bar's edge; with Request to join, one row wider up too
  const oneRow = bar.slice(bar.indexOf('const oneRow = {'), bar.indexOf('\n  }', bar.indexOf('const oneRow = {')))
  assert.match(oneRow, /'& \[data-sb-card-row\]': \{ flexWrap: 'nowrap' \},\s*'& \[data-arch-lead\]': \{ flex: '0 1 auto', minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' \},\s*'& \[data-sb-card-row\] > a, & \[data-sb-card-row\] > button': \{ flexShrink: 0, whiteSpace: 'nowrap' \},\s*'& \[data-sb-card-row\] > \[data-arch-join\]': \{ flexShrink: 1, minWidth: 0 \},\s*'& \[data-arch-join-words\]': \{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' \},/)
  assert.match(bar, /\[`@media \$\{ARCH_BAR_TABLET_QUERY\}`\]: \{ \.\.\.oneRow, '& \[data-arch-tail\]': \{ display: 'none' \} \},/, 'the app\'s bar has the same tablet rule')
  assert.match(bar, /\.\.\.\(offerJoin && \{ '@media \(min-width:960px\)': oneRow \}\),/)
  assert.match(bar, /data-arch-join=""\s*title=\{words\.join\}><span data-arch-join-words="">\{words\.join\}<\/span><\/Button>/)
})

// Owner 2026-12-17: the cookie notice shows first for a first-time visitor and the bar waits until it is answered. The
// server's bar is painted unseen (in its place) while the notice is unanswered, so not even the first paint shows both.
test('a first visit: the server\'s bar waits, unseen, for the cookie notice', () => {
  const html = archBarShellHtml({ shareId: 'a1', repo: 'a/b' })
  assert.match(html, /#sb-arch-bar\.sb-wait-turn\{visibility:hidden\}/)
  const script = html.slice(html.indexOf('<script>'))
  assert.ok(script.includes('try{if(!/(?:^|;\\s*)CookieConsent=true(?:;|$)/.test(document.cookie)&&localStorage.getItem("sb-cookie-notice")!=="answered")b.classList.add("sb-wait-turn")}catch(e){}'))
  // before it is shown, so it never paints in between
  assert.ok(script.indexOf('sb-wait-turn') < script.indexOf('b.hidden=false'))
  const bar = read('web/app/imports/ui/components/ArchitectureViewerBar.jsx')
  assert.match(bar, /server\.classList\.toggle\('sb-wait-turn', !turn\)/)
})
