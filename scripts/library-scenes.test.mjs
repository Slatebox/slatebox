// The catalog decks that stand up in the middle, the ones that stay flat and are told one thing at a time, and the daily briefs told in 3D:
// library-decks/scene.mjs, told.mjs, showcase-boards.mjs, brief-boards.mjs; library-talks/flybys.mjs, dsql.mjs, trials.mjs, ownhome.mjs; server/library/brief-telling.mjs, showcase.mjs.
// Run: node --import ./scripts/one-engine.mjs --test scripts/library-scenes.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { CATALOG_DECKS } from '../web/app/imports/api/common/library-decks/index.mjs'
import { BRIEF_BOARDS } from '../web/app/imports/api/common/library-decks/brief-boards.mjs'
import { DECK_MOVES, DECK_REASONS, buildDeck } from '../web/app/imports/api/common/library-decks/kit.mjs'
import { RESULTS } from '../web/app/imports/api/common/library-decks/p12-retrieval.mjs'
import { readMs, wordsOn } from '../web/app/imports/api/common/library-decks/reading.mjs'
import { SHOWCASE_BOARDS } from '../web/app/imports/api/common/library-decks/showcase-boards.mjs'
import { BRIEF_TALKS, LIBRARY_TALKS, SHOWCASE_TALKS } from '../web/app/imports/api/common/library-talks/index.mjs'
import { PASSES, PASSES_27 } from '../web/app/imports/api/common/library-talks/flybys.mjs'
import { NIGHTS } from '../web/app/imports/api/common/library-talks/ownhome.mjs'
import { ANSWERS, PILES } from '../web/app/imports/api/common/library-talks/trials.mjs'
import { lineWidth } from '../web/app/imports/api/common/library-talks/type.mjs'
import { liftedStep, liftedSteps } from '../web/app/imports/api/common/presentation-lift.mjs'
import { captionIds, roomBeside, slateParts } from '../web/app/imports/ui/components/presentations/liftMoves.mjs'
import { settledView } from '../web/app/imports/ui/components/presentations/presentationCamera.mjs'
import { playerSlateCopy, sanitizeBakedDeck } from '../web/app/server/methods/presentationDeck.mjs'
import { pacedViews, talkFor, tellingOf, toldBrief } from '../web/app/server/library/brief-telling.mjs'
import { catalogDeckContent } from '../web/app/server/library/catalog-decks.mjs'
import { showcaseContent } from '../web/app/server/library/showcase.mjs'
import { showcasePresentations } from '../web/app/server/library/showcase/presentations.mjs'
import { contentHash } from '../web/app/server/library/snapshot.mjs'

const { applyPlanToJSON } = createRequire(new URL('../web/app/package.json', import.meta.url))('slateboxjs/operations')
const RISEN = ['lapsus-how-a-breach-happens', 'nist-csf-2-in-10-minutes', 'zero-trust-explained', 'retrieval-practice-in-10-minutes']
const entryOf = (slug) => CATALOG_DECKS.find((entry) => entry.slug === slug)
const up = new Map(CATALOG_DECKS.map((entry) => [entry.slug, entry.build(applyPlanToJSON, true)]))
const scenes = [...RISEN.map((slug) => [slug, up.get(slug)]), ...[...BRIEF_TALKS, ...SHOWCASE_TALKS].map((talk) => [talk.slug, talk.build(applyPlanToJSON)])]
const drawnAlone = (deck) => new Set(deck.steps.filter((step) => step.own.some((id) => id === `${step.id}-words`)).flatMap((step) => step.own))
const long = (o) => Math.max(...o.text.split('\n').map((line) => lineWidth(line, o.fontFamily, o.fontWeight, o.fontSize)))

