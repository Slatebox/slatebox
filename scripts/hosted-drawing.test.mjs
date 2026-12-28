// A slate's SVG for its hosted link (server/common/hosted-drawing.mjs): a note's drawing that is more than a slate can draw
// at once is left out, the answer says so, and everything else is there.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { sanitizeExportSvg } from '../web/app/imports/api/common/export-svg-sanitize.mjs'
import { PictureTooMuch, hostedDrawing } from '../web/app/server/common/hosted-drawing.mjs'
import { drawingTree, roughParts } from '../web/app/imports/api/common/drawing-parts.mjs'
import { finish } from '../web/app/imports/api/common/steps.mjs'
import { drawnParts } from '../web/app/imports/api/common/svg-parts.mjs'
import { OVER, UNDER, WAYS } from './drawing-samples.mjs'

const slate = (inner) => `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="600"><rect data-background="" width="900" height="600" fill="#fff"/><g class="viewport">${inner}</g></svg>`
const inside = (svg, id) => svg.replace(/^<svg[^>]*>|<\/svg>$/g, '').replace(/"(#?)s"/g, `"$1s${id}"`)
const note = (id, drawing) => `<g data-node-id="${id}"><rect width="9" height="9"/>${inside(drawing, id)}</g>`
const LEFT = "can't be read, so"

test("a hosted slate leaves out the note's drawing that is too much, says so, and keeps the rest", async () => {
  const [before, after] = [note('a', UNDER), '<g data-node-id="c"><text>Later &amp; more</text></g><path d="M0 0h9"/>']
  const { svg, left } = await hostedDrawing(slate(before + note('b', OVER) + after))
  assert.equal(svg, sanitizeExportSvg(slate(before + after)).svg)
  assert.equal(left, "1 drawing can't be read, so it is left out; everything else is kept. It is more than a slate can draw at once.")
})

test('an ordinary slate is hosted as it was, however many notes it has', async () => {
  const tiles = (id) => `<defs><pattern id="p${id}" width="9" height="9">${'<rect width="1" height="1"/>'.repeat(100)}</pattern></defs>${`<rect width="9" height="9" fill="url(#p${id})"/>`.repeat(200)}`
  const whole = slate(Array.from({ length: 60 }, (_, i) => `<g data-node-id="n${i}">${tiles(i)}</g>`).join(''))
  assert.deepEqual(await hostedDrawing(whole), { svg: sanitizeExportSvg(whole).svg })
})

test('a large ordinary slate is hosted whole, however many signs it is written with', async () => {
  const card = (i) => `<g data-node-id="n${i}" class="node" transform="translate(${i} 9)"><defs><linearGradient id="g${i}"><stop offset="0" stop-color="#fff"/></linearGradient></defs>${`<rect x="1" y="2" width="9" height="9" rx="3" fill="url(#g${i})" stroke="#333" stroke-width="2" style="fill-opacity:1;stroke-linecap:round;opacity:.9"/>`.repeat(20)}<text x="4" y="9" font-size="14">Plan ${i}</text></g>`
  const whole = slate(Array.from({ length: 5000 }, (_, i) => card(i)).join(''))
  assert.ok(roughParts(whole, 1e7) > 1_000_000)
  const { svg, left } = await hostedDrawing(whole)
  assert.equal(left, undefined)
  assert.ok(svg === sanitizeExportSvg(whole).svg)
})

