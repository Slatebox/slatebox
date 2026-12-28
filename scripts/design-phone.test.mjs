// The design studio on a phone: what a thumb needs, in the plain functions and the styles behind it. The same in a real
// browser: design-phone.spec.mjs. Run: node --test scripts/design-phone.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { besideControls, pageMostSeen, wordsOnPage } from '../web/app/imports/api/common/design/bar-place.mjs'

import { photoSpot, placePhotos } from '../web/app/imports/api/common/photos/photos.mjs'
import { canSendFile, sendFiles } from '../web/app/imports/api/client/send-link.mjs'
import { showAbove } from '../web/app/imports/ui/common/showPage.mjs'

const ui = (path) => readFileSync(new URL(`../web/app/imports/ui/${path}`, import.meta.url), 'utf8')

test('the bar of words low on a page does not lie under the zoom buttons and Undo of a phone', () => {
  const canvas = { left: 0, top: 84, right: 390, bottom: 807 }, bar = { width: 330, height: 60 }
  const undo = { left: 12, top: 745, right: 110, bottom: 795 }, zoom = { left: 232, top: 745, right: 378, bottom: 795 }
  const at = { left: 52, top: 700 }, covers = (p) => [undo, zoom].some((c) => p.left < c.right && p.left + bar.width > c.left && p.top < c.bottom && p.top + bar.height > c.top)
  assert.equal(covers(at), true, 'as it stood: Delete under the zoom buttons')
  const moved = { ...at, ...besideControls(at, bar, canvas, [undo, zoom]) }
  assert.equal(covers(moved), false)
  assert.ok(moved.top >= canvas.top && moved.left >= 0 && moved.left + bar.width <= canvas.right)
  assert.match(ui('components/stylebar/StyleBar.jsx'), /if \(place && \(own \|\| \(phone && ofDesign\)\)\) Object\.assign\(place, studio\.besideControls\(place, size, box, cornerControls\(\)\)\)/)
  // and it is shorter there: no Connect for what lies on a page
  assert.match(ui('pages/Canvas.jsx'), /const phoneConnectable = \(node\) => !\(designHere\(\) && node\?\.options\?\.pageId\) && connectableNote\(/)
})

test('on a phone the zoom buttons and Undo lie along the foot of a slate that has a page, a finger high, and nowhere else', () => {
  const css = ui('common/main.css'), rules = css.split('\n').filter((line) => line.startsWith('  #slateCanvas[data-has-page] .s'))
  assert.equal(rules.length, 6, rules.join('\n'))
  assert.ok(rules.every((line) => /^\s*#slateCanvas\[data-has-page\] \.(slatebox-zoom|sb-undo-redo)/.test(line)), 'each only on a slate with a page')
  assert.equal(rules.filter((line) => /button\{width:44px(!important)?;height:44px(!important)?\}/.test(line)).length, 2)
  const at = css.indexOf(rules[0]); assert.match(css.slice(0, at).match(/@media[^{]*\{(?![\s\S]*@media)/)[0], /max-width:599\.95px/)
})

test('under 390 px Fit gives its place in that row to who is here, with the 3D button in the row too', async () => {
  const { JSDOM } = await import('jsdom'), rule = ui('common/main.css').match(/@media\(max-width:389\.95px\)\{(#slateCanvas\[data-has-page\] \.slatebox-zoom-slider[^{]*)\{display:none!important\}\}/)?.[1]
  assert.ok(rule)
  // the row as the engine makes it on a phone (ZoomSlider.ts); 3D's part comes after it (SolidButton.jsx)
  const row = '<button>+</button><span class="slatebox-zoom-label">100%</span><button>−</button><div aria-hidden="true"></div><button>⤢</button>'
  for (const solid of ['', '<div class="sb-solid-switch" data-phone=""><button>3D</button></div>']) {
    const { document } = new JSDOM(`<div id="slateCanvas" data-has-page=""><div class="slatebox-zoom-slider">${row}${solid}</div></div>`).window
    assert.deepEqual([...document.querySelectorAll('button')].filter((one) => one.matches(rule)).map((one) => one.textContent), ['⤢'], solid ? 'with 3D' : 'without 3D')
    assert.ok(document.querySelector('[aria-hidden]').matches(rule), 'and the line beside it')
  }
})

/** The rules of a style sheet that stand in the media query `query`, as one string. */
const inMedia = (css, query) => css.split(query).slice(1).map((rest) => { let depth = 0; for (let i = 0; i < rest.length; i += 1) { if (rest[i] === '{') depth += 1; if (rest[i] === '}' && (depth -= 1) === 0) return rest.slice(0, i + 1) } return rest }).join('\n')

test('a phone held on its side: the zoom buttons and Undo are in their corners, a finger high, and no slider', () => {
  const rules = inMedia(ui('common/main.css'), '@media(min-width:600px) and (max-height:599.95px) and (pointer:coarse)')
  const right = Number(rules.match(/\.slatebox-zoom-slider\{right:(\d+)px!important/)?.[1])
  assert.ok(right <= 16, `in the corner itself, not beside a + that is not there: ${right}`)
  assert.match(rules, /\.slatebox-zoom-slider input\{display:none!important\}/)
  assert.match(rules, /:is\(\.slatebox-zoom-slider,\.sb-undo-redo\) button\{width:44px!important;height:44px!important\}/)
  // and in the strip that is left over Ask Slatebox there is none of them, half cut off
  assert.match(rules, /body\[data-talking\] :is\(\.slatebox-zoom-slider,\.sb-undo-redo,\[data-corner-presence\],\.slateboxjs-birdseye\)\{visibility:hidden\}/)
  assert.match(ui('pages/Canvas.jsx'), /toggleAttribute\('data-talking', Boolean\(conversationVisible\)\)/)
})

test('a phone held on its side: the conversation has room for a card, and Swap keeps its two sides and what is pressed next in sight', () => {
  const panel = ui('components/ConversationPanel.jsx'), swap = inMedia(ui('components/design/swap.css'), '@media (max-height: 500px)')
  // (chat that flows, 2026-12-27: the canvas keeps a strip while they talk and more of itself while it shows what waits, 300px at the most)
  assert.match(panel, /const short = '@media \(max-height:500px\)'/)
  assert.match(panel, /const lowHeight = `min\(300px, max\(130px, calc\(100dvh - \$\{previewRoom \? '220px \+ min\(40px, var\(--ask-more\)\)' : '180px'\} - /, 'the strip is for what is looked at, not for an empty canvas')
  assert.match(panel, /\[short\]:\{height:lowHeight\}/)
  assert.match(panel, /\[short\]:\{display:'flex',flexWrap:'wrap',alignItems:'center',[^\n]*'& > \.MuiInputBase-root':\{flex:'1 1 180px',width:'auto'\},'& > \[data-composer-row\]':\{flex:'0 1 auto',mt:0\}\}/, 'the box and its buttons are one row')
  assert.match(swap, /:is\(\.sb-swap-two, \.sb-swap-foot\) \{ position: sticky; top: 0;/)
  assert.match(ui('components/solid/solid-button.css'), /@media \(min-width: 600px\) \{ [^\n]*\[data-phone\]::before \{ display: none; \} \}/, 'no divider across a row of buttons')
})

test('the crop of a phone covers what is under it, and what is pressed shows no color of the browser', () => {
  const crop = ui('components/design/photo-shapes.css'), hidden = crop.match(/body:has\(> \.sb-crop-sheet\) :is\(([^)]*)\) \{ visibility: hidden; \}/)?.[1] ?? ''
  for (const under of ['.sb-canvas-bar', '.slatebox-zoom-slider', '.sb-undo-redo', '[data-corner-presence]']) assert.ok(hidden.includes(under), under)
  assert.match(ui('components/stylebar/bar.css'), /\.sb-style-layer, \.sb-sheet \{ -webkit-tap-highlight-color: transparent; \}/)
})

test('on a phone the bar of something on a page goes before a card that only suggests something', () => {
  // (restated 2026-12-27: it asked for the bar's place too, `at`, which the bar loses as soon as what waits moves the canvas:
  // scripts/phone-bar-stays-render.test.mjs)
  assert.match(ui('components/stylebar/StyleBar.jsx'), /useBottomTurn\('barInUse', Boolean\(phone && what && !spoken && \(ofDesign \|\| window\.innerHeight <= 500\)\)\)/)
})

test('words on a page are told from a note, a page, a photo and a drawing', () => {
  const words = { id: 'a', pageId: 'p', text: 'Wren' }
  assert.equal(wordsOnPage([words, { ...words, id: 'b' }]), true)
  for (const other of [{ text: 'Wren' }, { pageId: 'p', text: ' ' }, { ...words, image: '/x.jpg' }, { ...words, artwork: {} }, { ...words, page: { size: 'a4' } }]) assert.equal(wordsOnPage([words, other]), false, JSON.stringify(other))
  assert.equal(wordsOnPage([]), false)
})

/** An engine as showPage.mjs reads it: a canvas of 390 x 723 under a 84 px header, looking at `view`. */
const engineOf = (view) => {
  const el = { clientWidth: 390, clientHeight: 723, getBoundingClientRect: () => ({ left: 0, top: 84, right: 390, bottom: 807 }) }, zoom = () => 390 / view.width
  return { element: el, view, getZoom: zoom, canvas: { viewbox: () => view }, worldToClient: ({ x, y }) => ({ x: (x - view.x) * zoom(), y: 84 + (y - view.y) * zoom() }),
    panBy: ({ x, y }) => { view.x += x; view.y += y },
    fitToWidth: (r, pad, max) => { const width = Math.max(390 / Math.min(max, 10), r.width), height = (723 / 390) * width; Object.assign(view, { x: r.x + r.width / 2 - width / 2, y: r.height <= height ? r.y + r.height / 2 - height / 2 : r.y, width, height }) } }
}

test('a sheet about a page shows the whole page above it, and one about its words the words', () => {
  const page = { id: 'p', page: { size: 'invitation' }, xPos: 0, yPos: 0, width: 480, height: 672 }, low = { id: 'w', pageId: 'p', text: 'The orchard', xPos: 300, yPos: 600, width: 150, height: 40 }
  const start = { x: -40, y: -130, width: 560, height: (723 / 390) * 560 }
  const engine = engineOf({ ...start }), top = 340
  showAbove(engine, page, top)
  const a = engine.worldToClient({ x: 0, y: 0 }), b = engine.worldToClient({ x: 480, y: 672 })
  assert.ok(a.y >= 84 && b.y <= top && a.x >= 0 && b.x <= 390, JSON.stringify([a, b]))
  assert.ok(b.y - a.y > 180, 'as large as the room lets it')
  const words = engineOf({ ...start })
  showAbove(words, low, top)
  assert.ok(Math.abs(words.worldToClient({ x: 0, y: 640 }).y - (top - 16)) < 1)
  assert.equal(words.view.width, start.width, 'no other size')
  // in sight already: nothing moves
  const still = engineOf({ ...start }); showAbove(still, { ...low, yPos: 0 }, top); assert.deepEqual(still.view, start)
})

test('a photo added while a page is worked on lands on that page, also when the page was moved half out of sight', () => {
  const page = { id: 'p', page: { size: 'invitation' }, xPos: 0, yPos: 0, width: 480, height: 672 }, note = { id: 'n', xPos: 2000, yPos: 0, width: 200, height: 100 }
  const half = { x: -20, y: 420, width: 520, height: 960 }, photo = [{ width: 800, height: 600 }]
  assert.equal(placePhotos(photo, photoSpot([page, note], half), [page, note]).page, 'p')
  assert.equal(placePhotos(photo, photoSpot([page, note], { ...half, y: 620 }, [page]), [page, note]).page, 'p', 'selected, with only its foot in sight')
  // out of sight, a slate without pages, or the page only at the edge: the middle, as before
  const far = { x: 1800, y: -300, width: 520, height: 960 }
  assert.deepEqual(photoSpot([page, note], far, [page]), { x: 2060, y: 180 })
  assert.deepEqual(photoSpot([note], half), { x: 240, y: 900 })
  assert.deepEqual(photoSpot([page, note], { x: 420, y: 0, width: 900, height: 700 }), { x: 870, y: 350 })
})

test('the bar is out of sight under its own sheet and stays mounted: what was opened in the sheet stays open when the view moves', () => {
  const src = ui('components/stylebar/StyleBar.jsx')
  assert.match(src, /const covered = phone && ofDesign && Boolean\(phoneSheet\)/)
  // (restated 2026-12-27: the bar stays under every sheet of a phone, not only under a design's; phone-bar-stays-render.test.mjs)
  assert.match(src, /const stays = phone && Boolean\(phoneSheet\)/)
  assert.match(src, /\{what && \(stays \|\| !\(hidden && frame\?\.moving\)\) && \(/)
  assert.match(src, /visibility: hidden \|\| covered \? 'hidden' : 'visible'/)
  assert.match(src, /if \(!layer \|\| !bar \|\| !what \|\| spoken\) \{ call\?\.bar\(null\); set\(null\); return \}/)
})

test('a page added or copied from the bar is shown and chosen, on a phone and on a laptop', () => {
  const src = ui('components/design/PageBar.jsx')
  assert.match(src, /const another = async \(id\) => \{\s+await run\(id\)[\s\S]*?await selectPage\(slate, made\.options\.id\)/)
  assert.match(src, /if \(key === 'add' \|\| key === 'copy'\) return another\(`\$\{key\}Page`\)/)
  assert.match(src, /onClick=\{\(\) => another\('addPage'\)\}/)
  assert.doesNotMatch(src, /run\('(add|copy)Page'\)/)
})

test('photos added one after another to a page do not lie exactly over each other', () => {
  const page = { id: 'p', page: { size: 'invitation' }, xPos: 0, yPos: 0, width: 480, height: 672 }, view = { x: -40, y: -100, width: 560, height: 900 }
  const notes = [page], corners = new Set()
  for (let i = 0; i < 4; i += 1) {
    const { boxes: [box], page: on } = placePhotos([{ url: '/a.jpg', width: 1600, height: 1200 }], photoSpot(notes, view), notes)
    assert.equal(on, 'p')
    assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= 480 && box.y + box.height <= 672, 'wholly on the page')
    corners.add(`${box.x},${box.y}`)
    notes.push({ id: `i${i}`, pageId: 'p', image: '/a.jpg', xPos: box.x, yPos: box.y, width: box.width, height: box.height })
  }
  assert.equal(corners.size, 4)
})

test('the bar of a part of a page goes beside the small map on a small laptop, also when it is off the page already', () => {
  const canvas = { left: 0, top: 80, right: 1020, bottom: 768 }, map = { left: 808, top: 90, right: 1010, bottom: 240 }
  const place = { left: 125, top: 92 }, bar = { width: 690, height: 44 }
  assert.deepEqual(besideControls(place, bar, canvas, [map]), { left: 110 })
  const src = readFileSync(new URL('../web/app/imports/ui/components/stylebar/StyleBar.jsx', import.meta.url), 'utf8')
  assert.match(src, /Object\.assign\(place, studio\.offPage\(place, size, box, page\)\)\s+Object\.assign\(place, studio\.besideControls\(place, size, box, \[\.\.\.cornerControls\(\), \.\.\.smallMap\(\)\]\)\)/)
})

test('the page looked at is the one that takes the most of the screen', () => {
  const [a, b] = [0, 600].map((x, i) => ({ id: 'ab'[i], page: { size: 'post' }, xPos: x, yPos: 0, width: 480, height: 600 }))
  assert.equal(pageMostSeen([a, b], { x: 0, y: 0, width: 700, height: 900 }).id, 'a')
  assert.equal(pageMostSeen([a, b], { x: 500, y: 0, width: 700, height: 900 }).id, 'b')
  assert.equal(pageMostSeen([a, b], { x: 0, y: 550, width: 700, height: 900 }), null, 'only its edge')
  assert.equal(pageMostSeen([{ id: 'n', xPos: 0, yPos: 0, width: 900, height: 900 }], { x: 0, y: 0, width: 700, height: 900 }), null)
})

test('a picture is sent with the phone\'s own share sheet, only where it takes files, and a press that no longer counted is asked again', async () => {
  const nav = (more = {}) => ({ share: async () => {}, canShare: ({ files }) => files?.length > 0, ...more })
  assert.equal(canSendFile('image/png', nav()), true)
  for (const none of [undefined, {}, nav({ canShare: undefined }), nav({ canShare: ({ files }) => !files }), nav({ canShare() { throw new Error('no') } })]) assert.equal(canSendFile('image/png', none ?? {}), false)
  const failing = (name) => nav({ share: async () => { throw Object.assign(new Error(name), { name }) } })
  assert.equal(await sendFiles([1], nav()), 'sent')
  assert.equal(await sendFiles([1], failing('AbortError')), 'cancelled')
  assert.equal(await sendFiles([1], failing('NotAllowedError')), 'again')
  assert.equal(await sendFiles([1], failing('DataError')), 'failed')
})