// Fingerprints of the thirteen as they are with 3D off. Eight are as 2.80.2 made them; five say "presentation" since where they said "deck", and are written once more.
const BEFORE = { 'lapsus-how-a-breach-happens': '274d878c8e', 'nist-csf-2-in-10-minutes': '2b7309e363', 'passkeys-explained': '6a39fe8ab3', 'web-app-security-risks-2025': '77b304d508', 'eleven-design-principles-govuk': '9699496798', 'scrum-guide-in-10-minutes': '2604903209', 'mcp-in-10-minutes': '30e32125ad', 'llm-app-security-risks-2025': '0605f5a4b3', 'running-a-blameless-postmortem': '8fd1811a7e', 'zero-trust-explained': '249bc84876', 'retrieval-practice-in-10-minutes': 'b7d8580478', 'formative-assessment-in-10-minutes': 'b83505395a', 'running-a-team-retrospective': 'f864b4af8f' }

test('with 3D off every catalog deck is what it was, to the last byte, and plays flat', (t) => {
  const was = process.env.SLATEBOX_3D
  t.after(() => { if (was === undefined) delete process.env.SLATEBOX_3D; else process.env.SLATEBOX_3D = was })
  process.env.SLATEBOX_3D = '0' // (nothing said is on)
  assert.deepEqual(Object.keys(BEFORE), CATALOG_DECKS.map(({ slug }) => slug))
  for (const entry of CATALOG_DECKS) {
    assert.equal(contentHash(catalogDeckContent(entry, applyPlanToJSON)).slice(0, 10), BEFORE[entry.slug], entry.slug)
    const off = entry.build(applyPlanToJSON, false)
    assert.deepEqual(off, buildDeck(entry, applyPlanToJSON), entry.slug)
    assert.deepEqual(liftedSteps(off.deck.steps), [], entry.slug)
  }
})

test('four decks stand up in the middle, start and end flat, in 10 to 13 steps', () => {
  assert.deepEqual([...up].filter(([, { deck }]) => deck.steps.some(liftedStep)).map(([slug]) => slug), RISEN)
  for (const slug of RISEN) {
    const { slate, deck } = up.get(slug), lifted = liftedSteps(deck.steps), ids = new Set(slate.nodes.map(({ options }) => options.id))
    assert.ok(deck.steps.length >= 10 && deck.steps.length <= 13, slug)
    assert.ok(!lifted.includes(0) && !lifted.includes(deck.steps.length - 1), slug)
    assert.ok(lifted.length >= 4, slug)
    assert.equal(new Set(deck.steps.map(({ id }) => id)).size, deck.steps.length, slug)
    for (const step of deck.steps) {
      assert.ok(DECK_MOVES.includes(step.move) && DECK_REASONS.includes(step.reason), `${slug} ${step.id}: ${step.move}, ${step.reason}`)
      assert.ok(step.narrative && step.phone?.box.width > 0, `${slug} ${step.id}`)
      for (const id of [...step.nodeIds, ...step.own, ...step.hide, ...(step.lit === 'all' ? [] : step.lit)]) assert.ok(ids.has(id), `${slug} ${step.id}: ${id}`)
    }
  }
})

test('a deck keeps what it is known by: its attribution, its title words, and no line to a note that went', () => {
  for (const slug of RISEN) {
    const { slate } = up.get(slug), entry = entryOf(slug), ids = new Set(slate.nodes.map(({ options }) => String(options.id)))
    assert.ok(slate.nodes.some(({ options }) => options.text === entry.attribution.text), slug)
    for (const { relationships } of slate.nodes) for (const line of relationships?.associations || []) assert.ok(ids.has(String(line.parentId)) && ids.has(String(line.childId)), slug)
  }
})

test('the camera swings: two stops in 3D side by side are 15 degrees apart, or another size', () => {
  for (const [slug, { slate, deck }] of scenes) {
    const { nodes } = slateParts(slate), width = (step) => { const held = step.nodeIds.map((id) => nodes.get(id)); return Math.max(...held.map((o) => o.xPos + o.width)) - Math.min(...held.map((o) => o.xPos)) }
    deck.steps.forEach((step, i) => {
      const last = deck.steps[i - 1]
      if (!step.lift || !last?.lift) return
      const size = width(step) / width(last)
      assert.ok(Math.abs((step.lift.turn ?? 13) - (last.lift.turn ?? 13)) >= 15 || size >= 2 || size <= 0.5, `${slug} ${step.id}`)
    })
  }
})

