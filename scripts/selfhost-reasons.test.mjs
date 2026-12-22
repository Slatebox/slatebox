// The header's Do more on a self-hosted install (owner, 2026-11-30), without Meteor. ON by default; the
// switch settings.public.selfhostDoMore false turns it off: then the header is Move to Cloud as before
// and nothing links to slatebox.com/enterprise/more/ (first tests below). With it on (the default):
// - who sees it: this server's administrator only, never on Slatebox Cloud, never a member or a guest;
// - what it says: two paths. Path 1 is ONE offer (owner, 2026-12-16): what Upgrade this server includes
//   (the three owner-picked reasons and a shared allowance) and what is already free here, as compact
//   lists with no per-card links, and ONE button, Upgrade this server, whose payment opens in place;
//   the setup links show only after the upgrade (How each one works). Path 2: what Cloud adds, and
//   Move your team. The honest "already yours here" footnote; slatebox.com as a plain link;
// - truth: path 1 claims only what a self-hosted server does today; path 2 adds only what Cloud adds;
//   the sheet's own words name no price or payment (Stripe's amount shows only in the payment step,
//   scripts/selfhost-upgrade.test.mjs), no license, trial or unlock words, "agent" rather than "AI";
// - the hints where a reason comes up: admin only, dismissed for good per administrator, never on Cloud;
// - the sheet rendered (React to HTML): the cards, the focus a hint asks for, Show all, the links.
// Run: node --test scripts/selfhost-reasons.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readdirSync, readFileSync } from 'node:fs'
import { React, renderToStaticMarkup } from './jsx-render.mjs'
import * as reasons from '../web/app/imports/api/common/selfhost-reasons.mjs'
import { MOVE_LABEL, MOVED_LABEL } from '../web/app/imports/api/common/selfhost-options.mjs'

const {
  ALLOWANCE, ALREADY_FREE, CLOUD_ADDS, DO_MORE_ARIA, DO_MORE_LABEL, HINTS, INCLUDED, LEAD_REASONS, MORE_HERE, PATH_CLOUD, PATH_HERE, REASON_IDS,
  SITE_URL, dismissHint, doMoreOn, headerEntry, headerLabel, headerOpens, hintKey, hintShows, reasonsOffer, shownWords,
} = reasons
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
// A self-hosted install as it ships (no switch: Do more on), and one with Do more switched off.
const selfHostDefault = { public: { env: 'selfhost', edition: 'self-host', baseUrl: 'https://boards.acme.test' } }
const selfHost = selfHostDefault
const selfHostOff = { public: { ...selfHostDefault.public, selfhostDoMore: false } }
const cloud = { public: { edition: 'cloud' } }
// What the sheet's own words never say (owner, 2026-12-16: Upgrade this server and Slatebox Business may
// be named now; the payment step shows Stripe's amount, never these lines).
const NOT_SAID = /trial|licen[cs]e|unlock|enterprise features|\bPro\b|(?<!Slatebox )Business|\$\s?\d|price|pay(ment)?s?\b|paid|stripe|plans\/|per month|per seat|credit|billing|subscri|meter/i
const memory = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m } }
const { default: HeaderMoveEntry } = await import('../web/app/imports/ui/components/selfhost/HeaderMoveEntry.jsx')
const renderEntry = (settings, status = null, phone = false) => renderToStaticMarkup(React.createElement(HeaderMoveEntry, { entry: headerEntry({ settings, status }), phone, onClick() {} }))
const SITE_PATH = /enterprise\/more/
const words = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
const moved = [{ move: { state: 'moved' } }, { movedSaved: { url: 'https://app.slatebox.com/' } }]

// ------------------------------------------------------------------ on by default; the switch off

