// The hand-off from the server's picture of a slate to the live canvas moves nothing (canvas hand-off CLS, 2026-12-16).
// PROD v2.51.0 read Lighthouse mobile CLS 0.029 on /canvas/4a3f28d306 in one run of 13 (Lighthouse named <body>). A
// layout-shift probe with sources on a slow phone read it in every run, from two things:
//   1. the server's architecture viewer bar (arch-bar-shell.mjs) was shown before its face had come: laid out in a
//      stand-in face it was 264 px tall, 212 px once Manrope came, and it sits on the window's foot, so it moved 52 px
//      (0.029). It is now unseen until its face has come, or in the system face for good if the face fails or is late;
//   2. at the swap itself the app's header said 'Untitled slate' (the slate not loaded yet) and then the slate's name
//      with its 'Public' line: the name's box and Sign in moved (0.002). The shell now carries the header's words
//      (canvas-shell.mjs shellHeaderOf) and the header shows them until the slate has loaded (shell-header.mjs);
//   3. (found by the browser check's box test) the live canvas is 56 px shorter on a phone while the cookie notice is
//      unanswered (main.css keeps its room at the canvas page's foot), and the shell framed its picture in the whole
//      height, so the notes moved at the swap. The shell's picture keeps the same room now (COOKIE_ROOM).
// The browser check is scripts/canvas-handoff-cls.spec.mjs (the boxes at the swap, and the layout shift, in repeated
// slow runs).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ARCH_BAR_FONT, ARCH_BAR_FONT_WAIT_MS, ARCH_BAR_ID, archBarShellHtml } from '../web/app/server/first-load/arch-bar-shell.mjs'
import { CANVAS_SHELL_ID, COOKIE_ROOM, canvasShellHead, canvasShellHtml, shellHeaderOf } from '../web/app/server/first-load/canvas-shell.mjs'
import { canvasShellBoard } from '../web/app/server/first-load/canvas-shell-board.mjs'
import { READER_ROOM_CSS } from '../web/app/imports/ui/common/readerRoom.mjs'
import { answerCookieNotice } from '../web/app/imports/api/common/cookie-notice.mjs'
import { CANVAS_SHELL_ID as CLIENT_SHELL_ID, canvasShareId, hasPrivacy, serverShellHeader } from '../web/app/imports/api/client/shell-header.mjs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

// Runs the bar's script with a page whose face is `face`: 'loaded' (already there), or a load that resolves with the
// face, with nothing (no such face), or fails; timers run by hand. A return visit by default (the cookie notice answered
// by `cookie` or `stored`): on a first visit the bar waits for the notice (owner 2026-12-17).
function runBar({ face = 'pending', fonts = true, cookie = 'CookieConsent=true', stored = null } = {}) {
  const script = /<script>([\s\S]*?)<\/script>/.exec(archBarShellHtml({ shareId: 'a1', repo: 'a/b' }))[1]
  const classes = new Set()
  const bar = { hidden: true, classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c) } }
  const document = { cookie, getElementById: (id) => (id === ARCH_BAR_ID ? bar : null) }
  let settle = null
  const asked = []
  if (fonts) {
    document.fonts = {
      check: (f) => { asked.push(['check', f]); return face === 'loaded' },
      load: (f) => { asked.push(['load', f]); return new Promise((resolve, reject) => { settle = { resolve, reject } }) },
    }
  }
  const timers = []
  const window = {}
  window.top = window
  window.self = window
  const localStorage = { getItem: (key) => (key === 'sb-cookie-notice' ? stored : null) }
  // eslint-disable-next-line no-new-func
  new Function('document', 'window', 'location', 'localStorage', 'setTimeout', script)(document, window, { search: '' }, localStorage, (fn, ms) => timers.push({ fn, ms }))
  return { bar, classes, asked, timers, settle: () => settle }
}

