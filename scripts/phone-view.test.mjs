// Phones open slates in view mode (pan, zoom, present, comment, agent chat, live updates) with an Edit
// button for anyone the sharing lets change the slate; a banner says the app is where Slatebox works best
// (web/app/imports/ui/common/phoneView.mjs). Narrow desktop windows and tablets still edit. View mode by
// default with Edit and Done: the owner's decision, 2026-12-01. Since 2026-12-03 (owner: "let's allow simple
// slate creation") a phone also makes slates, and a slate it made opens editing with the simple tools; only
// building a smart component still waits for a larger screen.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import {
  PHONE_BANNER_KEY, PHONE_GATE_COPY, bannerHiddenOn, dismissPhoneBanner, isPhoneView, phoneBanner, phoneViewStore, readPhoneView, subscribePhoneView,
  PHONE_EDIT_KEY, PHONE_MODE_COPY, phoneCanvasMode, readPhoneEditing, writePhoneEditing,
  PHONE_MORE_TOOLS, PHONE_NOTE_LIMITS, openMadeSlateEditing,
} from '../web/app/imports/ui/common/phoneView.mjs'
import { emptySlatesCopy } from '../web/app/imports/ui/common/emptySlates.mjs'
import { PHONE_CONNECT_COPY, connectNotes, connectableNote, phoneConnectStep } from '../web/app/imports/ui/common/phoneConnect.mjs'
import { brandUses } from '../web/app/imports/ui/components/brand/brandKit.mjs'

const app = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')
const ui = (path) => app('imports/ui/' + path)
const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) } }
const blocked = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') } }

test('who gets the phone view: a touch screen whose shorter side is under 600px', () => {
  const cases = [
    ['iPhone 15 portrait', 393, 852, true, true],
    ['iPhone 15 landscape', 852, 393, true, true],
    ['iPad mini', 744, 1133, true, false],
    ['Android tablet', 600, 960, true, false],
    ['narrow desktop window', 390, 844, false, false],
    ['short desktop window', 1400, 500, false, false],
  ]
  for (const [name, width, height, coarse, expected] of cases) {
    assert.equal(isPhoneView({ width, height, coarse }), expected, name)
  }
})

function fakeWindow({ width, height, coarse }) {
  const listeners = new Map()
  const queryListeners = new Set()
  const query = {
    get matches() { return win.coarse },
    addEventListener: (type, cb) => { if (type === 'change') queryListeners.add(cb) },
    removeEventListener: (type, cb) => { if (type === 'change') queryListeners.delete(cb) },
  }
  const win = {
    innerWidth: width, innerHeight: height, coarse,
    matchMedia: (q) => { assert.equal(q, '(pointer: coarse)'); return query },
    addEventListener: (type, cb) => { listeners.set(type, (listeners.get(type) ?? new Set()).add(cb)) },
    removeEventListener: (type, cb) => { listeners.get(type)?.delete(cb) },
    fire: (type) => { for (const cb of listeners.get(type) ?? []) cb() },
    fireQuery: () => { for (const cb of queryListeners) cb() },
    count: () => [...listeners.values()].reduce((n, set) => n + set.size, 0) + queryListeners.size,
  }
  return win
}

test('readPhoneView reads the window, and is false with none (server render)', () => {
  assert.equal(readPhoneView(fakeWindow({ width: 393, height: 852, coarse: true })), true)
  assert.equal(readPhoneView(fakeWindow({ width: 390, height: 844, coarse: false })), false)
  assert.equal(readPhoneView(undefined), false)
  assert.equal(readPhoneView({ innerWidth: 390, innerHeight: 844 }), false, 'no matchMedia: not a phone')
})

test('subscribePhoneView hears a resize, a turn of the phone and a change of pointer, and unsubscribes cleanly', () => {
  const win = fakeWindow({ width: 1024, height: 768, coarse: false })
  let calls = 0
  const stop = subscribePhoneView(win, () => { calls += 1 })
  win.fire('resize')
  win.fire('orientationchange')
  win.fireQuery()
  assert.equal(calls, 3)
  win.innerWidth = 393; win.innerHeight = 852; win.coarse = true
  assert.equal(readPhoneView(win), true, 'the answer follows the window')
  stop()
  assert.equal(win.count(), 0, 'every listener removed')
  win.fire('resize'); win.fireQuery()
  assert.equal(calls, 3)
  assert.doesNotThrow(() => subscribePhoneView(null, () => {})())
})

test('phoneViewStore asks the window once, then only when the window says something changed', () => {
  const win = fakeWindow({ width: 1024, height: 768, coarse: false })
  let asked = 0
  const realMatch = win.matchMedia
  win.matchMedia = (q) => { asked += 1; return realMatch(q) }
  const store = phoneViewStore(win)
  let heard = 0
  const stop = store.subscribe(() => { heard += 1 })
  for (let i = 0; i < 50; i += 1) assert.equal(store.read(), false)
  const once = asked
  assert.ok(once <= 2, `a render's reads are free after the first (asked ${once})`)
  win.innerWidth = 393; win.innerHeight = 852; win.coarse = true
  assert.equal(store.read(), false, 'no event yet: the kept answer')
  win.fire('resize')
  assert.equal(store.read(), true, 'a resize brings the new answer')
  assert.equal(heard, 1, 'subscribers hear the change')
  win.fire('orientationchange')
  assert.equal(heard, 1, 'no change, no news')
  win.coarse = false; win.fireQuery()
  assert.equal(store.read(), false)
  assert.equal(heard, 2)
  stop()
  win.coarse = true; win.fire('resize')
  assert.equal(heard, 2, 'unsubscribed')
  assert.equal(phoneViewStore(null).read(), false, 'no window (server render): false')
  assert.match(ui('common/usePhoneView.js'), /useSyncExternalStore\(store\.subscribe, store\.read, \(\) => false\)/)
})

test('banner: no store pages set: view mode and Tap Edit, no button and no "coming soon"', () => {
  for (const settings of [undefined, {}, { public: {} }, { public: { mobile: { appStoreUrl: '', playStoreUrl: '' } } }]) {
    const banner = phoneBanner({ settings, storage: memory() })
    assert.deepEqual(banner.stores, [])
    assert.equal(banner.text, 'Drag to look around, pinch to zoom.')
    assert.equal(banner.editLine, 'Tap Edit to make changes.')
    assert.doesNotMatch(JSON.stringify(banner), /coming soon/i)
  }
  assert.doesNotMatch(ui('components/PhoneAppBanner.jsx') + ui('common/phoneView.mjs'), /coming soon/i)
})

