// Every page of every finished design, in every size, with the words it was drawn with and with somebody's own: nothing lies on a word,
// crosses an edge of color it cannot be read on, hangs off the page or came loose. And that the check itself sees each of these.
import assert from 'node:assert/strict'
import test from 'node:test'
import * as design from 'slateboxjs/design'
import * as content from 'slateboxjs/design/content'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { act, sizeRefused, sizesRefused } from '../web/app/imports/api/common/design/act.mjs'
import { gridOf, isPlain, stretchedTo } from '../web/app/imports/api/common/design/paint-grid.mjs'
import { boxOf, kindOf, readPages } from '../web/app/imports/api/common/design/pages.mjs'
import { trulyFound } from '../web/app/imports/api/common/design/letters-clear.mjs'
import { inkOf } from '../web/app/imports/api/common/design/room.mjs'
import { SIZES, pageChange } from '../web/app/imports/api/common/design/sizes.mjs'
import { designMeasure, designReach } from '../web/app/server/design/words-width.mjs'
import { starterNames } from '../web/app/imports/api/common/make/starters.mjs'
import { KINDS, SAID, allPairs, designOn, drawnAs, placeFaults, resized } from './design-resized.mjs'
import { pageWords } from './design-starters-still.mjs'
import { wordFaults } from './make-pages.mjs'

const { checkPage, loadContent } = design
await loadContent()
await pageWords()

const worded = (page) => page.parts.filter((o) => String(o.text ?? '').trim())
/** The only sizes that are not made, by design, page and size: a line would have no room in letters large enough to print, or the picture would be a strip. */
const NOT_MADE = new Set(['a-lot Wide sticker', 'a-lot Wide bookmark', 'long-lunch Wide bookmark', 'empty-seat Letter bookmark', 'empty-seat A4 bookmark', 'house-number Front banner', 'house-number Front ticket', 'house-number Front bookmark', 'house-number Front, Europe banner', 'house-number Front, Europe ticket', 'house-number Front, Europe bookmark', 'house-number Front door-hanger', 'house-number Front, Europe door-hanger'])
const refused = new Set()
let pages = 0
for (const kind of KINDS) for (const name of starterNames(kind)) test(`${name} as ${kind}: clean in all ${SIZES.length} sizes`, async () => {
  const bad = []
  for await (const { text, size, was, now, faults } of allPairs({ kinds: [kind], only: [name], everyPage: true })) {
    pages += 1
    // (a size is made with every line somebody wrote, or it is not made and says why)
    if (!now) {
      const key = `${name} ${was.name} ${size.id}`
      refused.add(key)
      if (!NOT_MADE.has(key) || !/there is no room for “.+” in letters large enough to print|cuts this picture to a strip/.test(faults[0])) bad.push(`${key} “${text.slice(0, 20)}”: ${faults}`)
      continue
    }
    const gone = worded(was).filter((o) => !now.parts.some((one) => one.partName === o.partName && String(one.text ?? '').replace(/\s+/g, ' ').trim() === String(o.text).replace(/\s+/g, ' ').trim()))
    if (gone.length) bad.push(`${was.name} “${text.slice(0, 20)}” ${size.id}: without “${gone.map((o) => o.text).join('”, “')}”`)
    if (faults.length) bad.push(`${was.name} “${text.slice(0, 20)}” ${size.id}: ${faults.join('; ')}`)
    // (one ground under it all, and on paper no letters smaller than 6 points)
    if (now.parts.some(({ partName }) => partName === 'Panel')) bad.push(`${was.name} ${size.id}: a box in a second shade`)
    if (now.size.unit !== 'px') for (const o of now.parts) if (String(o.text ?? '').trim() && Number(o.fontSize) < 7.9) bad.push(`${was.name} “${text.slice(0, 20)}” ${size.id}: ${o.partName} in ${(o.fontSize * 0.75).toFixed(1)} pt`)
  }
  assert.deepEqual(bad, [])
})
test('all of them were looked at', () => {
  assert.ok(SIZES.length >= 25 && KINDS.length >= 8, `${SIZES.length} sizes, ${KINDS.length} kinds`)
  assert.ok(pages > 9000, String(pages))
  for (const kind of KINDS) assert.ok(SAID[kind]?.length > 1, kind)
  assert.deepEqual([...NOT_MADE].filter((key) => !refused.has(key)), [], 'made now: take it off the list')
})

