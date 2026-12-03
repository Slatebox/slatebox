// Phones open slates in view mode (pan, zoom, present, comment, agent chat, live updates) with an Edit
// button for anyone the sharing lets change the slate, and make no new slates; a banner says the app is
// where Slatebox works best (web/app/imports/ui/common/phoneView.mjs). Narrow desktop windows and
// tablets still edit. View mode by default with Edit and Done: the owner's decision, 2026-12-01.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import {
  PHONE_BANNER_KEY, PHONE_GATE_COPY, PHONE_CANVAS_WELCOME, bannerHiddenOn, dismissPhoneBanner, isPhoneView, phoneBanner, readPhoneView, subscribePhoneView,
  PHONE_CANVAS_EDIT_WELCOME, PHONE_EDIT_KEY, PHONE_MODE_COPY, phoneCanvasMode, readPhoneEditing, writePhoneEditing,
} from '../web/app/imports/ui/common/phoneView.mjs'
import { emptySlatesCopy } from '../web/app/imports/ui/common/emptySlates.mjs'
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

test('banner: no store pages set: view mode and Tap Edit, no button and no "coming soon"', () => {
  for (const settings of [undefined, {}, { public: {} }, { public: { mobile: { appStoreUrl: '', playStoreUrl: '' } } }]) {
    const banner = phoneBanner({ settings, storage: memory() })
    assert.deepEqual(banner.stores, [])
    assert.equal(banner.text, 'Slates open in view mode here.')
    assert.equal(banner.editLine, 'Tap Edit to make changes.')
    assert.doesNotMatch(JSON.stringify(banner), /coming soon/i)
  }
  assert.doesNotMatch(ui('components/PhoneAppBanner.jsx') + ui('common/phoneView.mjs'), /coming soon/i)
})

test('banner: each store page set is one button and points to the app; http and junk are ignored', () => {
  const one = phoneBanner({ settings: { public: { mobile: { appStoreUrl: 'https://apps.example.com/slatebox' } } }, storage: memory() })
  assert.equal(one.text, 'Slatebox works best in the app.')
  assert.equal(one.editLine, 'Slates open in view mode here. Tap Edit to make changes.')
  assert.deepEqual(one.stores, [{ label: 'Download on the App Store', href: 'https://apps.example.com/slatebox' }])
  const both = phoneBanner({ settings: { public: { mobile: { appStoreUrl: 'https://a.example.com/x', playStoreUrl: 'https://p.example.com/y' } } }, storage: memory() })
  assert.deepEqual(both.stores.map((s) => s.label), ['Download on the App Store', 'Get it on Google Play'])
  for (const bad of ['http://apps.example.com/x', 'javascript:alert(1)', 'not a url', 42, null, '  ']) {
    const banner = phoneBanner({ settings: { public: { mobile: { appStoreUrl: bad, playStoreUrl: bad } } }, storage: memory() })
    assert.deepEqual(banner.stores, [], String(bad))
    assert.equal(banner.text, 'Slates open in view mode here.')
  }
})

test('banner: never on the sign-in pages the phone app opens', () => {
  for (const path of ['/login', '/login/a@b.co', '/oauth/consent', '/device', '/sso/done']) assert.equal(bannerHiddenOn(path), true, path)
  for (const path of ['/', '/canvas/abc', '/library', '/profile', '/loginx', '/devices']) assert.equal(bannerHiddenOn(path), false, path)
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
    PHONE_GATE_COPY.line, PHONE_GATE_COPY.signedIn.label, PHONE_GATE_COPY.signedOut.label, PHONE_CANVAS_WELCOME,
    PHONE_CANVAS_EDIT_WELCOME, ...Object.values(PHONE_MODE_COPY), ui('components/PhoneModeButton.jsx'),
    emptySlatesCopy({ type: 'mine', signedIn: true, phone: true }).body,
    ui('components/PhoneAppBanner.jsx'), ui('components/PhoneViewGate.jsx'),
  ].join('\n')
  assert.doesNotMatch(words, /\bAI\b/)
  assert.doesNotMatch(words, /\b(colour|centre|favourite|organis|licence|behaviour|analys(e|ing)\b)/i)
})