test('banner: each store page set is one button and points to the app; http and junk are ignored', () => {
  const one = phoneBanner({ settings: { public: { mobile: { appStoreUrl: 'https://apps.example.com/slatebox' } } }, storage: memory() })
  assert.equal(one.text, 'Slatebox works best in the app.')
  assert.equal(one.editLine, 'Drag to look around, pinch to zoom. Tap Edit to make changes.')
  assert.deepEqual(one.stores, [{ label: 'Download on the App Store', href: 'https://apps.example.com/slatebox' }])
  const both = phoneBanner({ settings: { public: { mobile: { appStoreUrl: 'https://a.example.com/x', playStoreUrl: 'https://p.example.com/y' } } }, storage: memory() })
  assert.deepEqual(both.stores.map((s) => s.label), ['Download on the App Store', 'Get it on Google Play'])
  for (const bad of ['http://apps.example.com/x', 'javascript:alert(1)', 'not a url', 42, null, '  ']) {
    const banner = phoneBanner({ settings: { public: { mobile: { appStoreUrl: bad, playStoreUrl: bad } } }, storage: memory() })
    assert.deepEqual(banner.stores, [], String(bad))
    assert.equal(banner.text, 'Drag to look around, pinch to zoom.')
  }
})

test('banner: never on the sign-in pages the phone app opens', () => {
  for (const path of ['/login', '/login/a@b.co', '/oauth/consent', '/device', '/sso/done']) assert.equal(bannerHiddenOn(path), true, path)
  for (const path of ['/', '/canvas/abc', '/library', '/profile', '/loginx', '/devices']) assert.equal(bannerHiddenOn(path), false, path)
  // nor over the pages that start a slate (2026-12-03): the start is the first thing a phone visitor meets
  for (const path of ['/new', '/new/incident-timeline', '/start', '/canvas/new']) assert.equal(bannerHiddenOn(path), true, path)
  for (const path of ['/newsletter', '/started', '/canvas/newid12345']) assert.equal(bannerHiddenOn(path), false, path)
  assert.match(ui('components/PhoneAppBanner.jsx'), /!bannerHiddenOn\(location\.pathname\)/)
})

test('banner: dismissed stays dismissed; blocked storage still shows it and dismissing does not throw', () => {
  const storage = memory()
  assert.ok(phoneBanner({ storage }))
  dismissPhoneBanner(storage)
  assert.equal(storage.getItem(PHONE_BANNER_KEY), 'dismissed')
  assert.equal(phoneBanner({ storage }), null)
  assert.ok(phoneBanner({ storage: blocked }), 'blocked storage: the banner shows')
  assert.doesNotThrow(() => dismissPhoneBanner(blocked))
  assert.doesNotThrow(() => dismissPhoneBanner(undefined))
  assert.ok(phoneBanner({ storage: undefined }))
})

test('the phone copy says agent, never AI, and uses US spelling', () => {
  const banner = phoneBanner({ storage: memory() })
  const words = [banner.text, banner.editLine, ...banner.stores.map((s) => s.label),
    PHONE_GATE_COPY.line, PHONE_GATE_COPY.kindLine, PHONE_GATE_COPY.action.label, PHONE_MORE_TOOLS,
    ...Object.values(PHONE_MODE_COPY), ui('components/PhoneModeButton.jsx'),
    ui('components/PhoneAppBanner.jsx'), ui('components/PhoneViewGate.jsx'), ui('components/stylebar/PhoneTextSheet.jsx'),
  ].join('\n')
  assert.doesNotMatch(words, /\bAI\b/)
  assert.doesNotMatch(words, /\b(colour|centre|favourite|organis|licence|behaviour|analys(e|ing)\b)/i)
})

test('empty slate lists offer a start on a phone as everywhere (2026-12-03)', () => {
  // (an empty My slates opens the start page, ?again=1: feat/activation-1213)
  for (const [type, to] of [['mine', '/new?again=1'], ['team', '/new']]) {
    const copy = emptySlatesCopy({ type, signedIn: true })
    assert.deepEqual(copy.action, { label: 'Start a slate', to }, type)
    assert.ok(copy.body)
  }
  assert.doesNotMatch(ui('common/emptySlates.mjs'), /phone/, 'one list for every screen')
  assert.doesNotMatch(ui('components/DisplaySlates.jsx'), /phone: phoneView \}\)/)
})

test('the brand page keeps its two new-slate links on a phone (2026-12-03)', () => {
  const links = brandUses({}).map((u) => u.link?.to ?? null)
  assert.equal(links.filter((to) => to === '/new').length, 2)
  assert.ok(links.includes('/team/settings?section=data'), 'other links stay (the export, in Team settings > Data)')
  assert.match(ui('components/brand/BrandKitEditor.jsx'), /u\.link && /)
  assert.doesNotMatch(ui('components/brand/BrandKitEditor.jsx'), /usePhoneView/)
})