// Owner 2026-12-17: the cookie notice first; the bar is shown in its place but unseen (sb-wait-turn, visibility) until
// the app gives it the foot, so a first visit never sees both and nothing moves when it comes.
test('a first visit: the bar waits unseen for the cookie notice; a return visit shows it at once', () => {
  assert.deepEqual([...runBar({ face: 'loaded', cookie: '' }).classes], ['sb-wait-turn'])
  assert.deepEqual([...runBar({ face: 'loaded', cookie: 'a=1; other=2' }).classes], ['sb-wait-turn'])
  assert.deepEqual([...runBar({ face: 'loaded', cookie: 'a=1; CookieConsent=true' }).classes], [])
  assert.deepEqual([...runBar({ face: 'loaded', cookie: '', stored: 'answered' }).classes], [])
  assert.equal(runBar({ face: 'loaded', cookie: '' }).bar.hidden, false, 'shown, keeping its place')
  assert.ok(archBarShellHtml({ shareId: 'a1', repo: 'a/b' }).includes(`#${ARCH_BAR_ID}.sb-wait-turn{visibility:hidden}`))
})
const tick = () => new Promise((resolve) => setImmediate(resolve))

test('the viewer bar is never seen in a stand-in face: unseen (not moved) until its face has come', async () => {
  const html = archBarShellHtml({ shareId: 'a1', repo: 'a/b' })
  // unseen keeps its place (visibility, never display), so showing it is not a layout shift
  assert.ok(html.includes(`#${ARCH_BAR_ID}.sb-font-wait{visibility:hidden}`))
  // the system face, without the late face's names, so a face that comes later never moves it
  assert.ok(html.includes(`#${ARCH_BAR_ID}.sb-font-plain{font-family:system-ui,sans-serif}`))
  // the bar's face is the shell's (asked for from the <head>), in the weight its words use
  assert.equal(ARCH_BAR_FONT, '600 14px sb-canvas-title')
  assert.match(html, /font:14px\/1\.43 sb-canvas-title,Manrope,system-ui,sans-serif/)
  assert.ok(canvasShellHead().includes('rel="preload"'))
  assert.equal(ARCH_BAR_FONT_WAIT_MS, 3000, 'a font-display:block face keeps words unseen 3 s')

  // the face still coming: shown (not hidden) but unseen, then seen once it has come, in that face
  const pending = runBar()
  assert.equal(pending.bar.hidden, false)
  assert.deepEqual([...pending.classes], ['sb-font-wait'])
  assert.deepEqual(pending.asked.map(([what]) => what), ['check', 'load'])
  assert.ok(pending.asked.every(([, f]) => f === ARCH_BAR_FONT))
  pending.settle().resolve([{ family: 'sb-canvas-title' }])
  await tick()
  assert.deepEqual([...pending.classes], [], 'seen, in its face')
  // the timer after that changes nothing
  pending.timers[0].fn()
  assert.deepEqual([...pending.classes], [])
})

test('a face already there shows the bar at once; one that fails, matches nothing or is late shows it in the system face for good', async () => {
  const loaded = runBar({ face: 'loaded' })
  assert.equal(loaded.bar.hidden, false)
  assert.deepEqual([...loaded.classes], [])
  assert.deepEqual(loaded.asked.map(([what]) => what), ['check'])
  assert.equal(loaded.timers.length, 0)

  const failed = runBar()
  failed.settle().reject(new Error('NetworkError'))
  await tick()
  assert.deepEqual([...failed.classes], ['sb-font-plain'])

  const none = runBar()
  none.settle().resolve([])
  await tick()
  assert.deepEqual([...none.classes], ['sb-font-plain'])

  const late = runBar()
  assert.equal(late.timers.length, 1)
  assert.equal(late.timers[0].ms, ARCH_BAR_FONT_WAIT_MS)
  late.timers[0].fn()
  assert.deepEqual([...late.classes], ['sb-font-plain'])
  // the face coming after that does not put it back in that face
  late.settle().resolve([{ family: 'sb-canvas-title' }])
  await tick()
  assert.deepEqual([...late.classes], ['sb-font-plain'])

  // a browser with no font loading API: shown as before
  const old = runBar({ fonts: false })
  assert.equal(old.bar.hidden, false)
  assert.deepEqual([...old.classes], [])
})