test('on by default: only an exact false switches Do more off', () => {
  assert.equal(doMoreOn(selfHostDefault), true)
  assert.equal(doMoreOn(undefined), true)
  assert.equal(doMoreOn({}), true)
  for (const value of [true, 'false', 0, 'off', 'no', null]) assert.equal(doMoreOn({ public: { selfhostDoMore: value } }), true, String(value))
  assert.equal(doMoreOn(selfHostOff), false)
  // On by default for an administrator, and the header says Do more, with no setting at all.
  assert.equal(reasonsOffer({ settings: selfHostDefault, signedIn: true, serverAdmin: true }), true)
  assert.equal(headerEntry({ settings: selfHostDefault, status: null }).opens, 'sheet')
  // No settings file the app or the self-host image ships sets the switch (so every install gets the default).
  const shipped = ['web/app/settings.example.json', 'self-host/init.mjs', 'self-host/rootfs/opt/slatebox/lib/configure.mjs', 'self-host/compose.yaml', 'scripts/selfhost-options-e2e.mjs']
  for (const path of shipped) assert.doesNotMatch(read(path), /selfhostDoMore/, path)
})

test('switch off: the header is Move to Cloud as before (On Slatebox Cloud after a move), opening the move panel itself', () => {
  const entry = headerEntry({ settings: selfHostOff, status: null })
  assert.deepEqual(entry, { label: MOVE_LABEL, aria: MOVE_LABEL, icon: 'upload', opens: 'panel' })
  assert.equal(headerEntry({ settings: selfHostOff, status: { move: { state: 'review' } } }).label, MOVE_LABEL)
  for (const status of moved) assert.deepEqual(headerEntry({ settings: selfHostOff, status }), { label: MOVED_LABEL, aria: MOVED_LABEL, icon: 'upload', opens: 'panel' })
  // Rendered: the old button, by its words, with the cloud-upload icon; on a phone, an icon named Move to Cloud.
  const desk = renderEntry(selfHostOff)
  assert.match(desk, /data-testid="header-move-to-cloud"/)
  assert.match(desk, /data-opens="panel"/)
  assert.match(words(desk), /Move to Cloud/)
  assert.doesNotMatch(words(desk), /Do more/)
  assert.doesNotMatch(desk, /aria-label=/, 'named by its visible words, as before')
  assert.match(desk, /data-testid="CloudUploadOutlinedIcon"/)
  const phone = renderEntry(selfHostOff, null, true)
  assert.match(phone, /aria-label="Move to Cloud"/)
  assert.match(phone, /data-testid="CloudUploadOutlinedIcon"/)
  for (const status of moved) assert.match(words(renderEntry(selfHostOff, status)), /On Slatebox Cloud/)
  // The button draws the move panel itself when the switch is off (not the sheet's host).
  const button = read('web/app/imports/ui/components/selfhost/MoveToCloudButton.jsx')
  assert.match(button, /cloudMoveOffer\(/)
  assert.match(button, /headerEntry\(\{ settings: Meteor\.settings, status \}\)/)
  assert.match(button, /if \(entry\.opens === 'panel'\) setOpen\(true\)/)
  assert.match(button, /open && entry\.opens === 'panel' && \([\s\S]*<MoveToCloudPanel open=\{open\}/)
})

test('switch off: no sheet, no hint, and no self-host surface links to slatebox.com/enterprise/more/', () => {
  const admin = { settings: selfHostOff, signedIn: true, serverAdmin: true }
  assert.equal(reasonsOffer(admin), false, 'not even for the administrator')
  for (const reason of Object.keys(HINTS)) assert.equal(hintShows({ ...admin, userId: 'u_admin', reason, storage: memory() }), false, reason)
  // The host (the only place the sheet is drawn) and the hints are gated on reasonsOffer, which needs the switch.
  const host = read('web/app/imports/ui/components/selfhost/ReasonsSheetHost.jsx')
  assert.match(host, /const shown = reasonsOffer\(/)
  assert.match(host, /if \(!shown \|\| !open\) return null/)
  assert.doesNotMatch(host, /cloudMoveOffer/)
  assert.match(read('web/app/imports/ui/components/selfhost/ReasonHint.jsx'), /const shows = !gone && hintShows\(/)
  // The header, either way it can be drawn, never carries the link.
  for (const status of [null, ...moved]) for (const phone of [false, true]) assert.doesNotMatch(renderEntry(selfHostOff, status, phone), SITE_PATH)
  // Only the sheet links there: the module's SITE_URL, used by ReasonsSheet.jsx, which only the gated host imports.
  const ui = (dir) => readdirSync(new URL(`../${dir}`, import.meta.url), { recursive: true }).filter((f) => /\.(m?js|jsx)$/.test(f)).map((f) => `${dir}/${f}`)
  const files = [...ui('web/app/imports'), ...ui('web/app/client'), ...ui('enterprise/client')]
  const linking = files.filter((f) => SITE_PATH.test(read(f)) || /\bSITE_URL\b/.test(read(f)))
  assert.deepEqual(linking.sort(), ['web/app/imports/api/common/selfhost-reasons.mjs', 'web/app/imports/ui/components/selfhost/ReasonsSheet.jsx'])
  const importers = files.filter((f) => /from '\.\/ReasonsSheet'|import\('\.\/ReasonsSheet'\)|selfhost\/ReasonsSheet'/.test(read(f)))
  assert.deepEqual(importers, ['web/app/imports/ui/components/selfhost/ReasonsSheetHost.jsx'])
})

// ------------------------------------------------------------------ the switch on (the default)

test('who sees Do more: this server\'s administrator only; never on Cloud, signed out, or for a member', () => {
  for (const serverAdmin of [true, false, null]) assert.equal(reasonsOffer({ settings: cloud, signedIn: true, serverAdmin }), false, 'Cloud never')
  assert.equal(reasonsOffer({ settings: selfHost, signedIn: false, serverAdmin: true }), false, 'signed out or a guest')
  assert.equal(reasonsOffer({ settings: selfHost, signedIn: true, serverAdmin: null }), false, 'not before the server answers')
  assert.equal(reasonsOffer({ settings: selfHost, signedIn: true, serverAdmin: false }), false, 'a member')
  assert.equal(reasonsOffer({ settings: selfHost, signedIn: true, serverAdmin: true }), true)
  assert.equal(reasonsOffer({ settings: {}, signedIn: true, serverAdmin: true }), true, 'no edition is self-host')
  assert.equal(reasonsOffer({ settings: selfHostOff, signedIn: true, serverAdmin: true }), false, 'the switch off')
})

test('the header says Do more, and On Slatebox Cloud after a move (which opens the move panel itself)', () => {
  assert.equal(DO_MORE_LABEL, 'Do more')
  assert.ok(DO_MORE_ARIA.startsWith(DO_MORE_LABEL), 'the accessible name holds the visible words')
  assert.equal(headerLabel(null), 'Do more')
  assert.equal(headerOpens(null), 'sheet')
  assert.equal(headerLabel({ move: { state: 'review' } }), 'Do more')
  for (const moved of [{ move: { state: 'moved' } }, { movedSaved: { url: 'https://app.slatebox.com/' } }]) {
    assert.equal(headerLabel(moved), MOVED_LABEL)
    assert.equal(headerOpens(moved), 'move')
  }
  assert.deepEqual(headerEntry({ settings: selfHost, status: null }), { label: 'Do more', aria: DO_MORE_ARIA, icon: 'rocket', opens: 'sheet' })
  for (const status of moved) assert.deepEqual(headerEntry({ settings: selfHost, status }), { label: MOVED_LABEL, aria: MOVED_LABEL, icon: 'cloud-done', opens: 'move' })
  const desk = renderEntry(selfHost)
  assert.match(desk, /data-opens="sheet"/)
  assert.match(words(desk), /Do more/)
  assert.match(desk, new RegExp(`aria-label="${DO_MORE_ARIA}"`))
  assert.match(desk, /data-testid="RocketLaunchOutlinedIcon"/)
  assert.match(renderEntry(selfHost, null, true), new RegExp(`aria-label="${DO_MORE_ARIA}"`))
  const button = read('web/app/imports/ui/components/selfhost/MoveToCloudButton.jsx')
  assert.match(button, /cloudMoveOffer/)
  assert.match(button, /headerEntry\(/)
  assert.match(button, /openReasonsSheet\(null\)/)
  assert.match(button, /openMovePanel\(\)/)
  // The sheet and the move panel live in one host, mounted outside the header: the canvas has its own
  // toolbar (no Do more), and a hint beside signed-off versions there must still open the sheet.
  const host = read('web/app/imports/ui/components/selfhost/ReasonsSheetHost.jsx')
  assert.match(host, /reasonsOffer/)
  assert.match(host, /onReasonsSheetRequest\(setOpen\)/)
  assert.match(host, /<ReasonsSheet open /)
  assert.match(host, /<MoveToCloudPanel open /)
  const main = read('web/app/imports/ui/Main.jsx')
  assert.match(main, /\{signedIn && <MoveToCloudButton \/>\}/)
  const ternary = main.indexOf('{isOnCanvas ? <CanvasToolbar')
  const appBarEnd = main.indexOf('</AppBar>', ternary)
  const hostAt = main.indexOf('{signedIn && <ReasonsSheetHost />}')
  assert.ok(ternary > 0 && appBarEnd > ternary && hostAt > appBarEnd, 'the host is mounted after the header, outside the canvas/toolbar choice')
})

test('two paths: one offer (what it includes, what is already free), then what Cloud adds', () => {
  assert.deepEqual(LEAD_REASONS.map((r) => r.id), ['audit', 'meetings', 'workforce'])
  assert.deepEqual(LEAD_REASONS.map((r) => r.title), ['Audit-ready architecture, on autopilot', 'Every meeting becomes a living plan', 'Your own agent workforce'])
  // What the payment adds, and only that: the lead reasons are free here (liveAccess 'self-host'), so
  // they are listed as already free, never as what the upgrade buys.
  assert.deepEqual(INCLUDED.map((r) => r.id), ['allowance', 'connectapps'], 'only what the license turns on')
  for (const r of LEAD_REASONS) assert.ok(!INCLUDED.includes(r), `${r.id}: free here, not sold`)
  for (const r of INCLUDED) assert.doesNotMatch(`${r.title} ${r.proof}`, /\b(call|calls|speech|Live)\b/, `${r.id}: no call or speech allowance is claimed (Cloud listening has no socket)`)
  assert.equal(ALLOWANCE.see.to, '/admin/cloud-connect')
  assert.deepEqual(MORE_HERE.map((r) => r.id), ['sso', 'agents', 'github', 'integrations'], 'single sign-on, SCIM and the activity log stay free here')
  assert.ok(CLOUD_ADDS.length >= 3)
  assert.equal(new Set(REASON_IDS).size, REASON_IDS.length, 'ids are unique (a hint focuses one)')
  for (const r of [...INCLUDED, ...LEAD_REASONS, ...MORE_HERE, ...CLOUD_ADDS]) {
    assert.ok(r.icon && r.title && r.proof, r.id)
    assert.ok(r.title.length <= 48, `${r.id}: a one-line headline`)
    assert.ok(r.proof.length <= 180, `${r.id}: a two-line proof`)
    assert.ok(Object.isFrozen(r), r.id)
  }
  // Path 1 is what this server can switch on today, so each reason keeps how it works (shown after the upgrade).
  for (const r of [...INCLUDED, ...LEAD_REASONS, ...MORE_HERE]) {
    assert.ok(r.see?.label && (r.see.href || r.see.to), `${r.id}: has a how-it-works link`)
    if (r.see.to) assert.match(r.see.to, /^\/(admin|integrations)/, r.id)
    if (r.see.href) assert.match(r.see.href, /^https:\/\/(docs\.)?slatebox\.com\//, r.id)
  }
  // Path 2 adds only what this server lacks: nothing in it repeats a path 1 card.
  const here = new Set([...INCLUDED, ...LEAD_REASONS, ...MORE_HERE].map((r) => r.title))
  for (const r of CLOUD_ADDS) assert.ok(!here.has(r.title), r.id)
  assert.match(PATH_CLOUD.lead, /Everything above, plus/)
  assert.equal(PATH_HERE.action, 'Upgrade this server')
  assert.equal(PATH_CLOUD.action, 'Move your team')
  assert.match(PATH_HERE.lead, /^One upgrade for everyone on this server\./)
  assert.equal(SITE_URL, 'https://slatebox.com/enterprise/more/')
})

test('truthful and plain: no price or payment, no upgrade or unlock, "agent" not "AI", US spelling, nothing unbuilt', () => {
  const words = shownWords()
  assert.ok(words.length > 30)
  for (const w of words) {
    assert.doesNotMatch(w, NOT_SAID, w)
    assert.doesNotMatch(w, /\bAI\b/, w)
    assert.doesNotMatch(w, /colour|organis|licence|behaviour|favourite|cancelled/i, w)
    assert.doesNotMatch(w, /\b(?!SCIM\b|SAML\b|LDAP\b)[A-Z]{4,}\b/, w) // no all-caps placeholder tokens (acronyms aside)
  }
  // Not claimed (facts, 2026-11-30): sending to Vanta on a self-hosted server needs the admin to become a
  // Vanta integration partner and register an app (docs/integrations.md), so no card says it comes ready;
  // there is no priority support offer, and nothing connects a self-hosted server to Cloud's services.
  for (const w of words) assert.doesNotMatch(w, /vanta|drata|sprinto|priority support|support plan|always-on runner/i, w)
  // What path 1 says is free here is free here (the same list Move to Cloud says once).
  assert.match(ALREADY_FREE, /^Already yours here, free: /)
  assert.match(ALREADY_FREE, /slatebox\.com/)
})

test('the hints: admin only, never on Cloud, dismissed for good per administrator and per reason', () => {
  // Only where a hint says something new: none on Admin › Recipes, which already shows what it would say.
  assert.deepEqual(Object.keys(HINTS).sort(), ['audit', 'meetings'])
  const storage = memory()
  const admin = { settings: selfHost, signedIn: true, serverAdmin: true, userId: 'u_admin', storage }
  for (const reason of Object.keys(HINTS)) assert.equal(hintShows({ ...admin, reason }), true, reason)
  assert.equal(hintShows({ ...admin, reason: 'nope' }), false, 'an unknown reason shows nothing')
  assert.equal(hintShows({ ...admin, userId: null, reason: 'audit' }), false)
  assert.equal(hintShows({ ...admin, serverAdmin: false, reason: 'audit' }), false, 'a member')
  assert.equal(hintShows({ ...admin, settings: cloud, reason: 'audit' }), false, 'Cloud')
  dismissHint({ userId: 'u_admin', reason: 'audit', storage })
  assert.equal(storage.m.get(hintKey('u_admin', 'audit')), 'dismissed')
  assert.equal(hintShows({ ...admin, reason: 'audit' }), false, 'dismissed stays dismissed')
  assert.equal(hintShows({ ...admin, reason: 'meetings' }), true, 'other reasons still show')
  assert.equal(hintShows({ ...admin, userId: 'u_other_admin', reason: 'audit' }), true, 'another administrator still sees it')
  // Storage refused (private browsing): the hint shows, and dismissing does not throw.
  const refusing = { getItem() { throw Error('denied') }, setItem() { throw Error('denied') } }
  assert.equal(hintShows({ ...admin, storage: refusing, reason: 'audit' }), true)
  assert.doesNotThrow(() => dismissHint({ userId: 'u_admin', reason: 'audit', storage: refusing }))
  // Wired where each reason comes up.
  const admin_ = read('web/app/imports/ui/pages/AdminTools.jsx')
  assert.match(admin_, /id="recipes"[\s\S]*name="admin.recipes"/)
  assert.doesNotMatch(admin_, /<ReasonHint reason="workforce"/)
  assert.match(admin_, /id="live"[\s\S]*<ReasonHint reason="meetings"[\s\S]*name="admin.live"/)
  assert.match(read('web/app/imports/ui/components/slate/SignedOffVersions.jsx'), /list\.length > 0 && <ReasonHint reason="audit"/)
  const hint = read('web/app/imports/ui/components/selfhost/ReasonHint.jsx')
  assert.match(hint, /hintShows\(/)
  assert.match(hint, /dismissHint\(/)
  assert.match(hint, /openReasonsSheet\(reason\)/)
})

// ------------------------------------------------------------------ rendered

const { ReasonsSheetBody } = await import('../web/app/imports/ui/components/selfhost/ReasonsSheet.jsx')
const render = (props = {}) => renderToStaticMarkup(React.createElement(ReasonsSheetBody, { onMove() {}, onNavigate() {}, onClose() {}, ...props }))
const text = (html) => html.replace(/<style[^>]*>[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&#x27;|&#39;/g, '\'').replace(/&amp;/g, '&').replace(/\s+/g, ' ')
const count = (html, pattern) => (html.match(pattern) || []).length

test('rendered: one offer with one button, compact lists and no per-card links; Move your team; slatebox.com as a plain link', () => {
  const html = render({ onUpgrade() {} })
  const words = text(html)
  assert.ok(html.indexOf('data-testid="path-here"') < html.indexOf('data-testid="path-cloud"'), 'path 1 first')
  // What the upgrade adds, then what is already free: the owner's three lead reasons first, then chips.
  const order = [...INCLUDED, ...LEAD_REASONS].map((r) => html.indexOf(`data-testid="reason-${r.id}"`))
  assert.deepEqual([...order].sort((a, b) => a - b), order, 'the owner\'s order')
  assert.ok(order.every((at) => at > 0))
  assert.equal(count(html, /data-size="row"/g), INCLUDED.length)
  assert.equal(count(html, /data-size="lead"/g), LEAD_REASONS.length)
  const free = html.indexOf('Already free here')
  assert.ok(LEAD_REASONS.every((r) => html.indexOf(`data-testid="reason-${r.id}"`) > free), 'the lead reasons sit under Already free here')
  assert.ok(INCLUDED.every((r) => html.indexOf(`data-testid="reason-${r.id}"`) < free), 'only what the upgrade adds sits under Included')
  assert.equal(count(html, /data-size="chip"/g), MORE_HERE.length, 'everything free here, no Show all')
  assert.equal(count(html, /data-size="small"/g), CLOUD_ADDS.length)
  assert.ok(!html.includes('reasons-show-all'))
  // No per-card links in the paid path: the setup links come after the upgrade.
  assert.equal(count(html, /data-testid="reason-see"/g), 0)
  // ONE call to action: Upgrade this server is the only contained button.
  assert.equal(count(html, /class="[^"]*\bMuiButton-contained\b/g), 1, 'one contained button')
  assert.match(html, /data-testid="upgrade-server"/)
  assert.match(words, /Upgrade this server/)
  assert.match(html, /data-testid="sheet-move"/)
  assert.match(words, /Move your team/)
  assert.match(html, /data-testid="reasons-site"[^>]*href="https:\/\/slatebox\.com\/enterprise\/more\/"|href="https:\/\/slatebox\.com\/enterprise\/more\/"[^>]*data-testid="reasons-site"/)
  assert.doesNotMatch(html, /data-testid="reasons-site"[^>]*MuiButton|MuiButton[^>]*data-testid="reasons-site"/, 'a plain link, not a second button')
  assert.match(words, /Already yours here, free:/)
  assert.match(words, /Already free here/)
  assert.match(html, /aria-label="Close"/)
  assert.doesNotMatch(words, NOT_SAID)
  assert.doesNotMatch(words, /\bAI\b/)
  assert.equal(count(html, /data-focused="true"/g), 0)
})

test('rendered: the payment opens in place of the button; once upgraded, How each one works shows the setup links', () => {
  const paying = render({ onUpgrade() {}, checkout: React.createElement('div', { 'data-testid': 'the-checkout' }) })
  assert.match(paying, /data-testid="the-checkout"/)
  assert.ok(!paying.includes('data-testid="upgrade-server"'), 'the button gives way to the payment')
  const done = render({ onUpgrade() {}, plan: { active: true, seats: 7 } })
  assert.match(done, /data-testid="here-upgraded"/)
  assert.match(done, /data-upgraded="true"/)
  assert.ok(!done.includes('data-testid="upgrade-server"'))
  assert.equal(count(done, /data-testid="reason-see"/g), [...INCLUDED, ...LEAD_REASONS, ...MORE_HERE].filter((r) => r.see).length)
  assert.match(done, /href="\/admin#live"/)
  assert.match(done, /href="https:\/\/slatebox\.com\/recipes\/architecture-diagram-from-code\/" target="_blank"/)
  assert.match(text(done), /How each one works/)
  // No onUpgrade (the upgrade is switched off): no button, no payment.
  assert.ok(!render().includes('data-testid="upgrade-server"'))
  assert.equal(count(render(), /class="[^"]*\bMuiButton-contained\b/g), 0)
})

test('rendered: a hint\'s focus marks its line or chip', () => {
  const meetings = render({ focus: 'meetings' })
  assert.match(meetings, /data-testid="reason-meetings" data-size="lead" data-focused="true"/)
  assert.equal(count(meetings, /data-focused="true"/g), 1)
  assert.match(text(meetings), /On a Slatebox Cloud plan, Live needs no speech or model keys\./)
  const last = MORE_HERE.at(-1).id
  assert.match(render({ focus: last }), new RegExp(`data-testid="reason-${last}" data-size="chip" data-focused="true"`))
  // Without a move handler (nothing to move), there is no Move your team button.
  assert.ok(!renderToStaticMarkup(React.createElement(ReasonsSheetBody, {})).includes('sheet-move'))
})

test('the host: Upgrade this server pays in the sheet, Move your team opens the move with its payment first', () => {
  const host = read('web/app/imports/ui/components/selfhost/ReasonsSheetHost.jsx')
  assert.match(host, /^const UpgradeCheckout = lazyInside\(\(\) => import\('\.\/UpgradeCheckout'\)\)$/m)
  assert.match(host, /<UpgradeCheckout kind="server"/)
  assert.match(host, /onMove=\{\(\) => setOpen\(\{ move: true, pay: true \}\)\}/)
  assert.match(host, /<MoveToCloudPanel open [\s\S]*?pay=\{Boolean\(open\.pay\)\}/)
  const panel = read('web/app/imports/ui/components/selfhost/MoveToCloudPanel.jsx')
  assert.match(panel, /const needsPay = Boolean\(upgrade\) && !upgrade\.movePaid && !paidNow/)
  assert.match(panel, /<UpgradeCheckout kind="move"[\s\S]*onPaid=\{\(\) => \{ setPaidNow\(true\); setPaying\(false\); refreshSelfhostStatus\(\); start\(\) \}\}/)
  // "Free to move" only where the upgrade is switched off (no payment there)
  assert.match(panel, /needsPay \? `\$\{UPGRADE_WORDS\.moveFirst\} ` : upgrade \? '' : 'Free to move\. '/)
})

// ------------------------------------------------------------------ the claims, tied to the code

test('the claims match the code: Live and single sign-on are on here; on Cloud Live needs a plan, and the copy says so', async () => {
  await import('./enterprise-resolve.mjs')
  const { liveAccess } = await import('../enterprise/server/live/entitlement.mjs')
  const { teamSecurityOn } = await import('../web/app/imports/api/common/team-security.mjs')
  const user = { _id: 'ana', emails: [{ address: 'ana@example.com', verified: true }] }
  // Path 1: Live (the meetings card) and single sign-on, SCIM and the activity log (sso, workforce) are on here.
  assert.deepEqual(liveAccess({ settings: selfHost, user }), { on: true, plan: 'self-host', pool: null })
  assert.equal(teamSecurityOn({ settings: selfHost, org: null }), true)
  // Path 2: on Slatebox Cloud a free account has neither, so every Cloud line about Live, the agent or
  // calls says "on a Slatebox Cloud plan" (no price: that is on slatebox.com).
  assert.equal(liveAccess({ settings: cloud, user }).code, 'needs-plan')
  assert.equal(teamSecurityOn({ settings: cloud, org: null }), false)
  const planned = [...CLOUD_ADDS.filter((r) => /\b(Live|agent|huddle|call)/i.test(`${r.title} ${r.proof}`)), ...LEAD_REASONS.filter((r) => r.cloud).map((r) => ({ id: r.id, proof: r.cloud, plan: true })), ...Object.entries(HINTS).filter(([, h]) => /Slatebox Cloud/.test(h.text)).map(([id, h]) => ({ id, proof: h.text, plan: true }))]
  assert.ok(planned.length >= 3)
  for (const r of planned) {
    assert.equal(r.plan, true, `${r.id}: marked as needing a Cloud plan`)
    assert.match(r.proof, /on a Slatebox Cloud plan/i, `${r.id}: says it comes with a Slatebox Cloud plan`)
  }
  for (const w of shownWords()) assert.doesNotMatch(w, /nothing to sign up for|ready from the start/i, w)
  // Linear and Slack on a self-hosted server need the admin's own apps (docs/integrations.md), so the card says so.
  const meetings = LEAD_REASONS.find((r) => r.id === 'meetings')
  assert.match(meetings.proof, /Linear and Slack once you add those apps/)
})