test('no two neighbors stand for the same time, and no step for longer than it has something to say', () => {
  for (const [slug, { slate, deck }] of scenes) {
    const whole = deck.steps.map((step) => step.duration + (step.lift ? 1700 : 0)), words = wordsOn(deck.steps, new Map(slate.nodes.map(({ options }) => [String(options.id), options.text])))
    // the time for its words is library-readable.test.mjs; here the other side: a step with few of them does not stand on
    whole.forEach((ms, i) => { assert.notEqual(ms, whole[i - 1], `${slug} ${deck.steps[i].id}`); assert.ok(ms >= 2000 && ms <= Math.max(5200, readMs(words[i]) + 1700), `${slug} ${deck.steps[i].id}: ${ms}`) })
  }
})

test('a scene is notes: nothing lives only in the player, and a published copy has every body', () => {
  for (const [slug, { slate, deck }] of scenes) {
    const { nodes } = slateParts(slate), published = JSON.parse(playerSlateCopy(slate, { solids: true }))
    assert.ok(!slate.nodes.some(({ options: o }) => o.image || o.photo || o.media), `${slug}: no picture from elsewhere`)
    slate.nodes.forEach(({ options }, i) => assert.equal(published.nodes[i].options.solidForm, options.solidForm, options.id))
    for (const step of deck.steps.filter(liftedStep)) assert.deepEqual(new Set(captionIds(step, nodes)), new Set(step.own.filter((id) => nodes.get(id).text && id.startsWith(step.id))), `${slug} ${step.id}: its words stay readable over 3D`)
    assert.deepEqual(sanitizeBakedDeck(JSON.parse(JSON.stringify(deck))).steps.map(({ lift, own, hide }) => [lift, own, hide]), deck.steps.map(({ lift, own, hide }) => [lift, own, hide]), slug)
  }
})

test('the words of a scene stand clear of everything on the slate, are whole on the screen and large on a phone', () => {
  const least = 12
  for (const [slug, { slate, deck }] of scenes) {
    const { nodes } = slateParts(slate), spoken = drawnAlone(deck), box = (o) => ({ left: o.xPos, top: o.yPos, right: o.xPos + o.width, bottom: o.yPos + o.height })
    const meet = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > least && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > least
    const words = [...spoken].map((id) => [id, box(nodes.get(id))]), rest = [...nodes].filter(([id]) => !spoken.has(id)).map(([id, o]) => [id, box(o)])
    for (const [k, [id, a]] of words.entries()) for (const [other, b] of [...words.slice(0, k), ...rest]) assert.ok(!meet(a, b), `${slug}: ${id} is on ${other}`)
    for (const [aspect, width, phone] of [[1440 / 810, 1440, false], [390 / 844, 390, true]]) for (const step of deck.steps.filter((one) => one.own.some((id) => spoken.has(id)))) {
      const view = settledView(phone ? { ...step, box: step.phone.box, camera: { ...step.camera, fill: step.phone.fill } } : step, { aspect })
      for (const id of step.own.filter((one) => spoken.has(one))) {
        const at = phone && step.phone.place?.[id], o = at ? { ...nodes.get(id), xPos: at.x, yPos: at.y } : nodes.get(id), px = (o.fontSize * width) / view.width, tag = `${slug} ${step.id} ${id} at ${width}`
        assert.ok(o.xPos >= view.x - 1 && o.xPos + long(o) <= view.x + view.width + 1 && o.yPos >= view.y - 1 && o.yPos + o.height <= view.y + view.height * 0.97, `${tag}: cut`)
        assert.ok(px >= (id.endsWith('-words') ? 20 : 12), `${tag}: ${px.toFixed(1)} px`)
      }
    }
  }
})

