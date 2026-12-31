// The design starters (web/app/imports/api/common/library-designs): what each one must pass before anyone is
// shown it. Drawn by the engine's own applier, then held to the rules in design-starters-rules.mjs: a page moves whole
// and alone; words fit their notes and the page's safe lines, are large enough and readable, as made, 60% longer and as
// ordinary names in other languages; clicks land on what is under the pointer. Also: no two share a palette, who made each part, that a search
// finds them, and that nothing shows unless this server turned the starters on.
//
// Words are measured here with the font files the app serves (design-starters-still.mjs). design-starters.spec.mjs
// checks the same with the real canvas in Chromium.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import CREDITS from '../web/app/imports/api/common/library-designs/CREDITS.json' with { type: 'json' }
import { designStartersOn } from '../web/app/imports/api/common/library-designs/flag.mjs'
import { DESIGN_STARTERS, DESIGN_USES, WAITING_USES } from '../web/app/imports/api/common/library-designs/index.mjs'
import { KINDS, SEARCH_WORDS, SHAPES, designStarter, fillStarter, fontStack, searchWordsOf } from '../web/app/imports/api/common/library-designs/kit.mjs'
import { frontEdge } from '../web/app/imports/api/common/library-designs/first-bowls.mjs'
import { DECKS, baseRadius } from '../web/app/imports/api/common/library-designs/side-b.mjs'
import { LIBRARY_SLATES } from '../web/app/imports/api/common/library-slates/index.mjs'
import { OWN_DESIGN_URL, isOwnDesign } from '../web/app/imports/api/common/own-design.mjs'
import { licenseLine } from '../web/app/imports/ui/components/library/gallery/galleryCopy.mjs'
import { checkSize } from '../web/app/server/library/snapshot.mjs'
import { snapshotList } from '../web/app/server/library/cloud-source.mjs'
import { librarySlateContent, librarySlatesFor, seedLibrarySlates, slateEntryMeta, SLATE_PACK_PREFIX } from '../web/app/server/library/slate-pack.mjs'
import { itemJsonLd } from '../web/app/server/seo/library-crawl.mjs'
import { loadStarter, starterNames, startersFit, wordStarter } from '../web/app/imports/api/common/make/starters.mjs'
import { saidOf } from '../web/app/imports/api/common/make/said.mjs'
import { FILLS } from './design-starters-fills.mjs'
import { PALETTES_APART, checkStarter, drawStarter, hasWords, paletteGap, paletteOf } from './design-starters-rules.mjs'
import { hexRgb, layoutWords, pageStill, pagesOf, pixels, placeOf, versions } from './design-starters-still.mjs'
import { libraryCollection, makeLibrary } from './library-test-stores.mjs'

const require = createRequire(new URL('../web/app/package.json', import.meta.url))
const { applyPlanToJSON } = require('slateboxjs/operations')

const letterCount = (o) => Array.from(String(o.text).trim()).length
const WAITING = Object.values(WAITING_USES).flat()
const drawn = (list) => new Map(list.map((starter) => [starter, librarySlateContent(starter, applyPlanToJSON).slate]))
const slates = drawn(DESIGN_STARTERS)
const pages = DESIGN_STARTERS.flatMap((starter) => pagesOf(slates.get(starter), starter).map((page) => ({ ...page, name: `${starter.slug} ${page.shape.id}` })))

const FOR_SCREENS = ['Events', 'Offers', 'News', 'Thanks and celebration', 'Join us', 'Tips and quotes']
const FOR_PAPER = { Invitations: 7, 'Flyers and posters': 3, 'Menus and cards': 4 }
const firstPage = (starter) => starter.pages[0].shape.id

