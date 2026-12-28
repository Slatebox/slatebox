// The deck player on a phone (fun audit 2026-12-14 P1-3, P2-1 to P2-4): how its steps are counted and stepped, the swipe
// across the stage, the one growth chip from step 3, a cover that lights its title group, and the head of
// /library/<slug>/play, the link people copy from the address bar while a deck plays.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { test } from 'node:test'
import { cameraFor } from 'slateboxjs'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { SWIPE, SWIPE_HELD, stepOf, swipeMove, viewAfter } from '../web/app/imports/ui/components/presentations/presentationSteps.mjs'
import { litOnScreen, repeatsStep, stepForScreen, stepTarget } from '../web/app/imports/ui/components/presentations/presentationCamera.mjs'
import { STYLES, playableDeck, wearStyle } from '../web/app/imports/ui/components/presentations/presentationBake.mjs'
import { slateNoteBoxes } from '../web/app/imports/ui/components/presentations/presentationDim.mjs'
import { PHONE_ASK_FROM, phoneAskShown } from '../web/app/imports/ui/components/presentations/presenterBar.mjs'
import { CATALOG_DECKS } from '../web/app/imports/api/common/library-decks/index.mjs'
import { catalogDeckContent } from '../web/app/server/library/catalog-decks.mjs'
import { libraryItemHead, libraryPlayHead } from '../web/app/server/library/item-meta.mjs'

const app = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
const PHONE = { w: 390, h: 844 }
const step = (id, extra = {}) => ({ id, box: { x: Number(id.slice(1)) * 100, y: 0, width: 90, height: 90 }, lit: [id], narrative: id, ...extra })

test('a live deck counts its title card as the cover: the whole slate before it (-1) is the same step 0', () => {
  const deck = [step('s0'), step('s1'), step('s2'), step('s3')]
  assert.deepEqual(stepOf(-1, deck, { live: true }), { step: 0, total: 3, start: 0 })
  assert.deepEqual(stepOf(0, deck, { live: true }), { step: 0, total: 3, start: 0 })
  assert.equal(stepOf(1, deck, { live: true }).step, 1)
  // before: "0 / 4" on the cover and "1 / 4" on the same picture one press later
  assert.deepEqual(stepOf(-1, deck), { step: 0, total: 4, start: -1 })
})

test('Next and Previous: the cover, the first step, the last; never the same picture twice in a row', () => {
  const same = (a, b) => repeatsStep(a, b, PHONE)
  const deck = [step('s0'), step('s1'), step('s2'), step('s3')]
  // a live deck: from the cover (-1, its title card) Next goes to step 1, never to step 0 (the cover again)
  assert.equal(viewAfter(-1, 'next', deck, { live: true, same }), 1)
  assert.equal(viewAfter(1, 'prev', deck, { live: true, same }), 0)
  assert.equal(viewAfter(0, 'prev', deck, { live: true, same }), null, 'nothing before the cover')
  assert.equal(viewAfter(-1, 'prev', deck, { live: true, same }), null)
  assert.equal(viewAfter(3, 'next', deck, { live: true, same }), null, 'no wrap-around from the last step')
  // an SVG deck that starts on the whole slate (-1): Previous on the first step goes back to it
  const svg = [{ nodeIds: ['a'] }, { nodeIds: ['b'] }, { nodeIds: ['c'] }]
  assert.equal(viewAfter(0, 'prev', svg), -1)
  assert.equal(viewAfter(-1, 'next', svg), 0)
  assert.equal(viewAfter(-1, 'prev', svg), null)
  // a step that repeats the one on screen (the same frame, lit, words) is skipped either way
  const twice = [step('s0'), step('s1'), { ...step('s1'), id: 'again' }, step('s3')]
  assert.equal(viewAfter(1, 'next', twice, { live: true, same }), 3)
  assert.equal(viewAfter(3, 'prev', twice, { live: true, same }), 2)
  assert.equal(viewAfter(2, 'prev', twice, { live: true, same }), 0)
  // a held frame that reveals something is a step of its own
  const reveal = [step('s0'), step('s1'), { ...step('s1'), lit: ['s1', 'answer'], move: 'hold' }]
  assert.equal(viewAfter(1, 'next', reveal, { live: true, same }), 2)
  // a last step that repeats the one before it is still reached: Next never stalls short of the end (and its Restart)
  const tail = [step('s0'), step('s1'), { ...step('s1'), id: 'again' }]
  assert.equal(viewAfter(1, 'next', tail, { live: true, same }), 2)
  assert.equal(viewAfter(2, 'next', tail, { live: true, same }), null)
})