test('on a phone without 3D a step of a scene shows what it holds, clear of its words, and not the words alone', () => {
  for (const [slug, { slate, deck }] of scenes) for (const step of deck.steps.filter(liftedStep)) {
    const { nodes } = slateParts(slate), { x, y, width, height } = step.phone.box, held = step.nodeIds.map((id) => nodes.get(id))
    const words = step.own.filter((id) => step.phone.place[id]).map((id) => ({ ...step.phone.place[id], w: nodes.get(id).width, h: nodes.get(id).height }))
    const seen = held.map((o) => [o.xPos + o.width / 2, o.yPos + o.height / 2]).filter(([a, b]) => a > x && a < x + width && b > y && b < y + height && !words.some((one) => a > one.x && a < one.x + one.w && b > one.y && b < one.y + one.h))
    assert.ok(seen.length >= held.length * 0.15, `${slug} ${step.id}: ${seen.length} of ${held.length}`)
  }
})

test('in 3D the notes a step holds have room beside its words, and its own words are none of them', () => {
  for (const [slug, { slate, deck }] of scenes) for (const step of deck.steps.filter(liftedStep)) {
    const { nodes } = slateParts(slate), view = settledView(step, { aspect: 16 / 9 }), k = 1440 / view.width, own = step.own.filter((id) => id.startsWith(`${step.id}-`) && /-(kicker|words|note)$/.test(id))
    assert.ok(!step.nodeIds.some((id) => own.includes(id)), `${slug} ${step.id}: the camera holds the drawing`)
    const at = own.map((id) => nodes.get(id)).map((o) => ({ left: (o.xPos - view.x) * k, top: (o.yPos - view.y) * k, right: (o.xPos + o.width - view.x) * k, bottom: (o.yPos + o.height - view.y) * k }))
    const room = roomBeside(at, { w: 1440, h: 810 }, { top: 64, bottom: 70, left: 72, right: 72 }, step.nodeIds.map((id) => nodes.get(id)).map((o) => ({ x: o.xPos, y: o.yPos, width: o.width, height: o.height })))
    assert.ok(!at.some((b) => b.left < 1440 - room.right && b.right > room.left && b.top < 810 - room.bottom && b.bottom > room.top), `${slug} ${step.id}`)
  }
})

test('the numbers a scene says are the heights and distances it draws', () => {
  const { nodes } = slateParts(up.get('retrieval-practice-in-10-minutes').slate), high = (id) => [...nodes].filter(([one]) => new RegExp(`^${id}-\\d+$`).test(one)).reduce((top, [, o]) => Math.max(top, o.solidBase + o.solidThickness), 0)
  for (const [when, who] of [['soon', 'recall'], ['week', 'reread'], ['week', 'recall']]) assert.ok(Math.abs(high(`${when}-${who}`) / high('soon-reread') - RESULTS[when][who] / RESULTS.soon.reread) < 0.02, `${when} ${who}`)
  for (const who of ['reread', 'recall']) {
    assert.deepEqual([...nodes].filter(([id, o]) => new RegExp(`^soon-${who}-\\d+$`).test(id) && o.text).map(([, o]) => [o.text, o.solidBase + o.solidThickness]), [[`${RESULTS.soon[who]}%`, high(`soon-${who}`)]], 'the number lies on top')
    assert.ok(nodes.get(`week-${who}-t`).text.endsWith(` ${RESULTS.week[who]}%`), 'under the glass of what was there it lies in front')
  }
  for (const [talk, passes, inside, percent] of [[BRIEF_TALKS[0], PASSES, 5, 7], [BRIEF_TALKS[1], PASSES_27, 3, 6]]) {
    const count = passes.length, fly = slateParts(talk.build(applyPlanToJSON).slate).nodes, mid = (id) => { const o = fly.get(id); return [o.xPos + o.width / 2, o.yPos + o.height / 2] }, [ex, ey] = mid('earth'), away = (i) => Math.hypot(mid(`pass-${i}`)[0] - ex, mid(`pass-${i}`)[1] - ey)
    assert.equal(passes.filter((au) => au < 0.03).length, inside)
    assert.equal(Math.round((passes[0] / 0.05) * 100), percent)
    passes.forEach((au, i) => assert.ok(Math.abs(away(i + 1) / away(count) - au / passes[count - 1]) < 0.01, `${talk.slug}: pass ${i + 1} is as far as it says`))
  }
  assert.deepEqual([PASSES.length, PASSES_27.length], [14, 8])
})