test('forty-four starters: thirty for a screen, five for each use, and the fourteen people ask for by name, each with the pages of its kind, within the library limits', () => {
  assert.equal(DESIGN_STARTERS.length, 28)
  assert.deepEqual(Object.entries(DESIGN_USES).map(([use, list]) => [use, list.length + WAITING_USES[use].length]), [...FOR_SCREENS.map((use) => [use, 5]), ...Object.entries(FOR_PAPER)])
  for (const use of FOR_SCREENS) for (const starter of [...DESIGN_USES[use], ...WAITING_USES[use]]) assert.deepEqual(starter.pages.map((p) => p.shape.id), ['post', 'story', 'wide'], starter.slug)
  assert.deepEqual(Object.keys(FOR_PAPER).flatMap((use) => DESIGN_USES[use].map((s) => s.kind)), [...Array(7).fill('invitation'), 'poster', 'flyer', 'poster', 'menu', 'card', 'business', 'business'])
  assert.deepEqual(Object.values(DESIGN_USES).flat(), [...DESIGN_STARTERS])
  assert.equal(new Set([...DESIGN_STARTERS, ...LIBRARY_SLATES].map((e) => e.slug)).size, DESIGN_STARTERS.length + LIBRARY_SLATES.length, 'no slug twice')
  for (const starter of DESIGN_STARTERS) {
    assert.deepEqual(starter.pages.map((p) => p.shape.id), [...KINDS[starter.kind || 'social'].pages], starter.slug)
    slateEntryMeta(starter)
    checkSize(librarySlateContent(starter, applyPlanToJSON))
    for (const plan of starter.plans()) assert.ok(plan.operations.length <= 50, `${starter.slug}: a plan holds at most 50 operations`)
    assert.deepEqual(starter.plans(), starter.plans(), `${starter.slug} is drawn the same every time`)
  }
  assert.deepEqual(['post', 'story', 'wide'].map((id) => [SHAPES[id].width, SHAPES[id].height]), [[1080, 1350], [1080, 1920], [1920, 1080]])
  // paper is drawn at its real size, 96 units to the inch, and remembers that size
  for (const shape of Object.values(SHAPES).filter((s) => s.print)) {
    const inch = shape.print.unit === 'mm' ? 25.4 : 1
    assert.ok(Math.abs(shape.width - (shape.print.w / inch) * 96) < 0.06 && Math.abs(shape.height - (shape.print.h / inch) * 96) < 0.06, shape.id)
  }
  const sizes = Object.fromEntries(Object.values(SHAPES).filter((s) => s.print).map((s) => [s.id, `${s.print.w} x ${s.print.h} ${s.print.unit}`]))
  assert.deepEqual([sizes.invitation, sizes.letter, sizes.a4, sizes.poster, sizes.us_front, sizes.eu_front], ['5 x 7 in', '8.5 x 11 in', '210 x 297 mm', '18 x 24 in', '3.5 x 2 in', '85 x 55 mm'])
})

for (const starter of DESIGN_STARTERS) {
  test(`${starter.slug} keeps every rule: one group a page, words that fit at any wording, clicks, contrast, fonts`, async () => {
    assert.deepEqual(await checkStarter(starter), [])
  })
}

test('a starter that waits still breaks a rule: one that no longer does joins the others (index.mjs WAITING)', async () => {
  assert.equal(WAITING.length, 16)
  for (const starter of WAITING) assert.notDeepEqual(await checkStarter(starter), [], `${starter.slug} keeps every rule now: take it off the list`)
})

test('no two starters have the same palette', async () => {
  const palettes = await Promise.all([...DESIGN_STARTERS, ...WAITING].map(async (starter) => [starter.slug, await paletteOf(starter)]))
  const close = palettes.flatMap(([slug, a], i) => palettes.slice(0, i).map(([other, b]) => [`${slug} and ${other}`, paletteGap(a, b)])).filter(([, gap]) => gap < PALETTES_APART)
  assert.deepEqual(close, [])
  // a copy with its page a shade off is caught, whichever starter it copies
  for (const [slug, colors] of palettes) assert.ok(paletteGap(colors, colors.map(([l, a, b]) => [l + 4, a - 3, b + 3])) < PALETTES_APART, slug)
})