test('a swipe: more than 60px across and less than 40px up or down; never one that starts on a board', () => {
  assert.deepEqual(SWIPE, { dx: 60, dy: 40 })
  assert.equal(swipeMove({ x: 300, y: 400 }, { x: 200, y: 420 }), 'next')
  assert.equal(swipeMove({ x: 100, y: 400 }, { x: 200, y: 380 }), 'prev')
  assert.equal(swipeMove({ x: 300, y: 400 }, { x: 240, y: 400 }), null, '60px is not enough')
  assert.equal(swipeMove({ x: 300, y: 400 }, { x: 100, y: 440 }), null, '40px down is a scroll')
  assert.equal(swipeMove({ x: 300, y: 400 }, { x: 100, y: 400 }, { startedOnBoard: true }), null)
  for (const part of ['[data-governed]', '[data-board-link]', '[data-board-scope]', 'foreignObject', 'textarea']) assert.ok(SWIPE_HELD.includes(part), part)
})

test('on a phone the deck\'s asks are one chip, shown from step 3 or at the end', () => {
  assert.equal(PHONE_ASK_FROM, 3)
  for (const at of [0, 1, 2]) assert.equal(phoneAskShown({ step: at, total: 12 }), false, `step ${at}`)
  assert.equal(phoneAskShown({ step: 3, total: 12 }), true)
  assert.equal(phoneAskShown({ step: 2, total: 2 }), true, 'a short deck shows it at its end')
  // the player: one chip (MadeWithSlatebox one) on a phone, its Create your own link folded into it
  const player = app('imports/ui/components/PresentPublishedSlate.jsx')
  assert.match(player, /const askShown = !phone \|\| phoneAskShown\(stepOf\(curPresentation\.currentView, curPresentation\.viewpoints, \{ live: Boolean\(published\?\.styled\) \}\)\)/)
  const base = app('imports/ui/components/presentations/BasePresent.jsx')
  assert.match(base, /\{!isEditable && !isMobile && !phone && \(/, 'no Create your own link in a phone\'s bar')
})

test('a cover on a phone lights its title group: the rest of the board around it is dimmed, never a speck of everything lit', () => {
  const zt = CATALOG_DECKS.find((entry) => entry.slug === 'zero-trust-explained')
  // told flat, as where 3D is off (it is on unless a server says no; the deck told in 3D is below)
  const content = catalogDeckContent({ ...zt, build: (apply) => zt.build(apply, false) }, applyPlanToJSON)
  const { boxes } = slateNoteBoxes(JSON.parse(content.deck.slateJSON).nodes)
  const cover = content.deck.deck.steps[0]
  assert.equal(cover.lit, 'all')
  const lit = litOnScreen(cover, PHONE, boxes, { inset: 56 }).lit
  assert.ok(lit.includes('t-title') && lit.includes('t-sub'), 'the title and its line are lit')
  for (const id of ['moat', 'wall-trusted', 'q-text', 'ck-pep']) assert.ok(!lit.includes(id), `${id} is dimmed on the cover`)
  // a wide screen lights the overview as the deck wrote it
  assert.equal(litOnScreen(cover, { w: 1440, h: 900 }, boxes), cover)
  // told in 3D: its own words are lit, and no other words that the step does not hide
  const risen = catalogDeckContent({ ...zt, build: (apply) => zt.build(apply, true) }, applyPlanToJSON), nodes = JSON.parse(risen.deck.slateJSON).nodes, first = risen.deck.deck.steps[0]
  const { boxes: placed } = slateNoteBoxes(nodes), away = new Set([...first.hide, ...first.own])
  // (its words stand over the drawing on a phone, where the player puts them)
  for (const [id, at] of Object.entries(first.phone.place)) Object.assign(placed.get(id), at)
  const on = litOnScreen(first, PHONE, placed, { inset: 56 }).lit
  assert.ok(first.own.length && first.own.every((id) => on.includes(id)), 'its line and its title are lit')
  assert.deepEqual(nodes.filter(({ options: { id, text } }) => on.includes(id) && !away.has(id) && String(text ?? '').trim()).map(({ options }) => options.id), [])
})

/** How much of `box` the player's camera has on the screen at a step, 0 to 1 (its turn left out). */
function shareSeen(at, box, boxes, screen) {
  const target = stepTarget(stepForScreen(at, screen, { boxes })), cam = cameraFor(target.bbox, screen, target)
  const part = (from, size, middle, across, down = 0) => { const start = (from - middle) * cam.scale + across / 2 + down, long = size * cam.scale; return Math.max(0, Math.min(across, start + long) - Math.max(0, start)) / long }
  return part(box.x, box.width, cam.cx, screen.w) * part(box.y, box.height, cam.cy, screen.h, cam.dy || 0)
}

test('a style that fills the screen with its opening and its end: held upright, the title and "Open the slate" are on it all the same', () => {
  const words = ['Launch plan', 'Write the landing page text', 'Film a short demo video', 'Ask ten customers to try it', 'Fix the sign up form', 'Set the price for teams', 'Send the first newsletter', 'Look at the numbers weekly']
  let buttons = 0
  for (const style of Object.keys(STYLES)) for (const count of [4, 8]) for (const across of [4, 2]) {
    const nodes = words.slice(0, count).map((text, i) => ({ options: { id: `n${i}`, text, fontSize: i ? 14 : 30, xPos: 100 + (i % across) * 260, yPos: 300 + Math.floor(i / across) * 170, width: 220, height: 110 }, relationships: { associations: [] } }))
    const { slate, deck } = wearStyle(JSON.stringify({ options: { id: 's' }, nodes }), style, {}), all = (typeof slate === 'string' ? JSON.parse(slate) : slate).nodes
    const { boxes } = slateNoteBoxes(all)
    for (const at of deck.steps.filter((one) => one.camera?.cover)) {
      // a wide screen is filled as before, by the very same step
      assert.equal(stepForScreen(at, { w: 1440, h: 900 }, { boxes }), at)
      // so is a frame that is no wider than the screen: filling it cuts nothing off at the sides
      const upright = { ...at, box: { x: 0, y: 0, width: 200, height: 400 } }
      assert.equal(stepForScreen(upright, { w: 768, h: 1024 }, { boxes }), upright)
      const own = all.filter(({ options: o }) => at.own.includes(o.id) && String(o.text ?? '').trim())
      buttons += own.filter(({ options: o }) => /^Open the slate/.test(o.text)).length
      for (const screen of [PHONE, { w: 360, h: 740 }, { w: 768, h: 1024 }]) for (const { options: o } of own) {
        const seen = shareSeen(at, boxes.get(o.id), boxes, screen)
        assert.ok(seen > 0.99, `${style}, ${count} notes, ${across} across, ${at.layout} at ${screen.w}: ${Math.round(seen * 100)}% of "${o.text}"`)
      }
    }
  }
  assert.ok(buttons > 0, 'a style ends on a full screen with its button')
})

test('/library/<slug>/play names its item: the deck\'s title, words and share picture, canonical to the item page', () => {
  const APP = 'https://app.slatebox.com'
  const SITE = 'https://slatebox.com'
  const deck = { slug: 'zero-trust-explained', kind: 'presentation', origin: 'builtin', status: 'published', title: 'Zero trust, explained', summary: 'Never trust the network.', publishedVersion: 3, listing: { visibility: 'public', catalog: 'listed', indexable: true } }
  const head = libraryPlayHead(deck, { appOrigin: APP, siteOrigin: SITE, siteSlugs: new Set() })
  assert.match(head, /<meta property="og:title" content="Zero trust, explained · Presentation · Slatebox library"/)
  assert.match(head, /<meta property="og:description" content="Never trust the network\."/)
  assert.match(head, /<meta property="og:image" content="https:\/\/app\.slatebox\.com\/library\/zero-trust-explained\/og\.png\?v=3"/)
  assert.match(head, /<link rel="canonical" href="https:\/\/app\.slatebox\.com\/library\/zero-trust-explained">/, 'the item page is the one to index')
  assert.doesNotMatch(head, /application\/ld\+json/, 'no JSON-LD of its own')
  // the site's gallery page once the site has built it: the same canonical as the item page's
  const built = libraryPlayHead(deck, { appOrigin: APP, siteOrigin: SITE, siteSlugs: new Set(['zero-trust-explained']) })
  assert.match(built, /<link rel="canonical" href="https:\/\/slatebox\.com\/gallery\/zero-trust-explained\/">/)
  assert.match(libraryItemHead(deck, { appOrigin: APP, siteOrigin: SITE, siteSlugs: new Set(['zero-trust-explained']) }), /<link rel="canonical" href="https:\/\/slatebox\.com\/gallery\/zero-trust-explained\/">/)
  // nothing published, or a course (its own shell head), says nothing about itself
  assert.equal(libraryPlayHead(null, { appOrigin: APP }), '<meta name="robots" content="noindex">')
  assert.equal(libraryPlayHead({ ...deck, status: 'draft' }, { appOrigin: APP }), '<meta name="robots" content="noindex">')
  assert.equal(libraryPlayHead({ ...deck, kind: 'course' }, { appOrigin: APP }), '<meta name="robots" content="noindex">')
  // startup.js serves it on /play when the item is not a course (a course's player keeps its shell head)
  const startup = app('server/startup.js')
  const play = startup.slice(startup.indexOf('const playSlug = courseShellSlug(pathname)'), startup.indexOf('const librarySlug = librarySlugOf(pathname)'))
  assert.match(play, /if \(item && item\.kind !== 'course'\) \{/)
  assert.match(play, /sink\.appendToHead\(libraryPlayHead\(item, \{ appOrigin, siteOrigin, siteSlugs \}\)\)/)
  assert.match(play, /pageTitles\.set\(sink\.request, title\)/, 'the document <title> names the deck too')
})

const WORN = JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/published-rows/2.78.0.json.gz', import.meta.url))))
test('a closer look at a part of a note: a phone frames what is lit, not the note it names and leaves in the dark', () => {
  const lights = (name, index) => { const { row, slate } = WORN[name], boxes = slateNoteBoxes(slate.nodes).boxes; return litOnScreen(row.deck.steps[index], PHONE, boxes, { inset: 64 }).lit }
  const lit = lights('in stage, a step taken off', 3)
  for (const kind of ['11-sticker', '12-fine-print', '13-kicker', '14-caption']) assert.ok(lit.includes(`sb-stage-${kind}`), `${kind} is on the screen (${lit})`)
  // no step of a worn deck that lights something is black on a phone
  for (const [name, { row }] of Object.entries(WORN)) (row.deck?.steps ?? []).forEach((step, k) => { if (Array.isArray(step.lit) && step.lit.length) assert.ok(lights(name, k).length, `${name}, step ${k}`) })
})

test('two notes, one over the other: on a phone both are whole, between the logo and the controls with the badge over them', () => {
  for (const name of ['in stage', 'in voyage', 'in sketch']) for (const nodeIds of [['b', 'b1'], ['c', 'c1']]) {
    const { slate } = WORN[name], boxes = slateNoteBoxes(slate.nodes).boxes, [step] = playableDeck({ viewpoints: [{ nodeIds }], slateJSON: slate }).steps
    assert.ok(nodeIds.every((id) => litOnScreen(step, PHONE, boxes, { inset: 64 }).lit.includes(id)), `${name}: ${nodeIds} are both lit`)
    const target = stepTarget(stepForScreen(step, PHONE, { boxes }), { inset: 64 }), cam = cameraFor(target.bbox, PHONE, target)
    for (const id of nodeIds) {
      const { y, height } = boxes.get(id), at = (v) => (v - cam.cy) * cam.scale + PHONE.h / 2 + (cam.dy || 0)
      assert.ok(at(y) >= 63 && at(y + height) <= 711, `${name}, ${id}: from ${at(y).toFixed()} to ${at(y + height).toFixed()}`)
    }
  }
})