test('a deck that stays flat is told one thing at a time, on its own slate, and keeps every card it had', () => {
  for (const [slug, { slate, deck }] of up) {
    assert.equal(deck.scenes, true, slug)
    const ids = new Set(slate.nodes.map(({ options }) => options.id))
    for (const { options } of buildDeck(entryOf(slug), applyPlanToJSON).slate.nodes) if (!RISEN.includes(slug)) assert.ok(ids.has(options.id), `${slug}: ${options.id} is still there to read and to copy`)
    if (RISEN.includes(slug)) continue
    assert.deepEqual(liftedSteps(deck.steps), [], slug)
    assert.ok(deck.steps.filter((step) => step.camera.roll).length <= 3, slug)
    assert.ok(new Set(deck.steps.map((step) => step.duration)).size >= 3, slug)
    deck.steps.forEach((step, i) => {
      assert.ok(DECK_MOVES.includes(step.move) && DECK_REASONS.includes(step.reason) && step.narrative, `${slug} ${step.id}`)
      if (i) assert.notEqual(step.duration, deck.steps[i - 1].duration, `${slug} ${step.id}`)
    })
  }
})

test('every showcase has a telling of its own where 3D is on, two of them in 3D, under its own name, and plays as before where it is off', () => {
  assert.deepEqual(SHOWCASE_TALKS.map(({ slug }) => slug).sort(), ['self-host', 'trial-research'])
  assert.deepEqual([...SHOWCASE_TALKS, ...SHOWCASE_BOARDS].map(({ slug }) => slug).sort(), showcasePresentations.map(({ slug }) => slug).sort())
  for (const entry of showcasePresentations) {
    const flat = showcaseContent(entry, false), here = showcaseContent(entry, true), risen = SHOWCASE_TALKS.some(({ slug }) => slug === entry.slug)
    assert.equal(here.deck.name, entry.title, entry.slug)
    assert.ok(!(flat.deck.deck.steps || []).some(liftedStep), entry.slug)
    assert.notEqual(contentHash(flat), contentHash(here), entry.slug)
    assert.equal(here.deck.deck.steps.some(liftedStep), risen, entry.slug)
    assert.ok(here.slate.nodes.some(({ options }) => /invented|made up/i.test(options.text || '')), `${entry.slug}: says on the slate that it is made up`)
  }
})

test('a showcase draws the numbers it says: a piece for each', () => {
  const of = (slug) => SHOWCASE_BOARDS.find((one) => one.slug === slug).build(applyPlanToJSON, true), shown = (made, id) => made.deck.steps.find((step) => step.id === id).nodeIds.map((one) => made.slate.nodes.find(({ options }) => options.id === one).options)
  const pieces = (made, id, fill) => shown(made, id).filter((o) => o.backgroundColor === fill && !o.text).reduce((sum, o) => sum + Math.max(1, (String(o.vectorPath ?? '').match(/M/g) || []).length), 0)
  const outage = of('checkout-postmortem')
  assert.equal(pieces(outage, 'recovered', '#dbe6ff') + pieces(outage, 'recovered', '#ff8a7a') + pieces(outage, 'recovered', '#ffd257'), 41, 'a tile for each minute from 14:02 to 14:43')
  assert.equal(pieces(outage, 'recovered', '#dbe6ff'), 7, '14:02 to 14:09')
  assert.equal(pieces(outage, 'recovered', '#ff8a7a'), 22, '14:09 to 14:31')
  assert.equal(pieces(of('launch-war-room'), 'errors', '#4a45a0') / 250, 1, 'one square in 250 lies under the pink one')
  assert.equal(pieces(of('investor-update'), 'teams', '#1d1a16'), 312)
  const night = of('night-shift')
  assert.deepEqual([pieces(night, 'paper', '#ffc857'), pieces(night, 'alarms', '#ff9d8a'), pieces(night, 'long', '#8fe0cf')], [27, 31, 22])
})