test('every note of words is held to its own words, longer ones, shorter ones and other languages', () => {
  for (const [starter, slate] of slates) {
    for (const { options: o } of slate.nodes.filter((n) => hasWords(n.options) && Array.from(String(n.options.text)).length > 12)) {
      const share = versions(o).map(([, w]) => letterCount(w) / letterCount(o))
      assert.ok(share.includes(1) && Math.max(...share) >= 1.5 && Math.min(...share) <= 0.45, `${starter.slug} ${o.id}: ${share.map((s) => s.toFixed(2))}`)
    }
    const titles = slate.nodes.map((n) => n.options).filter((o) => o.sbRole === 'title' && letterCount(o) > 4)
    for (const o of titles) assert.ok(versions(o).some(([, w]) => /[\u0300-\u036f]/.test(String(w.text).normalize('NFD'))), `${starter.slug} ${o.id}: accented letters`)
  }
})

test('a page moves whole and alone: all of it is one group, no group is on two pages, and nothing is locked', () => {
  const pageOf = new Map()
  for (const { name, notes } of pages) {
    const groups = [...new Set(notes.map((o) => o.groupId))]
    assert.equal(groups.length, 1, `${name}: ${groups}`)
    assert.ok(groups[0], `${name}: its notes are in a group`)
    const key = `${name.split(' ')[0]} ${groups[0]}`
    assert.equal(pageOf.has(key), false, `${key} is on ${pageOf.get(key)} and ${name}`)
    pageOf.set(key, name)
    assert.deepEqual(notes.filter((o) => o.isLocked || o.locked).map((o) => o.id), [], name)
  }
  for (const [starter, slate] of slates) {
    const [hint, ...rest] = slate.nodes.map((n) => n.options).filter((o) => /_(label|hint)$/.test(o.id))
    assert.match(hint.text, /Drag to move a page/, 'the slate says what to do')
    assert.equal(rest.length, starter.pages.length)
    for (const o of [hint, ...rest]) assert.equal(o.groupId, undefined, `${o.id} stays out of the page's group`)
  }
})