test('the canvas: the engine hears read-only in a phone\'s view mode, per gesture; agent chat stays, the call is off', () => {
  const canvas = ui('pages/Canvas.jsx')
  // View mode is the phone with Edit not tapped (or Done tapped since), for this slate in this tab.
  assert.match(canvas, /const onPhone = usePhoneView\(\)/)
  assert.match(canvas, /const phoneView = onPhone && !phoneEditing\n/)
  assert.match(canvas, /React\.useLayoutEffect\(\(\) => \{ phoneViewRef\.current = phoneView \}, \[phoneView\]\)/)
  assert.match(canvas, /isReadOnly: \(\) => Boolean\(accessLevel\.current\.isReadOnly \|\| phoneViewRef\.current\)/)
  assert.match(canvas, /isCommentOnly: \(\) => !phoneViewRef\.current && /)
  // Agent chat works in view mode: the conversation is not gated on the phone.
  assert.match(canvas, /const canShowConversation = boardLoaded && \(workshopSlate/)
  // No call controls on a phone, viewing or editing (2026-12-03: the bar under the canvas has no room for them).
  assert.match(canvas, /const showHuddle = Boolean\(boardLoaded && !onPhone && /)
  // The banner (which speaks of view mode) shows only while the phone views this slate: never while it edits it, and
  // never on a page with no slate (growth tick 64; scripts/phone-banner-slate.test.mjs has the rest).
  assert.match(canvas, /const bannerSlate = phoneBannerSlate\(\{ phone: onPhone, loaded: boardLoaded, embedded: Boolean\(asEmbed\), learning: Boolean\(learnMode\.projectId\), quiz: checksTaken\.length > 0 \|\| asksHere\(boardModels\), mode: phoneMode, commentOnly: phoneCommenter, settling: boardSettling \}\)/)
  assert.match(ui('components/PhoneAppBanner.jsx'), /const shown = Boolean\(phoneView && viewing && !closed && banner && !embedded && /)
  assert.match(canvas, /const viewOnly = phoneView \|\| Boolean\(accessLevel\.current\.isReadOnly\)/)
  assert.match(canvas, /setCanManageSlate\(Boolean\(Meteor\.userId\(\) && !viewOnly && /)
  assert.match(canvas, /readOnly=\{Boolean\(asEmbed\) \|\| phoneView\}/)
  // the keep offer is the joiner card's now (JoinerKeepCard), in the corner dock, which on a phone shows one growth card
  // at a time; it waits for a change of theirs, so a phone in view mode never meets it on arrival
  assert.match(canvas, /keep=\{keepOffer\?\.key === id \? keepOffer : null\}/)
  // Every render-time permission reads the phone-aware value.
  const render = canvas.slice(canvas.indexOf('const viewOnly ='))
  assert.doesNotMatch(render.replace(/setCanManageSlate\([^\n]*\n/, ''), /!accessLevel\.current\.isReadOnly/)
})

test('the slate header on a phone: Share, Invite people and Make a copy; larger-screen tools left off, said once', () => {
  const bar = ui('components/CanvasToolbar.jsx')
  // Sharing is the step after making a slate (2026-12-03): the owner's Share and Invite people show on a phone too.
  assert.match(bar, /const sharer = owner\n/)
  assert.match(bar, /\{sharer && <Button className="sb-board-share"/)
  assert.match(bar, /\{sharer && <><Divider[\s\S]{0,300}Invite people/)
  // Restated (shared-link leftovers, 2026-12-14): a public slate's viewer only while its owner leaves copying on (allowCopy)
  assert.match(bar, /user && \(manage \|\| owner \|\| \(privacy\.isPublic && copyAllowed\(slate\?\.options\)\)\) && !overlayKind && \{ key: 'copy', label: 'Make a copy'/)
  assert.match(bar, /const shareId = await copySlate\([^\n]*\n\s*openMadeSlateEditing\(shareId\)/, 'a copy made here opens editing')
  assert.match(bar, /\{ key: 'link', label: 'Copy link'/, 'Copy link stays')
  // The menu and Present leave off what is built for a larger screen, and say so once at the sheet's foot.
  assert.match(bar, /const LARGER_SCREEN_ITEMS = new Set\(\['vote', 'ideas', 'linear', 'import', 'embed'\]\)/)
  assert.match(bar, /const slateItems = allSlateItems\.filter\(\(item\) => desk \|\| !LARGER_SCREEN_ITEMS\.has\(item\.key\)\)/)
  assert.match(bar, /const rooms = Boolean\(route && slate && manage && desk && /)
  assert.match(bar, /\.\.\.walkthroughs\.items\.filter\(\(item\) => desk \|\| item\.key !== 'walkthrough'\)/)
  assert.match(bar, /\.\.\.\(desk \? placeItems\.items : \[\]\)/)
  // The hint only where this person really lost something there (no hint over a menu that left nothing off).
  assert.match(bar, /const slateMenuLeftOff = !desk && allSlateItems\.some\(\(item\) => LARGER_SCREEN_ITEMS\.has\(item\.key\)\)/)
  assert.match(bar, /const presentLeftOff = !desk && \(roomsLeftOff \|\| placeItems\.items\.length > 0 \|\| walkthroughs\.items\.some\(\(item\) => item\.key === 'walkthrough'\)\)/)
  assert.match(bar, /footer=\{slateMenuLeftOff \? PHONE_MORE_TOOLS : null\}/)
  assert.match(bar, /footer=\{presentLeftOff \? PHONE_MORE_TOOLS : null\}/)
  const menu = ui('components/HeaderMenu.jsx')
  assert.match(menu, /\{footer && <Box data-menu-footer=""/)
  assert.equal(menu.match(/\{footer && /g).length, 1, 'the sheet only: a desktop dropdown is unchanged')
  // The share sheet fills a phone's screen inside the safe area, with 44px controls; a desktop dialog is unchanged.
  const share = ui('components/slate/SlateSharing.jsx')
  assert.match(share, /fullScreen=\{phone\}/)
  assert.match(share, /slotProps=\{phone \? \{ paper: \{ sx: PHONE_SHEET \} \} : undefined\}/)
  assert.match(share, /pt: 'env\(safe-area-inset-top\)', pb: 'env\(safe-area-inset-bottom\)'/)
  assert.match(share, /\{ minHeight: 44 \}/)
})

test('making a slate on a phone (2026-12-03): every create route is open; building a smart component keeps PhoneViewGate, outside GuestStartGate', () => {
  const main = app('client/main.jsx')
  for (const path of ['/start', '/canvas/new', '/new/:creativeKind', '/new']) {
    const route = main.match(new RegExp(`<Route path="${path.replace(/[/:]/g, (c) => '\\' + c)}" element=\\{([^\\n]*)\\} />`))
    assert.ok(route, path)
    assert.doesNotMatch(route[1], /PhoneViewGate/, path)
  }
  // /new#build and /new#build=<itemId> (a smart component's builder): a note on a phone, before any guest is made.
  assert.match(main, /if \(route === 'brief' && readBuildHash\(hash\)\) return <PhoneViewGate><GuestStartGate><NewCreativeSlate fromBrief \/><\/GuestStartGate><\/PhoneViewGate>/)
  assert.equal(main.match(/<PhoneViewGate>/g).length, 1)
  assert.match(main, /<PhoneAppBanner \/>/)
  assert.match(ui('SBRoutes.jsx'), /<Route path="\/ai\/:prompt\?" element=\{<SlateCreateRoute \/>\} \/>/)
  assert.doesNotMatch(ui('SBRoutes.jsx'), /PhoneViewGate/)
  const gate = ui('components/PhoneViewGate.jsx')
  assert.match(gate, /if \(!phoneView\) return children/)
  assert.match(gate, /to=\{PHONE_GATE_COPY\.action\.to\}/)
  assert.doesNotMatch(gate, /import[^\n]*(GuestStartGate|createSlate|guest)|loginAsGuest|createSlate\(/i)
  assert.deepEqual(PHONE_GATE_COPY, {
    line: 'Building smart components needs a larger screen. Open Slatebox on a computer or tablet to build one.',
    kindLine: 'This kind of slate needs a larger screen. Open Slatebox on a computer or tablet to make one.',
    action: { label: 'Start a slate instead', to: '/new' },
  })
  // A creative slate (its own full-screen editor) waits too, before the page that would make a guest; starters open.
  assert.match(ui('pages/NewCreativeSlate.jsx'), /if \(phone && !fromBrief && creativeSlates\.has\(creativeKind\)\) return <PhoneViewGate line=\{PHONE_GATE_COPY\.kindLine\} \/>/)
})

test('a slate made on a phone opens editing: every way to make one marks it, and a new id is saved as a new slate', () => {
  const storage = memory()
  openMadeSlateEditing('made1', { sessionStorage: storage })
  assert.equal(readPhoneEditing(storage, 'made1'), true)
  assert.equal(readPhoneEditing(storage, 'other'), false, 'someone else\'s slate still opens in view mode')
  assert.doesNotThrow(() => openMadeSlateEditing('x', { get sessionStorage() { throw new Error('blocked') } }))
  assert.doesNotThrow(() => openMadeSlateEditing('x', null))
  // The ways a phone makes a slate on the server mark it before opening it.
  const first = ui('pages/FirstSlate.jsx')
  assert.match(first, /openMadeSlateEditing\(shareId\)\n\s*navigate\('\/canvas\/' \+ shareId, \{ replace: true \}\)/)
  assert.match(first, /openMadeSlateEditing\(made\.shareId\)\n\s*navigate\('\/canvas\/' \+ made\.shareId\)/)
  assert.match(ui('pages/NewCreativeSlate.jsx'), /openMadeSlateEditing\(shareId\)\n\s*navigate\('\/canvas\/' \+ shareId, \{ replace: true \}\)/)
  assert.match(ui('components/personal/ForYou.jsx'), /openMadeSlateEditing\(made\.shareId\)\n(\s*\/\/[^\n]*\n)?\s*if \(panel\)/)
  assert.match(ui('pages/LibraryItem.jsx'), /if \(made\.shareId\) openMadeSlateEditing\(made\.shareId\)/)
  // A blank slate (/new, /ai): the canvas saves the new id, and on a phone opens it editing.
  const canvas = ui('pages/Canvas.jsx')
  assert.match(canvas, /if \(getSlate\?\.exists === false\) \{\n[^\n]*\n\s*if \(onPhoneRef\.current\) \{ setPhoneEditing\(true\); phoneViewRef\.current = false \}\n\s*isNew = true/)
  assert.doesNotMatch(canvas, /history\('\/new', \{ replace: true \}\)/)
})

test('editing on a phone is the simple tools: add, text, color, style, ask, delete; the rest waits for a larger screen', () => {
  assert.deepEqual(PHONE_NOTE_LIMITS, { canConnect: false, canRotate: false })
  assert.ok(Object.isFrozen(PHONE_NOTE_LIMITS))
  assert.equal(PHONE_MORE_TOOLS, 'More tools on a larger screen.')
  const canvas = ui('pages/Canvas.jsx')
  // A slate the phone edits opens fitted to the screen, once (a board fits its own width on a phone).
  assert.match(canvas, /if \(!boardLoaded \|\| !onPhone \|\| !phoneEditing \|\| phoneFitted\.current === id \|\| slate\.current\?\.creativeKind\) return undefined/)
  assert.match(canvas, /slate\.current\.v2\.fitToContent\?\.\(\)/)
  // "+ Add" (simple) in the bar on a touch phone, upright or on its side; the desktop dock never; no Draw.
  assert.match(canvas, /const addInBar = phone \|\| onPhone\n/)
  assert.match(canvas, /add=\{addInBar && showTools \? <AddTools /)
  assert.match(canvas, /simple=\{onPhone\} onDraw=\{onPhone \? null : \(\) => setDrawAsked\(true\)\}/)
  assert.match(canvas, /\{showTools && !addInBar && \(\n\s*<QuickNodeActions/)
  assert.match(canvas, /<StyleBar slate=\{slate\.current\} frame=\{selectionFrame\} editable=\{barEditable\} simple=\{onPhone\}/)
  const add = ui('components/stylebar/AddTools.jsx')
  assert.match(add, /\.\.\.\(simple \? \[\] : \[\{ key: 'line'/)
  assert.match(add, /\.\.\.\(simple \? \[\] : \[\{ key: 'custom'/)
  assert.match(add, /\{!simple && <React\.Suspense fallback=\{null\}><BoardsRow/)
  assert.match(add, /\{simple && <p className="sb-hint">\{PHONE_MORE_TOOLS\}<\/p>\}/)
  // A visitor who has just joined a board: "+ Add" waits for the write token (a note made before it never went live).
  assert.match(canvas, /const holdAdd = awaitingWrite \|\| Boolean\(boardEditable && slate\.current\?\.v2\?\.collab\?\.isReadOnlyRole\?\.\(\)\)/)
  assert.match(canvas, /onDraw=\{onPhone \? null : \(\) => setDrawAsked\(true\)\} holding=\{holdAdd\} \/>/)
  assert.match(add, /disabled=\{holding && !open\}/)
  assert.match(add, /if \(holding\) \{\n\s*setWaiting\(shape\)\n\s*return\n\s*\}/)
  assert.match(add, /if \(holding \|\| !waiting\) return\n\s*setWaiting\(null\)\n\s*onAdded\?\.\(addNote\(slate, waiting\), waiting\)/)
  const style = ui('components/stylebar/StyleBar.jsx')
  assert.match(style, /const phone = useMediaQuery\('\(max-width:599\.95px\)'\) \|\| simple\n/)
  assert.match(style, /simple=\{simple && mode === 'phone'\}/)
  const bar = ui('components/stylebar/NoteBar.jsx')
  // Loaded with the bar, not lazily: the box takes focus in the tap that opens it (iOS opens the keyboard only then).
  assert.match(bar, /\nimport PhoneTextSheet from '\.\/PhoneTextSheet'\n/)
  assert.doesNotMatch(bar, /React\.lazy\(\(\) => import\('\.\/PhoneTextSheet'\)\)/)
  assert.match(bar, /const saveText = \(words\) => send\(\[\{ type: 'onNodeTextChanged', data: \{ text: words \} \}\]\)/)
  assert.match(bar, /\{canText && \(\n\s*<BarButton className="sb-phone-btn" tip=\{false\} label="Edit text"/)
  assert.match(bar, /\{!simple && <BarButton className="sb-phone-btn" tip=\{false\} label="More"/)
  assert.match(bar, /\{phoneSheet === 'more' && !simple && \(/)
  assert.match(bar, /\{!simple && <BarButton label="All shapes"/)
  assert.match(bar, /\{simple && <p className="sb-hint">\{PHONE_MORE_TOOLS\}<\/p>\}/)
  const sheet = ui('components/stylebar/PhoneTextSheet.jsx')
  assert.match(sheet, /<Sheet title="Edit text"/)
  assert.match(sheet, /data-autofocus="" aria-label="Note text"/)
  // focus in the tap's own turn (no frame later), and the sheet rides above the keyboard (visualViewport)
  assert.match(sheet, /React\.useLayoutEffect\(\(\) => \{\n\s*box\.current\?\.focus\(\)/)
  assert.match(sheet, /win\.innerHeight - \(view\.height \+ view\.offsetTop\)/)
  assert.match(sheet, /style=\{lift \? \{ bottom: lift,/)
  assert.match(ui('components/stylebar/parts.jsx'), /querySelector\('\[data-autofocus\]'\) \?\? ref\.current\?\.querySelector\(focusable\)/)
  const css = ui('components/stylebar/bar.css')
  assert.match(css, /\.sb-text-sheet textarea \{[^}]*font: 500 16px/, '16px: the phone does not zoom in')
  assert.match(css, /\.sb-text-sheet-actions button \{ min-height: 44px;/)
})

test('entry points to making a slate are back on a phone (2026-12-03); managing slates and projects stays off', () => {
  assert.match(ui('Main.jsx'), /title: 'Create slate',\s*path: '\/new',\s*icon: <AddIcon \/>,\s*show: true,/)
  // A project page draws its own Add a slate (ProjectHeader, editors only, never on a phone).
  assert.match(ui('components/DisplaySlates.jsx'), /showAdd=\{type !== 'project'\}/)
  assert.match(ui('components/projects/projectsModel.mjs'), /const edit = !phone && atLeast\(role, 'editor'\)/)
  // Building a smart component stays on larger screens.
  // Restated (library packages, 2026-12-05): the actions may be a Box holding Get more (self-hosted) and Build your own
  // component; a phone still gets none of them.
  assert.match(ui('pages/Library.jsx'), /actions=\{phoneView \? undefined : (?:\(\s*<Box[^\n]*\n(?:[^\n]*\n){0,4}?\s*)?<Button[^\n]*Build your own component/)
  const item = ui('pages/LibraryItem.jsx')
  // Restated (growth tick 56, library-phone.test.mjs): a phone opens a copy of every library kind, a smart component's
  // on a new slate of its own (no slate picker, no Branch off), and the slatebox.com deep link (?copy=1) runs there too.
  // Nothing on the item page says "Open this on a larger screen to use it" any more: no dead end.
  assert.doesNotMatch(item, /phoneWaits/)
  assert.doesNotMatch(item, /Open this on a larger screen to use it/)
  assert.match(item, /if \(!item \|\| !copyAsked\.current\) return/)
  assert.match(item, /item\.kind === 'component' && !phonePlan \? \(/)
  assert.match(item, /\{item\.kind === 'component' && !phonePlan && \(\s*<Button[^\n]*CallSplitIcon/)
  // A course returns its own page before any of this (course page v2): it is taken on a phone too (Start course opens
  // the guided player, no slate is made); Copy this course to edit it makes a project of slates, so it waits
  // (courseActions: no copy on a phone).
  assert.ok(item.indexOf("if (item?.kind === 'course') {") < item.indexOf('const phonePlan = item ? phoneLibraryPlan('))
  assert.match(item, /<CoursePage [^\n]*phone=\{phoneView\}/)
  assert.match(ui('components/learn/coursePage/coursePageModel.mjs'), /copy: Boolean\(signedIn && !guest && !phone\)/)
  assert.match(item, /drives\?\.length > 0 && !phoneView && \(/, 'no Add to project on a phone')
  assert.match(ui('pages/NotFound.jsx'), /\n\s*<Button component=\{Link\} to="\/new"/)
  assert.match(ui('pages/Login.jsx'), /\n\s*<Button[^\n]*to="\/start"/)
  assert.match(ui('components/personal/ForYou.jsx'), /: !stale && <Button/)
  // A slate card on a phone: no options (Make a copy, Delete, privacy) and no selection box.
  const list = ui('components/DisplaySlates.jsx')
  // Restated (project folders): a project card's menu also offers Move to folder…, still never on a phone.
  assert.match(list, /\{!phoneView && <SlateMenu slate=\{slate\} projectRole=\{projectRole\} linkOnly=\{linkOnly\} linkRole=\{linkRole\} dragNote=\{mdmq\} onMoveToFolder=\{[^}]*\} \/>\}/)
  // A project's selection (for moving between its folders) is never on a phone either.
  assert.match(list, /const selectable = type === 'project' && canSelect && !phoneView/)
  // Selection (for Delete) is on My slates only: never on team or project slates others may own.
  assert.match(list, /\{type === 'mine' && !phoneView && \(\s*<Checkbox/)
  assert.equal(list.match(/<SlateMenu /g).length, 1)
  // A workshop's strip on a phone in view mode offers no Join to edit: the bar's one button does (phone-one-bar.test.mjs).
  assert.match(ui('components/workshop/WorkshopChrome.jsx'), /const canJoin = mayJoin && !viewing/)
  assert.equal(ui('pages/Canvas.jsx').match(/viewing=\{phoneView\}/g).length, 2)
})

test('the banner: mounted once for every page, hidden on presentations and embeds, its store links from settings only', () => {
  const banner = ui('components/PhoneAppBanner.jsx')
  assert.match(banner, /data-testid="phone-app-banner"/)
  assert.match(banner, /role="region" aria-label="Slatebox app"/)
  assert.match(banner, /closeText="Dismiss"/)
  assert.match(banner, /target="_blank" rel="noopener"/)
  assert.match(banner, /top: 'calc\(64px \+ env\(safe-area-inset-top\)\)'/)
  assert.match(banner, /pathname\.startsWith\('\/present\/'\)/)
  assert.match(banner, /isEmbedded/)
  assert.equal(app('client/main.jsx').match(/<PhoneAppBanner \/>/g).length, 1)
  // While it shows, an app page starts below it (the canvas lies under it and pans clear).
  assert.match(banner, /setProperty\('--sb-phone-banner'/)
  assert.match(banner, /removeProperty\('--sb-phone-banner'\)/)
  assert.match(ui('common/main.css'), /\[data-app-page\]\{margin-top:var\(--sb-phone-banner,0px\)\}/)
  const example = JSON.parse(app('settings.example.json'))
  assert.deepEqual(Object.keys(example.public.mobile).filter((k) => k !== '//'), ['appStoreUrl', 'playStoreUrl'])
  assert.equal(example.public.mobile.appStoreUrl, '')
  assert.equal(example.public.mobile.playStoreUrl, '')
  // No store address is written into the app: it comes from settings.
  const walk = (dir) => readdirSync(dir).flatMap((name) => {
    const path = dir + '/' + name
    return statSync(path).isDirectory() ? walk(path) : [path]
  })
  const root = new URL('../web/app/imports/ui', import.meta.url).pathname
  for (const file of walk(root).filter((f) => /\.(m?js|jsx)$/.test(f))) {
    assert.doesNotMatch(readFileSync(file, 'utf8'), /apps\.apple\.com|play\.google\.com/, file)
  }
})

test('view mode and edit mode on a phone: who gets Edit, Done, and the locked canvas', () => {
  // Not a phone: never locked, no button.
  for (const readOnly of [true, false]) {
    for (const editing of [true, false]) {
      assert.deepEqual(phoneCanvasMode({ phone: false, editing, readOnly }), { locked: false, offerEdit: false, offerDone: false })
    }
  }
  // A phone opens in view mode; someone who may comment or edit sees Edit.
  assert.deepEqual(phoneCanvasMode({ phone: true, editing: false, readOnly: false }), { locked: true, offerEdit: true, offerDone: false })
  // Edit tapped: full editing (as the sharing allows), and Done.
  assert.deepEqual(phoneCanvasMode({ phone: true, editing: true, readOnly: false }), { locked: false, offerEdit: false, offerDone: true })
  // A reader sees no Edit, and a remembered Edit never unlocks a read-only slate.
  assert.deepEqual(phoneCanvasMode({ phone: true, editing: false, readOnly: true }), { locked: true, offerEdit: false, offerDone: false })
  assert.deepEqual(phoneCanvasMode({ phone: true, editing: true, readOnly: true }), { locked: true, offerEdit: false, offerDone: false })
})

test('Edit is remembered per slate in this tab until Done; blocked or junk storage reads as view mode', () => {
  const storage = memory()
  assert.equal(readPhoneEditing(storage, 'abc'), false, 'a slate opens in view mode')
  writePhoneEditing(storage, 'abc', true)
  assert.equal(readPhoneEditing(storage, 'abc'), true)
  assert.equal(readPhoneEditing(storage, 'other'), false, 'another slate still opens in view mode')
  writePhoneEditing(storage, 'other', true)
  writePhoneEditing(storage, 'abc', false)
  assert.equal(readPhoneEditing(storage, 'abc'), false, 'Done goes back to view mode')
  assert.equal(readPhoneEditing(storage, 'other'), true)
  assert.deepEqual(JSON.parse(storage.getItem(PHONE_EDIT_KEY)), ['other'])
  for (let i = 0; i < 80; i++) writePhoneEditing(storage, 's' + i, true)
  assert.equal(JSON.parse(storage.getItem(PHONE_EDIT_KEY)).length, 50, 'the list stays short')
  assert.equal(readPhoneEditing(storage, 's79'), true)
  assert.equal(readPhoneEditing(storage, undefined), false)
  assert.equal(readPhoneEditing(blocked, 'abc'), false)
  assert.doesNotThrow(() => writePhoneEditing(blocked, 'abc', true))
  assert.doesNotThrow(() => writePhoneEditing(undefined, 'abc', true))
  const junk = memory(); junk.setItem(PHONE_EDIT_KEY, '{not json')
  assert.equal(readPhoneEditing(junk, 'abc'), false)
  junk.setItem(PHONE_EDIT_KEY, '{"abc":1}')
  assert.equal(readPhoneEditing(junk, 'abc'), false)
})

test('the phone mode copy; no welcome dialog on a shared slate (the banner and Edit say it)', () => {
  assert.deepEqual(PHONE_MODE_COPY, { edit: 'Edit', editHint: 'Edit this slate', join: 'Join to edit', joining: 'Joining…', done: 'Done', doneHint: 'Done editing', comment: 'Comment',
    commentHint: 'Comment on this slate', commentDoneHint: 'Done commenting' })
  // The spoken name starts with the words on the button (label in name).
  assert.ok(PHONE_MODE_COPY.editHint.startsWith(PHONE_MODE_COPY.edit))
  assert.ok(PHONE_MODE_COPY.doneHint.startsWith(PHONE_MODE_COPY.done))
  assert.ok(PHONE_MODE_COPY.commentHint.startsWith(PHONE_MODE_COPY.comment))
  assert.ok(PHONE_MODE_COPY.commentDoneHint.startsWith(PHONE_MODE_COPY.done))
  // shared-link sign-up 2026-12-13: a phone visitor met five layers at once (banner, this dialog, cookie bar, Made-with,
  // the viewer card); the dialog said what the banner says. It is gone, and the arrival line is not drawn on a phone.
  const phoneView = ui('common/phoneView.mjs')
  assert.doesNotMatch(phoneView, /PHONE_CANVAS_(EDIT_)?WELCOME/)
})

test('the canvas wires Edit and Done into the bar under it, through the engine\'s read-only, and keeps comments in view mode', () => {
  const canvas = ui('pages/Canvas.jsx')
  // Edit is read for this slate when the slate changes, and written with the state.
  assert.match(canvas, /React\.useState\(\(\) => readPhoneEditing\(sessionStore\(\), id\)\)/)
  assert.match(canvas, /React\.useEffect\(\(\) => \{ setPhoneEditingState\(readPhoneEditing\(sessionStore\(\), id\)\) \}, \[id\]\)/)
  assert.match(canvas, /const setPhoneEditing = \(on\) => \{ writePhoneEditing\(sessionStore\(\), id, on\); setPhoneEditingState\(on\) \}/)
  // The button follows what the sharing grants: a reader gets none.
  // Read-only gets no Edit, except a visitor on a board's edit link who may still join (they join from the board's
  // strip, which a phone shows only while editing).
  assert.match(canvas, /const mayJoinBoard = Boolean\(workshopSlate && lead\.canJoin && !asEmbed\)/)
  assert.match(canvas, /const phoneMode = phoneCanvasMode\(\{ phone: onPhone, editing: phoneEditing, readOnly: Boolean\(accessLevel\.current\.isReadOnly\) && !mayJoinBoard \}\)/)
  assert.match(canvas, /<PhoneModeButton editing=\{phoneMode\.offerDone\} onChange=\{setPhoneEditing\} onComment=\{phoneCommenter \? startComment : null\}\n\s*onJoin=\{mayJoinBoard \? \(\) => workshopJoin\.current\?\.\(\) : null\} joining=/)
  assert.match(canvas, /\(canShowConversation \|\| askAfterSignIn \|\| showHuddle \|\| \(addInBar && showTools\) \|\| phoneModeControl\) &&\n\s*<CanvasBottomBar conversation=\{canShowConversation \|\| askAfterSignIn\} huddle=\{showHuddle\} mode=\{phoneModeControl\}/)
  // Comments: the drawer posts for a commenter in view mode, a tap on a comment note opens its thread, and Comment adds one.
  // (accountMayComment: a visitor on a project's comment link, whom the drawer offers an account: comment-drawer-render.test.mjs)
  assert.match(canvas, /canComment: Boolean\(!accessLevel\.current\.isReadOnly \|\| accessLevel\.current\.accountMayComment\),/)
  assert.match(canvas, /if \(!phoneView \|\| selectionFrame\?\.kind !== 'node' \|\| selectionFrame\.ids\?\.length !== 1\) return/)
  assert.match(canvas, /if \(!tapped\?\.options\?\.isComment\) return/)
  assert.match(canvas, /handleNodeCreated\(addNote\(slate\.current, \{ key: 'comment' \}\)\)/)
  assert.match(canvas, /comment=\{viewComment \? startComment : null\}/)
  // no welcome dialog for a phone visitor (canvas-welcome.mjs arrivalLineShows: the banner says it)
  assert.doesNotMatch(canvas, /PHONE_CANVAS_(EDIT_)?WELCOME/)
  assert.match(canvas, /arrivalLineShows\(\{ phone: onPhoneRef\.current \}\)/)
  // View mode opens clean: Ask Slatebox is under the canvas, not opened by itself.
  assert.match(canvas, /const openConversationNow = openConversation && !phoneViewRef\.current && \(!onPhoneRef\.current \|\| phoneOpensConversation\)\n/)
  // Editing on a phone, it opens by itself only for a slate that starts as a conversation.
  // (and a launch-day welcome's first arrival, so its hello is seen: arrival-phone-launch.test.mjs)
  assert.match(canvas, /const phoneOpensConversation = Boolean\(sBase\.options\?\.startTalk\?\.state === 'talk' \|\| \(sBase\.options\?\.creationBrief && !agentMade\) \|\| phoneOpensWelcome\(sBase\)\)/)
  assert.match(canvas, /setNativeChatOpen\(openConversationNow\)/)
  // No parallel lock: view mode reaches the engine only through isReadOnly.
  // (8: an own slate opening editing sets it as a slate made here does: arrival-phone-launch.test.mjs; 7 since the
  // shared-slate welcome dialog, which read it for its phone words, is gone: 2026-12-13)
  assert.equal(canvas.match(/phoneViewRef\.current/g).length, 7)
  const bar = ui('components/CanvasBottomBar.jsx')
  assert.match(bar, /export default function CanvasBottomBar\(\{ conversation, huddle, add = null, mode = null, comment = null \}\)/)
  assert.match(bar, /\{huddle && <HuddleUp variant="bar" \/>\}\n\s*\{mode\}/)
  assert.match(bar, /data-view-comment onClick=\{comment\}/)
  const button = ui('components/PhoneModeButton.jsx')
  assert.match(button, /data-phone-mode=\{editing \? 'edit' : 'view'\}/)
  assert.match(button, /onClick=\{\(\) => \(!editing && onComment \? onComment\(\) : onChange\(!editing\)\)\}/)
  assert.match(button, /minHeight: 44/, 'a thumb-sized target')
})

// wave-9 walk (2026-12-12): a phone (390) could not connect two notes. Connect to… in the simple bar: tap a note,
// Connect, then tap the note to connect it to; a chip says so and Cancel ends it. One plain line, no line styling.
// A stand-in engine with the rule the real one keeps (Relationships.addAssociation): a new line is refused when either
// note answers canConnect false, and every note does on a phone (PHONE_NOTE_LIMITS), unless the page lifts that limit
// for the one add (Canvas.jsx phoneLineLifted).
function connectWorld() {
  let lifted = false
  const lines = []
  const engine = {
    // the page's nodeCapabilities: the phone's limit on every note, left out only while the page lifts it
    capabilitiesOf: () => (lifted ? { canConnect: true } : PHONE_NOTE_LIMITS),
    governanceOf: (node) => (node.id === 'ruled' ? { capabilities: { canConnect: false } } : null),
  }
  const lift = (fn) => { lifted = true; try { return fn() } finally { lifted = false } }
  const note = (id, options = {}) => {
    const n = { id, options: { id, text: id, ...options } }
    n.relationships = {
      addAssociation(child) {
        const assoc = { id: `${n.id}->${child.id}`, parentId: n.id, childId: child.id }
        if (engine.capabilitiesOf(n).canConnect === false || engine.capabilitiesOf(child).canConnect === false) return assoc
        lines.push(assoc)
        return assoc
      },
      hasAssociationId: (id) => lines.some((l) => l.id === id),
    }
    return n
  }
  return { engine, note, lines, lift, isLifted: () => lifted }
}

test('Connect to… on a phone: tap a note, Connect, tap the other note: one plain line, and Cancel or a refusal makes none', () => {
  assert.deepEqual(PHONE_CONNECT_COPY, { button: 'Connect', label: 'Connect to another note', status: 'Tap the note to connect to.', title: 'Connecting.', cancel: 'Cancel', refused: 'That note cannot take a line.' })
  for (const words of Object.values(PHONE_CONNECT_COPY)) assert.doesNotMatch(words, /\bAI\b|colou?r|style|arrow/i, 'plain words, no line styling')
  // the steps: nothing waiting; the same note or open canvas or several notes wait; another note connects
  assert.deepEqual(phoneConnectStep(null, { kind: 'node', ids: ['b'] }), { action: 'none' })
  assert.deepEqual(phoneConnectStep({ fromId: 'a' }, { kind: 'node', ids: ['a'] }), { action: 'wait' })
  assert.deepEqual(phoneConnectStep({ fromId: 'a' }, null), { action: 'wait' })
  assert.deepEqual(phoneConnectStep({ fromId: 'a' }, { kind: 'nodes', ids: ['b', 'c'] }), { action: 'wait' })
  assert.deepEqual(phoneConnectStep({ fromId: 'a' }, { kind: 'line', ids: [] }), { action: 'wait' })
  assert.deepEqual(phoneConnectStep({ fromId: 'a' }, { kind: 'node', ids: ['b'] }), { action: 'connect', toId: 'b' })
  // the line: made with the phone's limit lifted for that one add, since every note on a phone refuses a line from its handles
  const w = connectWorld()
  const a = w.note('a'), b = w.note('b')
  assert.equal(a.relationships.addAssociation(b) && w.lines.length, 0, 'a plain add is refused on a phone (no handles)')
  assert.deepEqual(connectNotes(w.engine, a, b), { ok: false, why: 'refused' }, 'without the lift the engine refuses it')
  assert.deepEqual(connectNotes(w.engine, a, b, { lift: w.lift }), { ok: true, associationId: 'a->b' })
  assert.equal(w.isLifted(), false, 'the limit is back at once')
  assert.deepEqual(w.lines.map((l) => [l.parentId, l.childId]), [['a', 'b']])
  // a note that takes no line: locked, a comment, the paper under others (its role), a smart component's rule
  const role = (node) => (node.options.sbRole === 'card' ? { canConnect: false } : null)
  for (const other of [w.note('locked', { isLocked: true }), w.note('comment', { isComment: true }), w.note('card', { sbRole: 'card' }), w.note('ruled')]) {
    assert.equal(connectableNote(w.engine, other, role), false, other.id)
    assert.deepEqual(connectNotes(w.engine, a, other, { limitsOf: role, lift: w.lift }), { ok: false, why: 'refused' }, other.id)
  }
  assert.deepEqual(connectNotes(w.engine, a, a, { lift: w.lift }), { ok: false, why: 'same' })
  assert.equal(w.lines.length, 1, 'refusals made no line')
})

test('Connect to… is wired: the simple bar\'s Connect starts it, the chip says what to do with Cancel, the bar steps aside', () => {
  const bar = ui('components/stylebar/NoteBar.jsx')
  assert.match(bar, /const canConnectTo = simple && !several && !locked && typeof onConnect === 'function' && \(typeof connectable !== 'function' \|\| connectable\(nodes\[0\]\)\)/)
  assert.match(bar, /\{canConnectTo && \(\n\s*<BarButton className="sb-phone-btn" tip=\{false\} label=\{PHONE_CONNECT_COPY\.label\} onClick=\{\(\) => \{ setPhoneSheet\(null\); onConnect\(nodes\[0\]\) \}\}>\n\s*<LineIcon \/><span>\{PHONE_CONNECT_COPY\.button\}<\/span>/)
  // still no drawn-line tool, no More, on the simple bar
  assert.match(bar, /\{!simple && <BarButton className="sb-phone-btn" tip=\{false\} label="More"/)
  const style = ui('components/stylebar/StyleBar.jsx')
  assert.match(style, /onConnect=\{onConnect\} connectable=\{connectable\} \/>/)
  const canvas = ui('pages/Canvas.jsx')
  assert.match(canvas, /onConnect=\{onPhone && barEditable \? startPhoneConnect : null\} connectable=\{phoneConnectable\} \/>/)
  assert.match(canvas, /\{boardLoaded && !overlayKind && !asEmbed && slate\.current && !phoneConnect && \(\n\s*<StyleBar /)
  assert.match(canvas, /<LineToolStatus phone title=\{PHONE_CONNECT_COPY\.title\} hint=\{PHONE_CONNECT_COPY\.status\} label="Connecting notes" onCancel=\{\(\) => setPhoneConnect\(null\)\} \/>/)
  assert.match(canvas, /const lift = \(add\) => \{ phoneLineLifted\.current = true; try \{ return add\(\) \} finally \{ phoneLineLifted\.current = false \} \}\n\s*const made = connectNotes\(v2, v2\.getNode\(phoneConnect\.fromId\), v2\.getNode\(step\.toId\), \{ limitsOf: connectLimitsOf, lift \}\)/)
  // not the engine's withPolicyAuthority: on a slate with smart components it keeps the line from being sent and saved
  assert.doesNotMatch(ui('common/phoneConnect.mjs'), /withPolicyAuthority\(/)
  // the phone's own limit stays for every note: no plug dots, no line from the handles
  assert.match(canvas, /return mergeNoteLimits\(roleNoteLimits\(node\), onPhoneRef\.current && !phoneLineLifted\.current && PHONE_NOTE_LIMITS, maintained\)/)
  const chip = ui('components/stylebar/LineToolStatus.jsx')
  assert.match(chip, /<button type="button" className="sb-line-tool-status__cancel" onClick=\{onCancel\}>Cancel<\/button>/)
})