test('the two showcases in 3D are as high, and as many, as they say', () => {
  const { nodes } = slateParts(SHOWCASE_TALKS.find(({ slug }) => slug === 'trial-research').build(applyPlanToJSON).slate)
  const slips = [...nodes].filter(([id]) => id.startsWith('all-')).reduce((sum, [, o]) => sum + (JSON.stringify(o).match(/M ?-?\d/g) || []).length, 0)
  assert.equal(slips, ANSWERS, 'one small answer for each')
  const top = (id) => { const o = nodes.get(id); return o.solidBase + o.solidThickness }
  for (const { id, count } of PILES) {
    assert.equal(nodes.get(`${id}-n`).text, String(count))
    assert.ok(Math.abs((top(`${id}-4`) - 10) / (top('invite-4') - 10) - count / PILES[0].count) < 0.03, `${id} is as high as its answers`)
  }
  const home = slateParts(SHOWCASE_TALKS.find(({ slug }) => slug === 'self-host').build(applyPlanToJSON).slate).nodes
  assert.equal([...home.keys()].filter((id) => /^night-\d+$/.test(id)).length, NIGHTS)
})

// ---------- the daily briefs ----------

const site = () => {
  const note = (id, text = '') => ({ options: { id, text, xPos: 0, yPos: 0, width: 100, height: 50 } })
  const nodes = [note('a-frame'), note('a-head', 'Three gaps to close'), note('a-bar'), note('a-caption1', 'The world is on track for about two and a half times what it had, and that is not three times.'), note('a-folio', '1'), note('b-frame'), note('b-head', 'Alone')]
  return { slate: { nodes }, deck: { name: 'Gaps', showNarrative: false, viewpoints: [{ name: 'A', narrative: 'one', nodeIds: ['a-frame', 'a-head', 'a-bar', 'a-caption1', 'a-folio'], duration: 11800, camera: { fitFrame: true } }, { name: 'B', nodeIds: ['b-frame', 'b-head'], duration: 9000, camera: { fitFrame: true } }] } }
}

test('a brief\'s card is one stop: whole, inside its edge, for as long as its words take', () => {
  const { slate, deck } = site(), views = pacedViews(deck.viewpoints, slate)
  assert.deepEqual(views.map(({ nodeIds }) => nodeIds), [['a-head', 'a-bar', 'a-caption1'], ['b-head']])
  assert.equal(views[0].duration, readMs(25), 'four words and twenty-one')
  assert.ok(!views[0].camera)
  assert.equal(views[1].duration, readMs(1), 'one word')
  const plain = [{ name: 'C', nodeIds: ['b-frame', 'b-head'], duration: 4000 }]
  assert.deepEqual(pacedViews(plain, slate), plain, 'a stop that is no card is left as the site sent it')
  assert.equal(deck.viewpoints[0].duration, 11800, 'the package is not touched')
})

test('a brief is told again only for the package its numbers came from, and only where 3D is on', () => {
  for (const { slug, digest } of [...BRIEF_TALKS, ...BRIEF_BOARDS]) {
    const name = slug.replace(/^brief-/, ''), { slate, deck } = site()
    assert.equal(talkFor(name, digest, true).slug, slug)
    assert.equal(talkFor(name, digest, false), null)
    assert.equal(talkFor(name, 'sha256:' + '0'.repeat(64), true), null, 'a corrected package is played as it came')
    assert.notEqual(tellingOf(name, digest, true), tellingOf(name, digest, false), 'turned on, it is stored again')
    const risen = toldBrief({ slug: name, digest, slate, deck }, applyPlanToJSON, true), flat = toldBrief({ slug: name, digest, slate, deck }, applyPlanToJSON, false)
    assert.equal(risen.deck.name, 'Gaps', 'the site names it')
    assert.equal(risen.deck.deck.steps.some(liftedStep), BRIEF_TALKS.some((one) => one.slug === slug))
    assert.deepEqual([flat.slate, flat.deck.viewpoints.length, flat.deck.deck], [slate, 2, undefined])
  }
  assert.ok(!LIBRARY_TALKS.some(({ slug }) => slug.startsWith('brief-')), 'briefs are published by the site\'s list, not seeded')
})