test('the shell carries the header\'s words for its slate: the stored name and who may see it', () => {
  assert.deepEqual(shellHeaderOf({ options: { name: 'How it ships — slatebox', isPublic: true } }), { name: 'How it ships — slatebox', visibility: 'public' })
  // the header's order: private, then unlisted, then public
  assert.equal(shellHeaderOf({ options: { name: 'a', isPrivate: true, isPublic: true } }).visibility, 'private')
  assert.equal(shellHeaderOf({ options: { name: 'a', isUnlisted: true, isPublic: true } }).visibility, 'unlisted')
  assert.equal(shellHeaderOf({ options: { name: 'a' } }).visibility, '')
  // no name: the header says 'Untitled slate' itself
  assert.equal(shellHeaderOf({ options: { isPublic: true } }).name, '')
  assert.equal(shellHeaderOf(null), null)

  const header = { share: '4a3f28d306', ...shellHeaderOf({ options: { name: 'Q3 <plan> & "bets"', isPublic: true } }) }
  for (const board of [null, undefined]) {
    const html = canvasShellHtml('Q3 plan', { board, header })
    assert.ok(html.includes(`<main id="${CANVAS_SHELL_ID}" aria-labelledby="sb-canvas-title" data-share="4a3f28d306" data-name="Q3 &lt;plan&gt; &amp; &quot;bets&quot;" data-visibility="public">`), html.slice(0, 2000))
  }
  // without one (or with a bad id) the shell is as it was
  assert.ok(canvasShellHtml('Q3 plan').includes(`<main id="${CANVAS_SHELL_ID}" aria-labelledby="sb-canvas-title"><div`))
  assert.ok(canvasShellHtml('Q3 plan', { header: { share: 'bad id', name: 'x', visibility: 'public' } }).includes(`<main id="${CANVAS_SHELL_ID}" aria-labelledby="sb-canvas-title"><div`))
  assert.ok(canvasShellHtml('Q3 plan', { header: { share: 'ab', name: 'x', visibility: 'secret' } }).includes('data-visibility=""'))
  // the server gives it the slate the app will load, for every shell it serves
  const startup = read('web/app/server/startup.js')
  assert.match(startup, /const header = headerSlate \? \{ share: slateId, \.\.\.shellHeaderOf\(headerSlate\) \} : null/)
  assert.match(startup, /canvasShellHtml\(shellTitle, \{ board, settings: Meteor\.settings, header \}\)/)
})

// A page with the shell's <main> (or none), and <html> drawn or not.
function page({ share = '4a3f28d306', name = 'How it ships — slatebox', visibility = 'public', drawn = false, shell = true } = {}) {
  const attrs = { 'data-share': share, 'data-name': name, 'data-visibility': visibility }
  const main = { getAttribute: (key) => (key in attrs ? attrs[key] : null) }
  return {
    documentElement: { classList: { contains: (c) => drawn && c === 'sb-drawn' } },
    getElementById: (id) => (shell && id === CLIENT_SHELL_ID ? main : null),
  }
}

test('the header shows the shell\'s words for that slate until the slate has loaded and the page is drawn', () => {
  assert.equal(CLIENT_SHELL_ID, CANVAS_SHELL_ID)
  assert.equal(canvasShareId('/canvas/4a3f28d306'), '4a3f28d306')
  assert.equal(canvasShareId('/canvas/4a3f28d306/note1'), '4a3f28d306')
  assert.equal(canvasShareId('/canvas/new'), null)
  assert.equal(canvasShareId('/canvas/a/b/c'), null)
  assert.equal(canvasShareId('/library/x'), null)

  const doc = page()
  assert.deepEqual(serverShellHeader('/canvas/4a3f28d306', { doc }), { name: 'How it ships — slatebox', privacy: { isPrivate: false, isUnlisted: false, isPublic: true } })
  assert.deepEqual(serverShellHeader('/canvas/4a3f28d306', { doc: page({ visibility: 'unlisted' }) }).privacy, { isPrivate: false, isUnlisted: true, isPublic: false })
  assert.deepEqual(serverShellHeader('/canvas/4a3f28d306', { doc: page({ visibility: '' }) }).privacy, {})
  // the slate loaded but not drawn yet (the swap has not happened): still the shell's, so nothing changes before it
  assert.ok(serverShellHeader('/canvas/4a3f28d306', { loaded: true, doc }))
  // drawn but its slate not in the page yet: still the shell's
  assert.ok(serverShellHeader('/canvas/4a3f28d306', { doc: page({ drawn: true }) }))
  // loaded and drawn: the app's own from then on (a rename is the app's)
  assert.equal(serverShellHeader('/canvas/4a3f28d306', { loaded: true, doc: page({ drawn: true }) }), null)
  // another slate (the app went elsewhere), no shell, or no slate address: nothing
  assert.equal(serverShellHeader('/canvas/otherslate', { doc }), null)
  assert.equal(serverShellHeader('/canvas/4a3f28d306', { doc: page({ shell: false }) }), null)
  assert.equal(serverShellHeader('/', { doc }), null)
  assert.equal(serverShellHeader('/canvas/4a3f28d306', { doc: undefined }), null)

  assert.equal(hasPrivacy({}), false)
  assert.equal(hasPrivacy(null), false)
  assert.equal(hasPrivacy({ isPublic: undefined, isPrivate: undefined }), false)
  assert.equal(hasPrivacy({ isPublic: true }), true)
  assert.equal(hasPrivacy({ isPrivate: false }), true)
})