const svg = (marks, view = '0 0 100 100') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${view}">${marks}</svg>`
const page = { id: 'p', text: '', sbRole: 'background', xPos: 0, yPos: 0, width: 1000, height: 1000, backgroundColor: '#ffffff', page: { v: 1, unit: 'px', w: 1000, h: 1000 }, pageName: 'Post' }
const drawing = (id, [x, y, width, height], marks) => ({ id, partName: id, text: '', pageId: 'p', xPos: x, yPos: y, width, height, backgroundColor: 'transparent', svgContent: svg(marks), artwork: { svg: svg(marks), fit: 'fill' } })
const line = (id, text, [x, y, width, height], fontSize, color) => ({ id, partName: id, text, pageId: 'p', xPos: x, yPos: y, width, height, fontSize, fontFamily: 'Inter', textXAlign: 'left', textYAlign: 'middle', backgroundColor: 'transparent', foregroundColor: color })
const read = (...parts) => { const nodes = [page, ...parts].map((options) => ({ options })); return { nodes, page: readPages(nodes)[0] } }
const faultsOf = (...parts) => { const { nodes, page: one } = read(...parts); return wordFaults(drawnAs(nodes, one)) }

test('the check sees a line that crosses an edge of color, and one that lies dark on dark', () => {
  const title = line('Title', 'Yard sale', [60, 60, 800, 160], 120, '#111111'), half = drawing('Half', [0, 500, 500, 500], '<rect width="100" height="100" fill="#1c1c1c"/>')
  assert.deepEqual(faultsOf(half, title, line('Day', 'Saturday, March 6', [40, 300, 500, 60], 36, '#111111')), [])
  assert.match(faultsOf(half, title, line('Day', 'Saturday, March 6, at 9 am', [350, 700, 600, 60], 36, '#111111')).join(), /Saturday.*cannot be read on #1c1c1c/)
  // (a color that can be read on both, still cut by the line between them)
  const gray = drawing('Half', [0, 500, 1000, 230], '<rect width="100" height="100" fill="#dddddd"/>')
  assert.match(faultsOf(gray, title, line('Day', 'Saturday, March 6, at 9 am', [60, 700, 600, 60], 36, '#111111')).join(), /Saturday.*across an edge of color/)
  assert.match(faultsOf(drawing('All', [0, 0, 1000, 1000], '<rect width="100" height="100" fill="#141414"/>'), title).join(), /Yard sale.*cannot be read/)
})
test('the check sees a thing come loose, a drawing that ends in a line, a band that no longer spans, and words at the edge', () => {
  const cup = '<circle cx="50" cy="50" r="49" fill="#225577"/>', band = '<rect width="100" height="100" fill="#cc4422"/>', words = line('Day', 'Saturday', [100, 60, 400, 60], 40, '#111111')
  const was = read(drawing('Band', [0, 800, 1000, 200], band), drawing('Cup', [300, 500, 300, 320], cup), words).page
  assert.deepEqual(placeFaults(was, was), [])
  const now = (...parts) => placeFaults(was, read(...parts).page).join('; ')
  assert.match(now(drawing('Band', [0, 800, 1000, 200], band), drawing('Cup', [300, 300, 300, 320], cup), words), /came loose/)
  assert.match(now(drawing('Band', [0, 700, 1000, 200], band), drawing('Cup', [300, 500, 300, 320], cup), words), /Band ends in a line inside the page \(bottom\)/)
  assert.match(now(drawing('Band', [0, 800, 700, 200], band), drawing('Cup', [300, 500, 300, 320], cup), words), /Band no longer reaches from side to side/)
  assert.match(now(drawing('Band', [0, 800, 1000, 200], band), drawing('Cup', [300, 500, 300, 320], cup), line('Day', 'Saturday', [0, 60, 400, 60], 40, '#111111')), /Saturday.* from the edge/)
})

test('what a drawing covers of its box, and the sides it is cut at', () => {
  const box = { width: 200, height: 200 }, of = (marks) => gridOf({ svg: svg(marks), fit: 'meet' }, box)
  const whole = of('<circle cx="50" cy="50" r="49.9" fill="#112233"/>'), cut = of('<circle cx="100" cy="50" r="40" fill="#112233"/>')
  assert.deepEqual(whole.ends, { left: false, right: false, top: false, bottom: false }, 'a round thing that only touches the sides')
  assert.deepEqual(cut.ends, { left: false, right: true, top: false, bottom: false })
  assert.ok(Math.abs(cut.ink.x - 0.6) < 0.03 && cut.ink.x + cut.ink.width === 1, JSON.stringify(cut.ink))
  // a line drawn off the side of it, and a wash of color too faint to hide anything
  assert.equal(of('<path d="M10 50H100" stroke="#000000" stroke-width="4" fill="none"/>').ends.right, true)
  const wash = of('<rect x="50" width="50" height="100" fill="#cc8800" fill-opacity="0.16"/><circle cx="75" cy="50" r="10" fill="#112233"/>')
  assert.equal(wash.ends.right, true)
  assert.equal(wash.at[wash.n * 28 + 30], null, 'words over it are read on the page')
})
test('a frame in another shape keeps its lines as far from every edge', () => {
  const frame = svg('<rect x="4" y="4" width="92" height="92" fill="none" stroke="#887744" stroke-width="1"/>')
  assert.ok(isPlain(frame) && !isPlain(svg('<path d="M0 0C1 2 3 4 5 6S7 8 9 1Z" fill="#111111"/>'.repeat(9))))
  const wide = stretchedTo({ svg: frame, fit: 'meet' }, { width: 500, height: 500 }, { width: 1500, height: 500 }, 1)
  assert.match(wide.svg, /viewBox="0 0 300 100"/)
  assert.match(wide.svg, /<rect x="4" y="4" width="292" height="92"|(?=.*x="4")(?=.*y="4")(?=.*width="292")(?=.*height="92")/)
})

test('one size after another on the same page: no word is cut or lost, and no panel is left over from a shape it had', async () => {
  for (const [name, kind] of [['reef-knot', 'invitation'], ['evening', 'invitation'], ['paper-shapes', 'post'], ['bunday', 'post']]) {
    const made = await designOn(kind, name, SAID[kind][1])
    let slate = { options: {}, nodes: made.nodes }, n = 0
    const id = made.pages[0].id
    for (const to of ['square', 'wide', 'story', 'letter-wide', 'post']) {
      const out = act('size', { page: pageChange(SIZES.find((one) => one.id === to)) }, { slate, target: { page: id }, newId: () => `${to}${n += 1}` })
      slate = applyPlanToJSON(slate, { message: 'Size', operations: out.ops }).slate
      const now = readPages(slate.nodes).find((one) => one.id === id), panels = now.parts.filter(({ partName }) => partName === 'Panel')
      assert.deepEqual(wordFaults(drawnAs(slate.nodes, now)), [], `${name} ${to}`)
      assert.ok(panels.length < 2, `${name} ${to}`)
      for (const panel of panels) { const b = boxOf(panel); assert.ok(b.height >= now.box.height - 1 || b.width >= now.box.width - 1, `${name} ${to}: the panel fits this shape`) }
    }
  }
})
test('small print stays large enough to read in a small size', async () => {
  const made = await designOn('invitation', 'toasted', SAID.invitation[1])
  for (const id of ['business-card-us', 'a6', 'story']) {
    const size = SIZES.find((one) => one.id === id), { ops } = act('size', { page: pageChange(size) }, { slate: { nodes: made.nodes }, target: { page: made.pages[0].id } })
    const now = readPages(applyPlanToJSON({ options: {}, nodes: structuredClone(made.nodes), associations: [] }, { message: 'Size', operations: ops }).slate.nodes)[0], words = now.parts.filter((o) => String(o.text ?? '').trim())
    const least = Math.min(...words.map((o) => o.fontSize)), was = Math.min(...made.pages[0].parts.filter((o) => String(o.text ?? '').trim()).map((o) => o.fontSize))
    assert.ok(least >= Math.min(8 * 0.5 * (96 / 72), was), `${id}: ${least}`)
    assert.ok(words.every((o) => inkOf(o).width > 0))
  }
})
test('lines close under each other are not said to be on top of each other, and lines that are still are', async () => {
  await loadContent()
  const issues = (nodes, id) => { const checked = checkPage({ nodes }, id, { measure: designMeasure }), left = trulyFound(checked.issues, new Map(nodes.map(({ options }) => [options.id, options])), { design, content, measure: designMeasure, reach: designReach }), over = (list) => list.filter(({ code }) => code === 'overlap').map(({ message }) => message); return { was: over(checked.issues), now: over(left), rest: left.filter(({ code }) => code !== 'overlap').length === checked.issues.filter(({ code }) => code !== 'overlap').length } }
  for (const [kind, name, id] of [['invitation', 'ruin-the-cloth', 'post'], ['invitation', 'reef-knot', 'post'], ['invitation', 'hat-dinosaur', 'wide']]) {
    let seen = 0
    for await (const { size, now } of allPairs({ kinds: [kind], only: [name] })) {
      if (size.id !== id || !now) continue
      const nodes = [{ options: now.options }, ...now.parts.map((options) => ({ options }))], { was, now: left, rest } = issues(nodes, now.id)
      seen += was.length
      assert.deepEqual(left, [], `${name} ${id}`); assert.ok(rest)
      // the time set right on the day
      const day = now.parts.find(({ partName }) => partName === 'Day'), onIt = nodes.map(({ options }) => ({ options: options.partName === 'Time' ? { ...options, yPos: day.yPos, xPos: day.xPos, height: day.height, textYAlign: day.textYAlign, textXAlign: day.textXAlign } : options }))
      assert.ok(issues(onIt, now.id).now.some((message) => / on top of each other\.$/.test(message)), `${name} ${id}: two lines on each other are said`)
    }
    assert.ok(seen > 0, `${name} ${id}: the check alone says it`)
  }
})

const sizeOf = (id) => SIZES.find((one) => one.id === id), partOf = (one, name) => one.parts.find(({ partName }) => partName === name)
test('a headline inside its drawing stays inside it in a wide shape: the open zipper', async () => {
  const made = await designOn('flyer', 'unzipped', '')
  for (const id of ['wide', 'banner', 'postcard', 'business-card-us', 'business-card-eu']) {
    const { page: now } = resized(made, made.pages[0], sizeOf(id)), zipper = boxOf(partOf(now, 'Zipper')), head = inkOf(partOf(now, 'What')), middle = (head.x + head.width / 2 - now.box.x) / now.box.width
    assert.ok(zipper.x <= now.box.x + 1 && zipper.x + zipper.width >= now.box.x + now.box.width - 1, `${id}: it opens over the whole page`)
    assert.ok(middle > 0.25 && middle < 0.75, `${id}: ${middle}`)
  }
})
test('a picture that ran off the right of its page stands at the right of a wide one, and is cut nowhere else', async () => {
  for (const [kind, name, part] of [['flyer', 'empty-seat', null], ['post', 'first-bowls', 'Bowl']]) {
    const made = await designOn(kind, name, ''), { page: now } = resized(made, made.pages[0], sizeOf('wide')), art = now.parts.filter((o) => o.svgContent && (!part || o.partName === part)).map(boxOf), head = now.parts.filter((o) => String(o.text ?? '').trim() && !o.svgContent).sort((a, b) => b.fontSize - a.fontSize)[0]
    assert.ok(Math.max(...art.map((b) => b.x + b.width)) >= now.box.x + now.box.width - 1, name)
    assert.ok(inkOf(head).x + inkOf(head).width < Math.min(...art.map((b) => b.x)) + 1, `${name}: the words are beside it`)
    assert.ok(!now.parts.some((o) => /id="soft-/.test(o.svgContent ?? '')), name)
  }
})
const listed = (page) => { const steps = sizesRefused(page, SIZES); for (;;) { const { done, value } = steps.next(); if (done) return value } }
test('a page that takes no other size says so once for the whole list, in the words a press says', async () => {
  const { nodes, pages: [page] } = await designOn('flyer', 'gym-planets', ''), press = (one) => act('size', { page: pageChange(SIZES[1]) }, { slate: { nodes: [{ options: one.options }, ...one.parts.map((options) => ({ options }))] }, target: { page: one.id } })
  const locked = { ...page, parts: page.parts.map((o, i) => (i ? o : { ...o, isLocked: true })) }, sheet = { ...page, options: { ...page.options, isLocked: true } }, line = page.parts.find((o) => o.text)
  const many = { ...page, parts: [...page.parts, ...Array.from({ length: 48 - page.parts.length }, (_, i) => ({ ...line, id: `more-${i}` }))] }
  for (const [one, says] of [[locked, /is locked, and another size moves everything\. Unlock it first/], [sheet, /^The page is locked/], [many, /^This page has 48 parts, more than I can lay out again/]]) {
    const { all, by } = listed(one)
    assert.match(all, says); assert.deepEqual(by, {})
    assert.equal(sizeRefused(one, SIZES[1]), all)
    assert.equal(press(one).say, all); assert.equal(press(one).ops, undefined)
  }
  assert.ok(nodes.length)
})
test('the size list says before a press what a press would say: gray with the reason, or made', async () => {
  for (const [kind, name, none] of [['flyer', 'empty-seat', { bookmark: /^Too small for every line$/ }], ['business-card', 'house-number', { banner: /^Cuts this picture to a strip$/, ticket: /strip$/, bookmark: /strip$/, 'door-hanger': /strip$/ }], ['flyer', 'gym-planets', {}]]) {
    const { nodes, pages } = await designOn(kind, name, ''), [page] = pages, before = structuredClone(page), { all, by } = listed(page)
    assert.equal(all, null)
    for (const size of SIZES) {
      const why = by[size.id], pressed = act('size', { page: pageChange(size) }, { slate: { nodes }, target: { page: page.id } })
      assert.equal(Boolean(why), Boolean(pressed.small), `${name} ${size.id}: ${why} / ${pressed.say}`)
      assert.equal(Boolean(why), Boolean(sizeRefused(page, size)), 'a size typed by hand is told the same')
      if (why || none[size.id]) assert.match(String(why), none[size.id] ?? /never/, `${name} ${size.id}`)
    }
    assert.deepEqual(page, before, 'asking changes nothing')
  }
})
test('on a small card a short day stays on its line, every line is on it, and a size without room for one is not made and says which', async () => {
  const on = (made, ids) => act('sizes', { sizes: ids.map((id) => ({ name: sizeOf(id).name, page: pageChange(sizeOf(id)) })) }, { slate: { nodes: made.nodes }, target: { page: made.pages[0].id }, newId: (() => { let n = 0; return () => `new-${n += 1}` })() })
  const pagesOn = (made, out) => readPages(applyPlanToJSON({ options: {}, nodes: structuredClone(made.nodes) }, { message: 'Sizes', operations: out.ops }).slate.nodes)
  const texts = (page) => worded(page).map(({ text }) => String(text).replace(/\s+/g, ' ')).sort()
  // a business card, a sticker and a bookmark hold every line, the name of the school too, and the day is on one
  const made = await designOn('flyer', 'gym-planets', ''), out = on(made, ['business-card-us', 'sticker', 'bookmark']), now = pagesOn(made, out)
  assert.deepEqual([out.pages.length, out.small], [3, undefined], out.say)
  for (const id of out.pages) assert.deepEqual(texts(now.find((page) => page.id === id)), texts(made.pages[0]))
  const day = partOf(now.find(({ id }) => id === out.pages[0]), 'Day')
  assert.ok(inkOf(day).height < day.fontSize * 1.3, 'the day on one line')
  // one that can't: the others are made, and the reply names each line it has no room for. The page it was asked from is as it was
  const seat = await designOn('flyer', 'empty-seat', ''), both = on(seat, ['ticket', 'bookmark']), after = pagesOn(seat, both)
  assert.deepEqual([both.pages.length, both.small, after.length], [1, ['bookmark'], seat.pages.length + 1])
  assert.match(both.say, /^A ticket .*beside yours\. A bookmark is too small for every line of this page: there is no room for “.+” in letters large enough to print\. So I didn’t make that one\. The first page stays as it is\.$/)
  assert.deepEqual(texts(after.find(({ id }) => id === seat.pages[0].id)), texts(seat.pages[0]))
  // alone, it changes nothing at all; and the page itself is not made that size either
  const alone = on(seat, ['bookmark']), itself = act('size', { page: pageChange(sizeOf('bookmark')) }, { slate: { nodes: seat.nodes }, target: { page: seat.pages[0].id } })
  assert.deepEqual([alone.ops, alone.pages, itself.ops], [undefined, undefined, undefined])
  assert.match(alone.say, /So I made no other page\.$/)
  assert.match(itself.say, /there is no room for “.+So the page is as it was\.$/)
})
test('on a business card the words are one list with one left edge: the day, its hours and the place follow each other', async () => {
  const zipper = resized(...await (async () => { const made = await designOn('flyer', 'unzipped', ''); return [made, made.pages[0], sizeOf('business-card-us')] })()).page
  const down = zipper.parts.filter((o) => String(o.text ?? '').trim() && !o.svgContent).sort((a, b) => inkOf(a).y - inkOf(b).y), at = (name) => down.findIndex(({ partName }) => partName === name)
  assert.equal(at('Time'), at('Day') + 1, down.map(({ partName }) => partName).join(', '))
  assert.equal(at('Place'), at('Time') + 1, down.map(({ partName }) => partName).join(', '))
  const knot = await designOn('invitation', 'reef-knot', ''), card = resized(knot, knot.pages[0], sizeOf('business-card-us')).page, words = card.parts.filter((o) => String(o.text ?? '').trim() && !o.svgContent), edges = words.map((o) => inkOf(o).x)
  assert.ok(knot.pages[0].parts.some(({ textXAlign }) => textXAlign === 'right'), 'on its own page some of them end at the right')
  assert.deepEqual([...new Set(words.map(({ textXAlign }) => textXAlign))], ['left'])
  assert.ok(Math.max(...edges) - Math.min(...edges) < 1, edges.join(', '))
})
test('over a band that runs from side to side a headline joins whole lines in a wide shape, and keeps them in a tall one', () => {
  const awning = drawing('Awning', [0, 700, 1000, 80], '<rect width="100" height="100" fill="#cc4422"/>'), said = 'We open\nSaturday,\nMarch 6,\nat 9 am,\nFern Cafe'
  const made = read({ ...awning, artwork: { ...awning.artwork, fit: 'none' } }, { ...line('Title', said, [60, 60, 700, 600], 100, '#111111'), lineHeight: 1.08 })
  made.pages = [made.page]
  for (const [id, rows] of [['wide', 3], ['banner', 2], ['story', 5]]) {
    const { page: now } = resized(made, made.page, sizeOf(id)), title = partOf(now, 'Title')
    assert.ok(title.text.split('\n').length <= rows, `${id}: ${title.text}`)
    assert.equal(title.text.replaceAll('\n', ' '), said.replaceAll('\n', ' '), 'every word, in its order')
    if (id === 'story') assert.equal(title.text, said)
    else assert.ok(inkOf(title).width > now.box.width * 0.45, `${id}: ${inkOf(title).width / now.box.width}`)
  }
  assert.equal(partOf(made.page, 'Title').text, said, 'the page it was made from is as it was')
})

test('words on a plate stay well inside its rim in every size, and on a small card made from a story the plate is as high as the card', async () => {
  // how far out the corner of a line reaches, 1 being the rim
  const reach = (page, o) => { const plate = boxOf(page.parts.find(({ partName }) => partName === 'Plate')), ink = inkOf(o); return Math.max(...[ink.x, ink.x + ink.width].flatMap((x) => [ink.y, ink.y + ink.height].map((y) => Math.hypot((x - plate.x - plate.width / 2) / (plate.width / 2), (y - plate.y - plate.height / 2) / (plate.height / 2))))) }
  for (const [kind, text] of [['story', ''], ['story', 'The new menu starts Monday'], ['post', '']]) {
    const one = await designOn(kind, 'long-lunch', text)
    for (const size of SIZES) {
      const { page } = resized(one, one.pages[0], size)
      if (!page) continue
      for (const o of worded(page)) assert.ok(reach(page, o) < 0.87, `${kind} on ${size.id}: ${o.partName} reaches ${reach(page, o).toFixed(2)} of the way to the rim`)
      if (kind !== 'story' || !['business-card-us', 'business-card-eu', 'ticket', 'label'].includes(size.id)) continue
      const plate = boxOf(page.parts.find(({ partName }) => partName === 'Plate'))
      assert.ok(plate.height > page.box.height * 0.78, `${size.id}: the plate is ${plate.height} of ${page.box.height}`)
      assert.equal(worded(page).length, worded(one.pages[0]).length, `${size.id}: every line is on it`)
    }
  }
})

test('a wide size made from a square or tall page is filled: no group in the middle of nothing, and no line lost', async () => {
  const inkFor = (o) => { const b = boxOf(o); if (kindOf(o) === 'words') return inkOf(o); const grid = kindOf(o) === 'drawing' && gridOf({ svg: o.svgContent, fit: o.artwork?.fit, align: o.artwork?.align }, b); return grid ? { x: b.x + grid.ink.x * b.width, y: b.y + grid.ink.y * b.height, width: grid.ink.width * b.width, height: grid.ink.height * b.height } : b }
  const found = []
  for (const [kind, name] of [['story', 'quiet-frame'], ['card', 'quiet-frame'], ['flyer', 'quiet-frame'], ['post', 'long-lunch'], ['story', 'long-lunch'], ['post', 'first-bowls'], ['story', 'first-bowls'], ['menu', 'big-words'], ['menu', 'paper-shapes'], ['invitation', 'evening']]) for (const text of SAID[kind].slice(0, 2)) {
    const one = await designOn(kind, name, text), was = one.pages[0]
    for (const size of SIZES) {
      const { page } = resized(one, was, size)
      if (!page || page.box.width < page.box.height * 1.2) continue
      for (const o of worded(was)) if (!worded(page).some(({ partName }) => partName === o.partName)) found.push(`${kind} ${name} on ${size.id}: without “${o.text}”`)
      const inks = page.parts.map((o) => [o, inkFor(o)]).filter(([, ink]) => ink.width < page.box.width * 0.93), bands = page.parts.filter((o) => kindOf(o) !== 'words' && inkFor(o).width >= page.box.width * 0.93 && inkFor(o).height < page.box.height * 0.6)
      const left = Math.min(...inks.map(([, ink]) => ink.x)) - page.box.x, right = page.box.x + page.box.width - Math.max(...inks.map(([, ink]) => ink.x + ink.width)), high = Math.max(...inks.map(([, ink]) => ink.y + ink.height)) - Math.min(...inks.map(([, ink]) => ink.y))
      // (over an awning, or under a band of shapes, the height is what that leaves)
      const room = page.box.height - bands.reduce((sum, o) => sum + Math.max(0, Math.min(inkFor(o).y + inkFor(o).height, page.box.y + page.box.height) - Math.max(inkFor(o).y, page.box.y)), 0)
      if (Math.min(left, right) > page.box.width / 3 && high < room * 0.6) found.push(`${kind} ${name} on ${size.id}: ${(high / room).toFixed(2)} of the height, a third empty on both sides`)
    }
  }
  assert.deepEqual(found, [])
})
test('a square keeps the arrangement of its upright page: the picture stays large, not small in a corner', async () => {
  const found = []
  for (const [kind, name] of [['invitation', 'reef-knot'], ['invitation', 'toasted'], ['invitation', 'full-bloom'], ['card', 'wont-forget'], ['flyer', 'gym-planets']]) for (const text of SAID[kind].slice(0, 2)) {
    const one = await designOn(kind, name, text), was = one.pages[0], { page } = resized(one, was, sizeOf('square'))
    const share = (of) => Math.max(...of.parts.filter((o) => kindOf(o) === 'drawing').map((o) => Math.min(boxOf(o).width, of.box.width) / of.box.width))
    if (share(page) < share(was) * 0.75) found.push(`${kind} ${name} “${text.slice(0, 12)}”: its picture takes ${share(page).toFixed(2)} of the width, ${share(was).toFixed(2)} before`)
  }
  assert.deepEqual(found, [])
})
test('a saying that grows line by line keeps its air at the side in every size', async () => {
  const found = []
  for (const text of ['Never stop learning', 'Start before you are ready', 'Be kind to yourself', 'Rest is work too', 'Do small things with great love']) for await (const { was, size, now, faults } of allPairs({ kinds: ['story'], only: ['a-lot'], said: { story: [text] }, everyPage: true })) if (!now || faults.length) found.push(`${text}, ${was.name} ${size.id}: ${faults}`)
  assert.deepEqual(found, [])
})
test('a bookmark is filled from its head to its foot, and picture and words are never a small block in the middle of it', async () => {
  const found = []
  for (const [kind, name] of [['invitation', 'reef-knot'], ['invitation', 'toasted'], ['invitation', 'one-more-peg'], ['flyer', 'gym-planets'], ['poster', 'gym-planets'], ['post', 'pistachio-bar'], ['story', 'pistachio-bar']]) for (const text of SAID[kind].slice(0, 2)) {
    const one = await designOn(kind, name, text), { page } = resized(one, one.pages[0], sizeOf('bookmark')), words = worded(page).map((o) => inkOf(o))
    const wide = Math.max(...words.map((ink) => ink.x + ink.width)) - Math.min(...words.map((ink) => ink.x)), head = Math.max(...worded(page).map((o) => Number(o.fontSize)))
    if (wide < page.box.width * 0.6) found.push(`${kind} ${name} “${text.slice(0, 12)}”: its words take ${(wide / page.box.width).toFixed(2)} of the width`)
    // (their whole line may be the page's only one: nothing stands out on the page it is made from either)
    if (worded(one.pages[0]).length > 1 && worded(page).filter((o) => Number(o.fontSize) === head).length === worded(page).length) found.push(`${kind} ${name}: no line stands out`)
  }
  assert.deepEqual(found, [])
})
test('short lines of a headline join evenly, and stand clear of the line of a frame', async () => {
  const one = await designOn('invitation', 'quiet-frame', SAID.invitation[1]), { page } = resized(one, one.pages[0], SIZES.find(({ id }) => id === 'business-card-us'))
  const head = page.parts.reduce((most, o) => (Number(o.fontSize) > Number(most.fontSize ?? 0) && String(o.text ?? '').trim() ? o : most), {}), ink = inkOf(head)
  assert.ok(ink.x - page.box.x > page.box.height * 0.15 && page.box.x + page.box.width - ink.x - ink.width > page.box.height * 0.15)
  const post = await designOn('post', 'paper-shapes', SAID.post[1]), { page: card } = resized(post, post.pages[0], SIZES.find(({ id }) => id === 'postcard'))
  const long = card.parts.find(({ text }) => /We open/.test(text ?? '')).text.split('\n').map((line) => line.length)
  assert.ok(long.length === 5 || long.slice(0, -1).every((n) => n >= Math.max(...long) * 0.6), long.join())
})