test('the rules catch what designs were sent back for', async () => {
  const base = DESIGN_STARTERS.find((s) => s.slug === 'design-fall-fair')
  const broken = (change) => ({ ...base, finish: (slate) => { const out = structuredClone(base.finish(slate)); change((id) => out.nodes.find((n) => n.options.id === id).options, out); return out } })
  const faults = async (change) => (await checkStarter(broken(change))).join('\n')
  assert.match(await faults((at) => { at('story_when').groupId = 'post_group' }), /group post_group spans post and story/)
  assert.match(await faults((at) => { at('post_page').isLocked = true }), /post_page is locked/)
  assert.match(await faults((at) => { at('post_fair').height = 200 }), /post_fair, as made: the canvas shrinks it/)
  assert.match(await faults((at) => { at('post_when').height = 700 }), /post_when.*: (its|a letter|\d+)/)
  assert.match(await faults((at) => { at('wide_when').width = 1100 }), /wide_when: its box reaches past its words over wide_donkey/)
  assert.match(await faults((at) => { at('post_donkey').width = 990 }), /post_donkey: pressed, it comes in front of post_fair/)
  assert.match(await faults((at) => { at('post_when').yPos -= 45; at('post_when').y -= 45 }), /post_when: its box lies over \d+% of the words of post_school/)
  assert.match(await faults((at) => { const o = at('post_when'); const { lines } = layoutWords(o); o.width -= Math.min(...lines.map((l) => l.room - l.width)) - 4 }), /post_when, as made: “.*” has 4 px to spare/)
  assert.match(await faults((at) => { at('post_when').fontSize = 20 }), /post_when: 20 px words, at least 34/)
  assert.match(await faults((at) => { at('post_when').fontColor = '#5a3a55' }), /post_when, as made: .* to 1 on what is behind it/)
  assert.match(await faults((at) => { at('post_when').fontFamily = 'PT Sans' }), /names no fallback/)
  assert.match(await faults((at) => { at('post_when').shape = 'rectangle' }), /not made with words\(\)/)
  assert.match(await faults((_, slate) => { delete slate.options.openOn }), /names no page for a phone/)
  assert.match(await faults((at) => { at('story_donkey').svgContent = at('story_donkey').svgContent.replace(/viewBox="[^"]*"/, 'viewBox="20 640 1060 1020"'); Object.assign(at('story_donkey'), { y: 640, yPos: 640, height: 1020 }) }), /story_donkey: its note cuts the drawing on the top, inside the page/)
  assert.match(await faults((_, slate) => { slate.nodes = slate.nodes.filter((n) => n.options.id !== 'wide_litter') }), /wide_field: pressed, it comes in front of wide_snail/)
  assert.throws(() => designStarter({ ...base, synonyms: ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'] }), /at most 7/)
})

test('the record player\'s arm stands beside the record, not on it', () => {
  for (const [page, { record: [cx, cy, r], arm: [x, y, , , s] }] of Object.entries(DECKS)) {
    const clear = Math.hypot(x - cx, y - cy) - r - baseRadius(s)
    assert.ok(clear > 0, `${page}: its base is ${(-clear).toFixed(0)} px onto the record`)
  }
})

test('the bowl is one color from its rim to its waves: no hairline where the two parts of the drawing meet', async () => {
  const navy = hexRgb('#1c2458')
  for (const { at, notes } of pages.filter((p) => p.name.startsWith('design-first-bowls'))) {
    // on the yellow page, which is what shows through a seam
    const { data, width } = await pixels(pageStill({ at, notes: notes.filter((o) => [`${at.id}_page`, `${at.id}_bowl`].includes(o.id)) }))
    const off = frontEdge(at.id).flatMap(([x, y]) => [-2, -1, 0, 1, 2].map((d) => [Math.floor(x), Math.floor(y) + d]))
      .filter(([x, y]) => x > 0 && x < width && navy.some((c, i) => Math.abs(data[(y * width + x) * 3 + i] - c) > 4))
    assert.deepEqual(off, [], at.id)
  }
})

test('letters a face lacks are drawn in one that suits it: Cyrillic in a serif for a serif, in a plain face for a plain one, in handwriting for handwriting', () => {
  for (const [starter, slate] of slates) {
    for (const { options: o } of slate.nodes.filter((n) => hasWords(n.options))) {
      const [first, ...rest] = o.fontFamily.split(',').map((name) => name.trim())
      assert.equal(o.fontFamily, fontStack(first), `${starter.slug} ${o.id}`)
      assert.ok(rest.length >= 2, `${starter.slug} ${o.id}: ${o.fontFamily}`)
      const serif = ['Fraunces', 'Lora', 'Abril Fatface'].includes(first)
      const generic = first === 'IBM Plex Mono' || first === 'Courier Prime' ? 'monospace' : first === 'Caveat' ? 'cursive' : serif ? 'serif' : 'sans-serif'
      assert.equal(rest.at(-1), generic, `${starter.slug} ${o.id}`)
    }
  }
})

test('every drawing and font has a row in CREDITS.json: who made it, from where, its license', () => {
  const row = (r, name) => { for (const key of ['author', 'source', 'license']) assert.ok(r?.[key], `${name}: no ${key}`) }
  const all = [...slates, ...drawn(WAITING)]
  assert.deepEqual(Object.keys(CREDITS.starters).sort(), all.map(([s]) => s.slug).sort())
  for (const [starter, slate] of all) {
    const credit = CREDITS.starters[starter.slug]
    assert.ok(existsSync(new URL(`../web/app/imports/api/common/library-designs/${credit.file}`, import.meta.url)), credit.file)
    const notes = slate.nodes.map((n) => n.options)
    const drawings = [...new Set(notes.filter((o) => o.svgContent).map((o) => o.id.slice(`${starter.pages.map((p) => p.shape.id).find((id) => o.id.startsWith(`${id}_`))}_`.length)))]
    assert.deepEqual(Object.keys(credit.drawings).sort(), drawings.sort(), starter.slug)
    for (const name of drawings) row(credit.drawings[name], `${starter.slug} ${name}`)
    const fonts = [...new Set(notes.filter((o) => hasWords(o) && !/_(label|hint)$/.test(o.id)).map((o) => o.fontFamily.split(',')[0]))]
    assert.deepEqual([...credit.fonts].sort(), fonts.sort(), starter.slug)
    for (const name of fonts) row(CREDITS.fonts[name], name)
    for (const o of notes) assert.ok(!o.image && !/<image|href=/i.test(o.svgContent || ''), `${starter.slug} ${o.id} brings in no picture from elsewhere`)
  }
  for (const [name, font] of Object.entries(CREDITS.fonts)) {
    assert.match(readFileSync(new URL(`../${font.licenseFile}`, import.meta.url), 'utf8'), /SIL OPEN FONT LICENSE/i, name)
  }
})

test('the words keep the copy rules', () => {
  for (const [starter, slate] of slates) {
    const says = slate.nodes.map((n) => (/<title>(.*?)<\/title>/.exec(n.options.svgContent || '') || [])[1] || '')
    const words = [starter.title, starter.summary, starter.description, ...starter.synonyms, ...says, ...slate.nodes.map((n) => n.options.text || '')].join('\n')
    assert.doesNotMatch(words, /\bAI\b|canva\b|miro\b/i, starter.slug)
    assert.doesNotMatch(words, /\b[A-Z]{3,}\b/, `${starter.slug}: no all-caps placeholder words`)
    assert.doesNotMatch(words, /colour|organis|centre|favourite|programme\b/i, `${starter.slug}: US spelling`)
    assert.doesNotMatch(words, /—/, starter.slug)
  }
})

test('words, colors and pictures change with the operations the hand and the agent use', () => {
  const drawing = (slate, starter) => slate.nodes.map((n) => n.options).find((o) => o.id.startsWith(`${firstPage(starter)}_`) && o.svgContent)
  assert.deepEqual([...slates].filter(([starter, slate]) => !drawing(slate, starter)).map(([s]) => s.slug), ['design-a-lot'], 'one starter is made of type alone')
  for (const [starter, slate] of slates) {
    const notes = slate.nodes.map((n) => n.options)
    // the words are the first page's that has any: the front of a business card may be a drawing alone
    const withWords = starter.pages.map((p) => p.shape.id).find((id) => notes.some((o) => o.id.startsWith(`${id}_`) && !/_(label|hint)$/.test(o.id) && hasWords(o)))
    const [paper, words, art] = [notes.find((o) => o.id === `${firstPage(starter)}_page`), notes.find((o) => o.id.startsWith(`${withWords}_`) && !/_(label|hint)$/.test(o.id) && hasWords(o)), drawing(slate, starter)]
    const change = (id, changes) => ({ kind: 'update_nodes', target: { ids: [id] }, changes })
    const { slate: after } = applyPlanToJSON(slate, { message: 'test', operations: [
      change(words.id, { text: 'New words', foregroundColor: '#123456' }),
      change(paper.id, { backgroundColor: '#abcdef' }),
      ...(art ? [change(art.id, { artwork: { svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="5" fill="#ff0000" data-sb-token-fill="dot"/></svg>', tokens: { dot: '#00ff00' } } })] : []),
    ] }, { userMessage: 'Change the words, the page color and the picture', requireMatches: true })
    const now = (id) => after.nodes.find((n) => n.options.id === id).options
    assert.equal(now(words.id).text, 'New words', starter.slug)
    assert.equal(now(words.id).fontColor || now(words.id).foregroundColor, '#123456')
    assert.equal(now(paper.id).backgroundColor, '#abcdef')
    if (!art) continue
    assert.match(now(art.id).svgContent, /cx="5"/)
    assert.match(JSON.stringify(now(art.id)), /#00ff00/i, 'its color token is kept')
    assert.deepEqual(placeOf(now(art.id)), placeOf(art), 'the new picture takes the old one\'s place')
  }
})

test('they come and go with the design studio: off with it, whatever their own setting says; off again takes them out of the library', async () => {
  const settings = JSON.parse(readFileSync(new URL('../web/app/settings.example.json', import.meta.url), 'utf8'))
  assert.equal(designStartersOn({}, settings), false, 'the example settings leave them off')
  for (const off of [undefined, {}, { design: {} }, { design: { on: false } }, { design: { starters: { on: true } } }, { design: { on: false, starters: { on: true } } }]) {
    assert.equal(designStartersOn({}, off), false)
    assert.equal(designStartersOn({ SLATEBOX_DESIGN_STARTERS: '1' }, off), false, 'never without the studio')
  }
  for (const on of [{ design: { on: true } }, { design: { on: true, starters: { on: true } } }, { public: { design: { on: true } } }]) assert.equal(designStartersOn({}, on), true)
  assert.equal(designStartersOn({ SLATEBOX_DESIGN: '1' }, {}), true)
  // the studio without them
  assert.equal(designStartersOn({}, { design: { on: true, starters: { on: false } } }), false)
  assert.equal(designStartersOn({ SLATEBOX_DESIGN: '1', SLATEBOX_DESIGN_STARTERS: '0' }, {}), false)
  assert.equal(await librarySlatesFor({}, settings), LIBRARY_SLATES)

  let n = 0
  const deps = { items: libraryCollection(), versions: libraryCollection(), events: libraryCollection(), newId: () => `e${(n += 1)}`, apply: applyPlanToJSON, now: () => 1000 }
  const seed = async (on) => seedLibrarySlates({ ...deps, slates: await librarySlatesFor({}, { design: { on } }) })
  const shown = () => deps.items.docs.filter((d) => d.status === 'published' && DESIGN_STARTERS.some((s) => d.slug === s.slug)).length
  await seed(false)
  assert.equal(shown(), 0)
  const ids = DESIGN_STARTERS.map((s) => SLATE_PACK_PREFIX + s.slug)
  assert.deepEqual((await seed(true)).created, ids)
  assert.equal(shown(), DESIGN_STARTERS.length)
  assert.deepEqual((await seed(false)).unpublished.sort(), [...ids].sort())
  assert.equal(shown(), 0)
})

test('the library asks for no credit for one of our designs, on its page and in what search engines read; for everything else it keeps the license', async () => {
  const { library: _library, ...stores } = makeLibrary({ seed: false })
  let n = 0
  await seedLibrarySlates({ ...stores, newId: () => `e${(n += 1)}`, apply: applyPlanToJSON, now: () => 1000, slates: [...DESIGN_STARTERS, ...LIBRARY_SLATES] })
  const designs = new Set(DESIGN_STARTERS.map((s) => s.slug))
  const items = stores.items.docs.filter((d) => d.status === 'published')
  assert.equal(items.filter(isOwnDesign).length, DESIGN_STARTERS.length)
  const license = (item) => itemJsonLd(item, { appOrigin: 'https://app.test' }).license
  for (const item of items) {
    assert.equal(isOwnDesign(item), designs.has(item.slug), item.slug)
    if (designs.has(item.slug)) {
      assert.match(licenseLine(item), /No credit needed\.$/)
      assert.equal(license(item), OWN_DESIGN_URL)
    } else assert.match(license(item), /creativecommons\.org/, item.slug)
  }
  // the address the page gives is of a document of this repository
  assert.ok(existsSync(new URL(OWN_DESIGN_URL.replace('https://github.com/Slatebox/slatebox/blob/main/', '../'), import.meta.url)))
  // what a person publishes, a copy of ours too, is shared under the library's license
  const theirs = { ...items.find(isOwnDesign), origin: 'user', authorName: 'Ada Lee' }
  assert.match(licenseLine(theirs), /under CC BY 4\.0, crediting Ada Lee\.$/)
  assert.match(license(theirs), /licenses\/by\/4\.0/)
})

test('a search finds the designs of the kind it names: every one of them, and no menu for a flyer', async () => {
  const { library, ...stores } = makeLibrary({ seed: false })
  let n = 0
  await seedLibrarySlates({ ...stores, newId: () => `e${(n += 1)}`, apply: applyPlanToJSON, now: () => 1000, slates: DESIGN_STARTERS })
  const principal = { userId: 'someone', scopes: ['*'] }
  // the library lists 24 at a time: every page of what the search finds
  const search = async (q) => {
    const slugs = new Set()
    let cursor
    do { const page = await library.list(principal, { q, kind: 'slate', cursor }); for (const { slug } of page.items) slugs.add(slug); cursor = page.next } while (cursor)
    return slugs
  }
  // written out here, not read from the kit: these are the words people use, whatever the kit's list becomes
  for (const q of ['flyer', 'poster', 'post', 'social post', 'social', 'invitation', 'design', 'flyers', 'posters', 'invite', 'Social media', 'instagram', 'banner']) {
    const found = await search(q)
    assert.deepEqual(DESIGN_STARTERS.filter((s) => !s.kind && !found.has(s.slug)).map((s) => s.slug), [], `a post, looked for as ${q}`)
  }
  for (const q of new Set(DESIGN_STARTERS.flatMap(searchWordsOf))) {
    const named = DESIGN_STARTERS.filter((s) => searchWordsOf(s).includes(q))
    const found = await search(q)
    assert.deepEqual(named.filter((s) => !found.has(s.slug)).map((s) => s.slug), [], q)
    if (q === 'design') assert.equal(found.size, DESIGN_STARTERS.length)
    if (q === 'menu') assert.deepEqual([...found].filter((slug) => DESIGN_STARTERS.some((s) => s.slug === slug && s.kind)), ['design-one-skewer'])
    if (q === 'business card') assert.deepEqual([...found].sort(), ['design-house-number', 'design-long-leash'])
    if (q === 'flyer') for (const s of DESIGN_STARTERS.filter((s) => ['menu', 'card', 'business', 'invitation'].includes(s.kind))) assert.equal(found.has(s.slug), false, `${s.slug} is no flyer`)
    // a self-hosted server's list of Slatebox Cloud's library reads no description, so the words stand on their own
    const offered = snapshotList({ items: DESIGN_STARTERS.map(({ slug, title, summary, synonyms }) => ({ kind: 'slate', slug, title, summary, synonyms })) }, { q })
    const away = new Set(offered.items.map((item) => item.slug))
    assert.deepEqual(named.filter((s) => !away.has(s.slug)).map((s) => s.slug), [], `${q}, from Slatebox Cloud`)
  }
  assert.deepEqual(searchWordsOf(DESIGN_USES.Events[0]), SEARCH_WORDS)
})

// ─── Somebody's own words ──────────────────────────────────────────────────────────────────────
// (a saying is drawn anew for every wording, which make-starters.test.mjs holds to its rules)
const byName = DESIGN_STARTERS.filter((s) => s.parts && !s.anew)
const wordsOf = (starter) => starter.pages.flatMap((p) => p.notes).filter((n) => String(n.text || '').trim())
const flat = (text) => String(text).replace(/\s*\n\s*/g, ' ')

test('the nineteen say what they need to be told, and each part has notes of its own on the page', () => {
  assert.equal(byName.length, 19)
  assert.deepEqual(Object.keys(FILLS).sort(), byName.map((s) => s.slug).sort())
  for (const starter of byName) {
    const ids = new Set(wordsOf(starter).map((n) => n.ids[0]))
    const taken = starter.parts.flatMap((p) => p.notes)
    assert.equal(new Set(taken).size, taken.length, `${starter.slug}: no note is two parts`)
    for (const id of taken) assert.ok(ids.has(id), `${starter.slug}: no note ${id}`)
    assert.ok(starter.parts.some((p) => p.needed), starter.slug)
    for (const p of starter.parts) assert.ok(p.is && !/[A-Z.]/.test(p.is.replace(/Slatebox/g, '')), `${starter.slug} ${p.id}: ${p.is}`)
    if (starter.kind === 'invitation') for (const what of ['day', 'time', 'place', 'reply']) assert.ok(starter.parts.some((p) => p.id === what), `${starter.slug}: ${what}`)
  }
})

test('what somebody did not say is left off the page and named, and our own words are listed', () => {
  for (const starter of byName) {
    const { bare } = FILLS[starter.slug]
    const { starter: filled, missing, added } = fillStarter(starter, bare)
    assert.deepEqual(missing.map((m) => m.id), starter.parts.filter((p) => !(p.id in bare) && p.asked !== false).map((p) => p.id), starter.slug)
    for (const m of missing) assert.equal(m.is, starter.parts.find((p) => p.id === m.id).is)
    const left = new Set(filled.pages.flatMap((p) => p.notes).map((n) => n.ids[0]))
    for (const { id } of missing) for (const note of starter.parts.find((p) => p.id === id).notes) assert.equal(left.has(note), false, `${starter.slug}: ${note} was not said`)
    // nothing on the page is our example passed off as theirs: every line left is theirs, or in `added`
    const ours = new Set(starter.parts.flatMap((p) => p.notes))
    const examples = new Set(wordsOf(starter).filter((n) => ours.has(n.ids[0])).map((n) => flat(n.text)))
    for (const n of wordsOf(filled)) assert.ok(ours.has(n.ids[0]) ? !examples.has(flat(n.text)) : added.includes(flat(n.text)), `${starter.slug} ${n.ids[0]}: ${n.text}`)
  }
  const nothing = fillStarter(byName[0], {})
  assert.deepEqual(nothing.missing.filter((m) => m.needed).map((m) => m.id), byName[0].parts.filter((p) => p.needed).map((p) => p.id))
})

test('a menu with three dishes has three dishes on it, and three pictures', () => {
  const menu = byName.find((s) => s.kind === 'menu')
  const { starter } = fillStarter(menu, FILLS[menu.slug].bare)
  for (const { notes } of starter.pages) {
    const ids = notes.map((n) => n.ids[0])
    assert.deepEqual(ids.filter((id) => id.startsWith('dish_')), ['dish_1', 'dish_2', 'dish_3'])
    assert.deepEqual(ids.filter((id) => id.startsWith('piece_')), ['piece_1', 'piece_2', 'piece_3'])
  }
})

// Another alphabet is drawn in the fallback faces, which only a browser has: design-starters.spec.mjs fills those in.
test('long names, two lines of place, and the least there is to say: every word stays in its note, on the page, off the others, and can be read', async () => {
  for (const starter of byName) {
    for (const how of ['long', 'bare']) {
      const said = FILLS[starter.slug][how]
      const { starter: filled, missing } = fillStarter(starter, said)
      if (how === 'long') assert.deepEqual(missing, [], `${starter.slug}: the long words fill every part`)
      const { slate, pages: drawn } = drawStarter(filled)
      assert.ok(slate.nodes.length)
      // as filled in, not 60% longer again; smaller words are allowed, down to the least a printer takes
      const faults = (await checkStarter(filled)).filter((f) => / as made: |has no|is locked|group|on another/.test(f) && !/the canvas shrinks it|px to spare/.test(f))
      assert.deepEqual(faults, [], `${starter.slug}, ${how}`)
      assert.equal(drawn.length, starter.pages.length)
    }
  }
})

test('the headline somebody gives stands on every design they are shown, or is named as left out, also on one it was never meant for', async () => {
  const now = new Date('2026-12-28T18:00:00Z'), flat = (text) => String(text).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), lost = { offered: [], any: [] }
  for (const [kind, words, headline] of [['poster', 'Science fair, Thursday February 11, 6 to 8 pm, Maple Hill School gym', 'science fair'], ['flyer', 'Spring sale at Fern & Fig, March 6, 10 am to 4 pm, 20% off all plants, 210 Main Street', 'spring sale'], ['flyer', 'Science fair, Thursday February 11, 6 to 8 pm, Maple Hill School gym', 'science fair'], ['post', 'Spring sale starts March 6', 'spring sale'], ['post', 'We open Saturday, March 6, at 9 am, Fern Cafe', 'we open'], ['story', 'The new menu starts Monday', 'new menu']]) {
    const said = saidOf(words, now, kind), offered = startersFit(kind, words, now).names
    assert.ok(offered.length > 0, words)
    for (const name of new Set([...offered, ...starterNames(kind)])) {
      const one = wordStarter(await loadStarter(name), kind, said), shown = flat(one.starter.pages.find(({ shape }) => shape.id === one.page).notes.map(({ text }) => text ?? '').join(' ')), named = flat(one.left.join(' '))
      for (const word of headline.split(' ').filter((each) => each.length > 3)) if (!shown.includes(word) && !named.includes(word)) { lost.any.push(`${kind} ${name}: ${word}${one.filled ? '' : ' (example)'}`); if (offered.includes(name)) lost.offered.push(`${kind} ${name}: ${word}`) }
    }
  }
  assert.deepEqual(lost, { offered: [], any: [] })
})