test('the canvas page\'s header takes the shell\'s words until the slate is the app\'s (CanvasToolbar.jsx)', () => {
  // read in the toolbar's own lazy chunk, so the shell's header words cost nothing in every page's first download
  const main = read('web/app/imports/ui/Main.jsx')
  assert.doesNotMatch(main, /shell-header\.mjs/)
  assert.match(main, /<CanvasToolbar slate=\{slate\} user=\{loadedUser\} title=\{slateName\} privacy=\{getSlatePrivacy\}/)
  assert.match(main, /const CanvasToolbarChunk = lazy\(\(\) => import\('\.\/components\/CanvasToolbar'\)\)/)
  const bar = read('web/app/imports/ui/components/CanvasToolbar.jsx')
  assert.match(bar, /import \{ hasPrivacy, serverShellHeader \} from '\.\.\/\.\.\/api\/client\/shell-header\.mjs'/)
  assert.match(bar, /export default function CanvasToolbar\(\{ slate, title: appTitle, privacy: appPrivacy,/)
  assert.match(bar, /const shellHeader = serverShellHeader\(pathname, \{ loaded: Boolean\(slate\) \}\)/)
  assert.match(bar, /const title = appTitle \|\| shellHeader\?\.name \|\| ''/)
  assert.match(bar, /const privacy = shellHeader && !hasPrivacy\(appPrivacy\) \? shellHeader\.privacy : appPrivacy/)
  // the header words the shell's name and line stand for: the name (or 'Untitled slate') and, on a phone, who may see it
  const toolbar = read('web/app/imports/ui/components/CanvasToolbar.jsx')
  // Restated (everyday walk, 2026-12-24): the word comes from slateVisibility.mjs (who-opens.test.mjs), '' until it is known
  assert.match(toolbar, /const seen = hasPrivacy\(privacy\) \? headerVisibility\(privacy, theirs \? 'shared' : openTo\) : null/)
  assert.match(toolbar, /const openTo = headerWord\.route === route \? headerWord\.openTo : undefined/, 'the word of the slate before is never said of this one')
  assert.match(toolbar, /\{narrow && \(presence \|\| hasPrivacy\(privacy\)\) && <small className="sb-board-presence">\{presence \|\| '\\u00a0'\}<\/small>\}/, 'the line keeps its place until the word comes')
  assert.match(toolbar, /const visibility = seen \? SLATE_VISIBILITY_WORDS\[seen\] : ''/)
  assert.match(toolbar, /const name = title \|\| 'Untitled slate'/)
  // Canvas.jsx keeps the same three flags from the slate it loads
  const canvas = read('web/app/imports/ui/pages/Canvas.jsx')
  assert.match(canvas, /isPrivate: sBase\.options\.isPrivate,\s+isPublic: sBase\.options\.isPublic,\s+isUnlisted: sBase\.options\.isUnlisted,/)
  assert.match(canvas, /setSlateName\(slate\.current\?\.options\?\.name\)/)
})

// Runs the shell's script on a page whose cookie notice is answered by `cookie`, by `stored`, or not at all.
function runShell({ cookie = '', stored = null } = {}) {
  const html = canvasShellHtml('Q3 plan', { header: { share: 'ab', name: 'Q3 plan', visibility: 'public' } })
  const script = /<script>([\s\S]*?)<\/script>/.exec(html)[1]
  const classes = new Set()
  const el = { classList: { add: (c) => classes.add(c) }, querySelector: () => null }
  const document = { cookie, getElementById: (id) => (id === CANVAS_SHELL_ID ? el : null) }
  const localStorage = { getItem: (key) => (key === 'sb-cookie-notice' ? stored : null) }
  // eslint-disable-next-line no-new-func
  new Function('document', 'window', 'location', 'localStorage', 'sessionStorage', script)(document, {}, { search: '', pathname: '/canvas/ab' }, localStorage, { getItem: () => null })
  return classes
}

test('the server\'s picture is framed in the live canvas\'s box: the room an unanswered cookie notice takes is kept at its foot', () => {
  // the app keeps the room while the notice is unanswered, by the same two records (cookie-notice.mjs)
  assert.ok(runShell().has('sb-cookie-room'))
  assert.ok(runShell({ cookie: 'a=1; other=2' }).has('sb-cookie-room'))
  assert.ok(!runShell({ cookie: 'a=1; CookieConsent=true' }).has('sb-cookie-room'))
  assert.ok(!runShell({ cookie: 'CookieConsent=true; a=1' }).has('sb-cookie-room'))
  assert.ok(!runShell({ stored: 'answered' }).has('sb-cookie-room'))
  // what answerCookieNotice writes is what the shell reads
  const doc = { cookie: '' }
  const kept = new Map()
  answerCookieNotice(doc, { setItem: (k, v) => kept.set(k, v) }, false)
  assert.ok(!runShell({ cookie: doc.cookie.split(';')[0] }).has('sb-cookie-room'))
  assert.ok(!runShell({ stored: kept.get('sb-cookie-notice') }).has('sb-cookie-room'))
  // the room is the canvas page's padding (main.css), wide and on a phone, in the picture's box under the header
  const css = read('web/app/imports/ui/common/main.css')
  assert.ok(css.includes('body:has(.sb-cookie){--sb-cookie-strip:68px;'))
  assert.ok(css.includes('@media(max-width:599.95px){body:has(.sb-cookie){--sb-cookie-strip:48px;'))
  assert.ok(css.includes('body:has(.sb-cookie) .sb-canvas-page{box-sizing:border-box;padding-bottom:calc(max(12px,env(safe-area-inset-bottom)) + var(--sb-cookie-strip))}'))
  assert.ok(css.includes('@media(max-width:599.95px){body:has(.sb-cookie) .sb-canvas-page{padding-bottom:calc(max(8px,env(safe-area-inset-bottom)) + var(--sb-cookie-strip))}}'))
  // someone who only reads: once the slate is drawn it reaches the foot of a wide screen (no empty strip); until then the
  // room is the picture's own, so nothing moves at the hand-off
  // (laid out in a browser, with the controls over its foot: reader-cookie-room.test.mjs)
  const [media, ...rules] = READER_ROOM_CSS.split('\n')
  assert.equal(media, '@media(min-width:1000px){')
  assert.ok(rules.length && rules.every((rule) => rule.startsWith('html.sb-drawn body:has(.sb-cookie) ')))
  const canvasPage = read('web/app/imports/ui/pages/Canvas.jsx')
  assert.match(canvasPage, /const reading = Boolean\(boardLoaded && !creativeKind && \(viewOnly \|\| commentOnly\) && !conversationVisible\)/)
  assert.match(canvasPage, /\{reading && <style>\{READER_ROOM_CSS\}<\/style>\}/)
  assert.equal(COOKIE_ROOM.wide, 'calc(max(12px,env(safe-area-inset-bottom)) + 68px)')
  assert.equal(COOKIE_ROOM.phone, 'calc(max(8px,env(safe-area-inset-bottom)) + 48px)')
  const html = canvasShellHtml('Q3 plan', { board: canvasShellBoard({ options: { id: 's1', name: 'Q3 plan', isPublic: true }, nodes: [{ options: { id: 'n', xPos: 0, yPos: 0, width: 200, height: 100, text: 'n' }, relationships: { associations: [] } }] }) })
  assert.ok(html.includes('class="sb-canvas-view"'))
  assert.ok(html.includes(`#${CANVAS_SHELL_ID}.sb-cookie-room .sb-canvas-view{bottom:${COOKIE_ROOM.wide}}`))
  assert.ok(html.includes(`@media (max-width:599.95px){#${CANVAS_SHELL_ID}.sb-cookie-room .sb-canvas-view{bottom:${COOKIE_ROOM.phone}}}`))
  // the class is set before the picture is framed (the frame reads the view's height)
  const script = /<script>([\s\S]*?)<\/script>/.exec(html)[1]
  assert.ok(script.indexOf('sb-cookie-room') < script.indexOf('ch=v.clientHeight'))
  // the canvas page is the live canvas's box on a phone: the canvas fills its column (Canvas.jsx)
  const canvas = read('web/app/imports/ui/pages/Canvas.jsx')
  assert.match(canvas, /<Grid container className=\{'sb-canvas-page'/)
})