test('empty slate lists on a phone offer no start', () => {
  for (const type of ['mine', 'team']) {
    const copy = emptySlatesCopy({ type, signedIn: true, phone: true })
    assert.equal(copy.action, undefined, type)
    assert.ok(copy.body)
  }
  assert.equal(emptySlatesCopy({ type: 'mine', signedIn: true, phone: true }).body, 'Slates you make on a computer or tablet show up here.')
  assert.ok(emptySlatesCopy({ type: 'mine', signedIn: true }).action, 'elsewhere the start stays')
})

test('the brand page drops its two new-slate links on a phone', () => {
  const links = (opts) => brandUses({}, opts).map((u) => u.link?.to ?? null)
  assert.ok(links().includes('/new'))
  assert.ok(!links({ phone: true }).includes('/new'))
  assert.ok(links({ phone: true }).includes('/team/settings'), 'other links stay')
  assert.match(ui('pages/BrandingSettings.jsx'), /u\.link && /)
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
  assert.match(canvas, /const showHuddle = Boolean\(boardLoaded && !phoneView && /)
  assert.match(canvas, /const viewOnly = phoneView \|\| Boolean\(accessLevel\.current\.isReadOnly\)/)
  assert.match(canvas, /setCanManageSlate\(Boolean\(Meteor\.userId\(\) && !viewOnly && /)
  assert.match(canvas, /readOnly=\{Boolean\(asEmbed\) \|\| phoneView\}/)
  assert.match(canvas, /!phoneView && keepOffer\?\.key === id/)
  // Every render-time permission reads the phone-aware value.
  const render = canvas.slice(canvas.indexOf('const viewOnly ='))
  assert.doesNotMatch(render.replace(/setCanManageSlate\([^\n]*\n/, ''), /!accessLevel\.current\.isReadOnly/)
})

test('the slate header on a phone: no Share, Invite people or Make a copy', () => {
  const bar = ui('components/CanvasToolbar.jsx')
  assert.match(bar, /const sharer = owner && !phoneView/)
  assert.match(bar, /\{sharer && <Button className="sb-board-share"/)
  assert.match(bar, /\{sharer && <><Divider[\s\S]{0,300}Invite people/)
  assert.match(bar, /!phoneView && \{ key: 'copy', label: 'Make a copy'/)
  assert.match(bar, /\{ key: 'link', label: 'Copy link'/, 'Copy link stays')
})

test('making a slate: each create route is behind PhoneViewGate, outside GuestStartGate', () => {
  const main = app('client/main.jsx')
  for (const path of ['/start', '/canvas/new', '/new/:creativeKind', '/new']) {
    const route = main.match(new RegExp(`<Route path="${path.replace(/[/:]/g, (c) => '\\' + c)}" element=\\{([^\\n]*)\\} />`))
    assert.ok(route, path)
    assert.match(route[1], /^<PhoneViewGate>/, path)
    assert.doesNotMatch(route[1], /<GuestStartGate>[\s\S]*<PhoneViewGate>/, path + ': the gate is outermost')
  }
  assert.match(main, /<PhoneViewGate><GuestStartGate><NewCreativeSlate \/><\/GuestStartGate><\/PhoneViewGate>/)
  assert.match(main, /<PhoneAppBanner \/>/)
  assert.match(ui('SBRoutes.jsx'), /<Route path="\/ai\/:prompt\?" element=\{<PhoneViewGate><SlateCreateRoute \/><\/PhoneViewGate>\} \/>/)
  const gate = ui('components/PhoneViewGate.jsx')
  assert.match(gate, /if \(!phoneView\) return children/)
  assert.doesNotMatch(gate, /import[^\n]*(GuestStartGate|createSlate|guest)|loginAsGuest|createSlate\(/i)
})

test('entry points to making a slate are gone on a phone', () => {
  assert.match(ui('Main.jsx'), /title: 'Create slate',\s*path: '\/new',\s*icon: <AddIcon \/>,\s*show: !phoneView,/)
  // A project page draws its own Add a slate (ProjectHeader, editors only, never on a phone).
  assert.match(ui('components/DisplaySlates.jsx'), /showAdd=\{!phoneView && type !== 'project'\}/)
  assert.match(ui('components/projects/projectsModel.mjs'), /const edit = !phone && atLeast\(role, 'editor'\)/)
  assert.match(ui('components/DisplaySlates.jsx'), /phone: phoneView \}\)/)
  assert.match(ui('pages/Library.jsx'), /actions=\{phoneView \? undefined : <Button[^\n]*Build your own component/)
  const item = ui('pages/LibraryItem.jsx')
  assert.match(item, /if \(!item \|\| !copyAsked\.current \|\| phoneView\) return/)
  // a slate, presentation or component waits for a computer; a recipe installs on a phone (the install wizard works there)
  // Restated (course page v2, 2026-12-03): a course returns its own page before this note, so a course is taken on a
  // phone too (Start course opens the guided player, no slate is made); Copy this course to edit it makes a project of
  // slates, so it waits for a computer (courseActions gives no copy on a phone).
  assert.match(item, /\{phoneView && item\.kind !== 'recipe' \? \([\s\S]{0,200}Open this on a computer to use it\.[\s\S]{0,1200}data-library-use/)
  assert.ok(item.indexOf("if (item?.kind === 'course') {") < item.indexOf('Open this on a computer to use it.'))
  assert.match(item, /<CoursePage [^\n]*phone=\{phoneView\}/)
  assert.match(ui('components/learn/coursePage/coursePageModel.mjs'), /copy: Boolean\(signedIn && !guest && !phone\)/)
  assert.match(ui('pages/NotFound.jsx'), /\{!phoneView && <Button component=\{Link\} to="\/new"/)
  assert.match(ui('pages/Login.jsx'), /\{!phoneView && <Button[^\n]*to="\/start"/)
  assert.match(ui('components/personal/ForYou.jsx'), /!stale && canBuild && <Button/)
  // A slate card on a phone: no options (Make a copy, Delete, privacy) and no selection box.
  const list = ui('components/DisplaySlates.jsx')
  // Restated (project folders): a project card's menu also offers Move to folder…, still never on a phone.
  assert.match(list, /\{!phoneView && <SlateMenu slate=\{slate\} projectRole=\{projectRole\} onMoveToFolder=\{[^}]*\} \/>\}/)
  // A project's selection (for moving between its folders) is never on a phone either.
  assert.match(list, /const selectable = type === 'project' && canSelect && !phoneView/)
  // Selection (for Delete) is on My slates only: never on team or project slates others may own.
  assert.match(list, /\{type === 'mine' && !phoneView && \(\s*<Checkbox/)
  assert.equal(list.match(/<SlateMenu /g).length, 1)
  // A slate id nobody has made yet: on a phone it goes to /new's note, never saved as a new slate.
  assert.match(ui('pages/Canvas.jsx'), /if \(getSlate\?\.exists === false && phoneViewRef\.current\) \{\s*history\('\/new', \{ replace: true \}\)\s*return\s*\}\s*if \(getSlate\?\.exists === false\) \{\s*isNew = true/)
  // A workshop on a phone offers no Join to edit; it says View only.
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

test('the phone mode copy and welcome', () => {
  assert.deepEqual(PHONE_MODE_COPY, { edit: 'Edit', editHint: 'Edit this slate', done: 'Done', doneHint: 'Done editing', comment: 'Comment' })
  // The spoken name starts with the words on the button (label in name).
  assert.ok(PHONE_MODE_COPY.editHint.startsWith(PHONE_MODE_COPY.edit))
  assert.ok(PHONE_MODE_COPY.doneHint.startsWith(PHONE_MODE_COPY.done))
  assert.equal(PHONE_CANVAS_WELCOME, 'You can view this slate here.')
  assert.equal(PHONE_CANVAS_EDIT_WELCOME, 'This slate opens in view mode on a phone. Tap Edit to make changes.')
})

test('the canvas wires Edit and Done into the bar under it, through the engine\'s read-only, and keeps comments in view mode', () => {
  const canvas = ui('pages/Canvas.jsx')
  // Edit is read for this slate when the slate changes, and written with the state.
  assert.match(canvas, /React\.useState\(\(\) => readPhoneEditing\(sessionStore\(\), id\)\)/)
  assert.match(canvas, /React\.useEffect\(\(\) => \{ setPhoneEditingState\(readPhoneEditing\(sessionStore\(\), id\)\) \}, \[id\]\)/)
  assert.match(canvas, /const setPhoneEditing = \(on\) => \{ writePhoneEditing\(sessionStore\(\), id, on\); setPhoneEditingState\(on\) \}/)
  // The button follows what the sharing grants: a reader gets none.
  assert.match(canvas, /const phoneMode = phoneCanvasMode\(\{ phone: onPhone, editing: phoneEditing, readOnly: Boolean\(accessLevel\.current\.isReadOnly\) \}\)/)
  assert.match(canvas, /<PhoneModeButton editing=\{phoneMode\.offerDone\} onChange=\{setPhoneEditing\} \/>/)
  assert.match(canvas, /\(canShowConversation \|\| showHuddle \|\| \(phone && showTools\) \|\| phoneModeControl\) &&\n\s*<CanvasBottomBar conversation=\{canShowConversation\} huddle=\{showHuddle\} mode=\{phoneModeControl\}/)
  // Comments: the drawer posts for a commenter in view mode, a tap on a comment note opens its thread, and Comment adds one.
  assert.match(canvas, /canComment: Boolean\(Meteor\.userId\(\)\) && !accessLevel\.current\.isReadOnly,/)
  assert.match(canvas, /if \(!phoneView \|\| selectionFrame\?\.kind !== 'node' \|\| selectionFrame\.ids\?\.length !== 1\) return/)
  assert.match(canvas, /if \(!tapped\?\.options\?\.isComment\) return/)
  assert.match(canvas, /handleNodeCreated\(addNote\(slate\.current, \{ key: 'comment' \}\)\)/)
  assert.match(canvas, /comment=\{viewComment \? addViewComment : null\}/)
  assert.match(canvas, /PHONE_CANVAS_EDIT_WELCOME/)
  // View mode opens clean: Ask Slatebox is under the canvas, not opened by itself.
  assert.match(canvas, /const openConversationNow = openConversation && !phoneViewRef\.current\n/)
  assert.match(canvas, /setNativeChatOpen\(openConversationNow\)/)
  // No parallel lock: view mode reaches the engine only through isReadOnly.
  assert.equal(canvas.match(/phoneViewRef\.current/g).length, 7)
  const bar = ui('components/CanvasBottomBar.jsx')
  assert.match(bar, /export default function CanvasBottomBar\(\{ conversation, huddle, add = null, mode = null, comment = null \}\)/)
  assert.match(bar, /\{huddle && <HuddleUp variant="bar" \/>\}\n\s*\{mode\}/)
  assert.match(bar, /data-view-comment onClick=\{comment\}/)
  const button = ui('components/PhoneModeButton.jsx')
  assert.match(button, /data-phone-mode=\{editing \? 'edit' : 'view'\}/)
  assert.match(button, /onClick=\{\(\) => onChange\(!editing\)\}/)
  assert.match(button, /minHeight: 44/, 'a thumb-sized target')
})