test('one drawing among 4,000 notes is left out, and the other 3,999 are all there', async () => {
  const card = (i) => `<g data-node-id="n${i}"><rect x="${i}" y="2" width="9" height="9" rx="3" fill="#fff" stroke="#333" style="stroke-linecap:round;opacity:.9"/>${i === 2000 ? OVER : ''}<text x="4" y="9">Plan ${i}</text></g>`
  const { svg, left } = await hostedDrawing(slate(Array.from({ length: 4000 }, (_, i) => card(i)).join('')))
  assert.match(left, /^1 drawing can't be read, so it is left out; everything else is kept\./)
  const names = [...svg.matchAll(/data-node-id="n(\d+)"/g)].map(([, i]) => +i)
  assert.deepEqual(names, Array.from({ length: 4000 }, (_, i) => i).filter((i) => i !== 2000))
  assert.equal(svg.match(/Plan \d+/g).length, 3999)
})

test('what one note uses of another counts too: a picture that is too much as a whole is not made, and the answer says so', async () => {
  const [, words, uses] = /(<text[^]*<\/text>)([^]*)<\/svg>/.exec(OVER)
  const each = Array.from({ length: uses.split('<use').length - 1 }, () => '<g data-node-id="b"><use href="#s"/></g>')
  const across = (n) => slate(`<g data-node-id="a">${words}</g>${each.slice(0, n).join('')}`)
  await assert.rejects(hostedDrawing(across(100)), { code: 'too-much', message: 'No link was made: this slate is more than a browser can draw in one picture. Nothing was changed.' })
  assert.equal((await hostedDrawing(across(50))).left, undefined)
  // (a file that names no notes is one drawing)
  await assert.rejects(hostedDrawing(OVER), PictureTooMuch)
  assert.equal((await hostedDrawing(UNDER)).left, undefined)
})

test('ordinary notes are never left out because the count of the whole ran out', async () => {
  // (each is an ordinary note by itself; together they take more counting than one picture may)
  const notes = (n) => slate(Array.from({ length: n }, (_, i) => `<g data-node-id="n${i}">${`<g id="${'i'.repeat(900)}${i}" fill="url(#${'p'.repeat(1900)})"/>`.repeat(90)}</g>`).join(''))
  assert.equal((await hostedDrawing(notes(20))).left, undefined)
  await assert.rejects(hostedDrawing(notes(1200)), PictureTooMuch)
})

const held = (svg) => `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`
const often = (n) => `<svg xmlns="http://www.w3.org/2000/svg"><g id="a">${'<rect width="9" height="9"/>'.repeat(n)}</g>${'<use href="#a"/>'.repeat(n)}</svg>`

test('a note is counted with the SVG pictures it holds, wherever they are shown', async () => {
  const image = (svg, id = 'i') => `<image id="${id}" width="9" height="9" href="${held(svg)}"/>`
  const styled = (svg) => `<rect width="9" height="9" style="fill:red;mask-image:url('${held(svg)}')"/>`
  for (const shown of [image, styled]) {
    // (its own words and lines too)
    for (const [few, many] of [[often(150), often(300)], [UNDER, OVER]]) {
      const { svg, left } = await hostedDrawing(slate(note('a', shown(few)) + note('b', shown(many)) + note('c', '<rect/>')))
      assert.match(left, /^1 drawing can't be read, so it is left out; everything else is kept\./)
      assert.deepEqual([...svg.matchAll(/data-node-id="(.)"/g)].map(([, id]) => id), ['a', 'c'])
      assert.ok(svg.includes(held(few)) && !svg.includes(held(many)))
    }
  }
  // as often as a note, or another one, shows it
  const shows = (n) => '<use href="#i"/>'.repeat(n)
  assert.match((await hostedDrawing(slate(note('a', image(often(60)) + shows(60))))).left, /^1 drawing/)
  await assert.rejects(hostedDrawing(slate(note('a', image(often(60))) + note('b', shows(60)))), PictureTooMuch)
  assert.equal((await hostedDrawing(slate(note('a', image(often(60))) + note('b', shows(5))))).left, undefined)
  // (one that stands in no note)
  await assert.rejects(hostedDrawing(slate(image(often(300)) + note('a', '<rect/>'))), PictureTooMuch)
})

test('a slate of many pictures is hosted whole', async () => {
  const logo = (i) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><style>.a{fill:#${String(100000 + i)}}</style><defs><clipPath id="c"><rect width="9" height="9"/></clipPath></defs><g clip-path="url(#c)">${'<path class="a" d="M0 0h9v9z"/>'.repeat(30)}</g></svg>`
  const whole = slate(Array.from({ length: 3000 }, (_, i) => note(`n${i}`, `<image width="9" height="9" href="${held(logo(i % 1000))}"/>`)).join(''))
  const { svg, left } = await hostedDrawing(whole)
  assert.equal(left, undefined)
  assert.ok(svg === sanitizeExportSvg(whole).svg)
})

test('a picture kept only as what a count reads counts the same', () => {
  for (const [way, made] of Object.entries(WAYS)) {
    const svg = sanitizeExportSvg(slate(note('a', made(0.1)).replace('<rect', '<rect style="fill:red;mask:url(#m);opacity:.5" transform="scale(2)"'))).svg
    const [full, light] = [finish(drawingTree(svg)), finish(drawingTree(svg, 1e6, true))]
    assert.deepEqual(drawnParts(light), drawnParts(full), way)
  }
})

test('source: the hosted link and the link for anyone are made of it', () => {
  const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
  // the count comes before anything is stored: when it throws, the picture from before stays
  const link = read('server/methods/cloudLinks.js')
  const order = ['await hostedDrawing(', 'await storeExport(', 'await Slates.updateAsync('].map((step) => link.indexOf(step))
  assert.ok(order[0] > 0 && order[0] < order[1] && order[1] < order[2])
  assert.match(link, /const \{ svg, left \} = await hostedDrawing\(sent\)\n\s+return \{ url: await storeExport\(\{ body: svg, [^\n]*\), left \}/)
  assert.match(link, /err\?\.code === 'too-much'\) throw new Meteor\.Error\(err\.code, err\.message\)/)
  assert.match(read('server/methods/cloudLinks.js'), /return \{ slateImageUrl, \.\.\.\(left && \{ left \}\) \}/)
  // Export's Copy link is the slate's link for anyone now: its SVG is made the same way (shared-links-files.test.mjs)
  assert.doesNotMatch(read('imports/ui/components/slate/SlateExport.jsx'), /getCloudLink/)
  assert.match(read('server/common/clean-svg.mjs'), /inHostedTurn\(\{ who, size: text\.length, connection \}, async \(\) => \{\n\s+const bytes = Buffer\.from\(\(await hostedDrawing\(text\)\)\.svg, 'utf8'\)/)
})
