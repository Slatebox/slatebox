// Infographic exports (A5, docs/infographics-contract.md §7): the frame, the faces drawn and their
// characters (what the server subsets), the accessible description with every number and its
// source, artwork tokens, the font subsets (open-license theme fonts only), the server's files and
// the SVG a browser may hand over for Canva.
// Run: node --test scripts/infographic-export.test.mjs
import { slateSvg } from '../web/app/server/common/slate-export-svg.mjs'
import { slatePicture } from '../web/app/server/common/slate-picture.mjs'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { a11yOf, applyArtworkTokens, artworkSvgOf, drawnText, exportNameOf, exportTitleOf, frameOf, notesInFrame, pagesOf, unapprovedFacts, usedFontsOf } from '../web/app/imports/ui/components/infographics/infographic-export.mjs'
import { infographicDrawing, infographicProblem } from '../web/app/server/actions/infographics/export.mjs'
import { SvgRenderError } from '../web/app/server/common/svg-pictures.mjs'
import { checkGraphicSvg, exportInfographicFile, findFontsDir, parseFontFaces, pickFace, subsetFonts } from '../web/app/server/infographics/export.mjs'
import { parseFragment } from 'parse5'
import { SaxesParser } from 'saxes'
import { sampleSlate } from './fixtures-infographic-export.mjs'
import { mixed, numbers } from './generated-texts.mjs'
import { exportBounds } from '../web/app/imports/api/common/infographics/model.mjs'

const fontsDir = new URL('../web/app/public/fonts/', import.meta.url).pathname
const faces = parseFontFaces(readFileSync(`${fontsDir}fonts.css`, 'utf8'))

test('an export crops to the section groups and what a person added in them (never a record frame); only notes that meet it are drawn', () => {
  const slate = sampleSlate()
  // the sections' notes, with the page backdrop that reaches into them; the note far outside is left out
  assert.deepEqual(exportBounds(slate), { x: 1000, y: 2000, width: 1080, height: 1350 })
  const ids = notesInFrame(slate, exportBounds(slate)).map((o) => o.id)
  assert.ok(ids.includes('title') && !ids.includes('outside'))
  // a section the person dragged away: the crop follows it (the groups are the truth, not a record's box)
  const moved = sampleSlate()
  moved.nodes = moved.nodes.filter((n) => n.options.id !== 'frame')
  const bar = moved.nodes.find((n) => n.options.id === 'bar1').options
  bar.xPos += 2000
  const b = exportBounds(moved)
  assert.ok(b.x + b.width >= bar.xPos + bar.width, 'the moved section is in the picture')
  // a note a person added in the page is drawn; a slate with no sections crops to every note; an empty one has none
  const added = sampleSlate()
  added.nodes.push({ options: { id: 'mine', xPos: 1500, yPos: 2500, width: 100, height: 100, text: 'mine' } })
  assert.ok(notesInFrame(added, exportBounds(added)).some((o) => o.id === 'mine'))
  assert.deepEqual(exportBounds({ options: {}, nodes: [{ options: { id: 'a', xPos: 5, yPos: 6, width: 10, height: 20 } }] }), { x: 5, y: 6, width: 10, height: 20 })
  assert.equal(exportBounds({ options: {}, nodes: [] }), null)
  void frameOf
})

test('the faces drawn: family, weight, style and the characters after text transforms, artwork left out', () => {
  const used = usedFontsOf(sampleSlate())
  const face = (family, weight, style = 'normal') => used.find((f) => f.family === family && f.weight === weight && f.style === style)
  assert.ok(face('Manrope', 800).characters.includes('P'))
  // The kicker is drawn uppercase: its subset needs the capitals, not the lowercase it is stored in.
  const kicker = face('Inter', 700)
  assert.ok(kicker.characters.includes('T') && kicker.characters.includes('N') && !kicker.characters.includes('e'))
  assert.ok(face('Inter', 400, 'italic'), 'italic is its own face')
  assert.ok(!used.some((f) => f.family === 'Arial'), 'the frame and artwork notes draw no text')
  assert.equal(drawnText('plans', 'capitalize'), 'Plans')
  for (const f of used) assert.equal(f.characters, [...new Set(f.characters)].sort().join(''), 'sorted and unique, no spaces')
})

test('the accessible description: the key message and every number with its source; unsourced numbers are named', () => {
  const record = sampleSlate().options.infographic
  const a11y = a11yOf(record)
  assert.equal(a11y.title, 'Plans that stay current')
  assert.match(a11y.desc, /Fewer meetings, one living plan\./)
  assert.match(a11y.desc, /Share of teams that plan on a shared canvas: 62% \(source: Example survey 2026, https:\/\/example\.org\/survey-2026\)\./)
  assert.match(a11y.desc, /Hours saved per person each month: 6 h \(source: no source \(approved by the author\)\)\./)
  assert.equal(a11y.lang, 'en-US')
  assert.deepEqual(unapprovedFacts(record).map((f) => f.id), ['f4'])
})

test('artwork tokens paint their slots; an unknown token keeps the markup\'s own color; the fit becomes preserveAspectRatio', () => {
  const svg = '<svg viewBox="0 0 10 10" width="5"><rect data-sb-token-fill="sky" fill="#000"/><circle data-sb-token-stroke="ink"/><stop data-sb-token-stop="sky" stop-color="#111"/><path data-sb-token-fill="nope" fill="#222"/></svg>'
  const painted = applyArtworkTokens(svg, { sky: '#abcdef', ink: '#123456', bad: 'url(#x)' })
  assert.match(painted, /<rect data-sb-token-fill="sky" fill="#abcdef"\/>/)
  assert.match(painted, /<circle data-sb-token-stroke="ink" stroke="#123456"\/>/)
  assert.match(painted, /stop-color="#abcdef"/)
  assert.match(painted, /data-sb-token-fill="nope" fill="#222"/)
  const doc = artworkSvgOf({ svgContent: svg, width: 300, height: 100, artwork: { fit: 'slice', align: 'xMinYMax', viewBox: [0, 0, 10, 10], tokens: { sky: '#abcdef' } } })
  assert.match(doc, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" viewBox="0 0 10 10" width="300" height="100" preserveAspectRatio="xMinYMax slice">/)
  assert.doesNotMatch(doc, /width="5"/)
  assert.equal(artworkSvgOf({ text: 'no art' }), null)
})

test('the theme fonts\' faces are read from fonts.css and picked by weight, style and the characters drawn', () => {
  assert.ok(faces.length >= 20)
  assert.equal(findFontsDir({ cwd: new URL('../web/app/', import.meta.url).pathname }), fontsDir.replace(/\/$/, ''))
  const inter700 = pickFace(faces, { family: 'Inter', weight: 700, style: 'normal', characters: 'Plans' })
  assert.equal(inter700.face.file, 'inter/inter-latin-700-normal.woff2')
  assert.equal(inter700.missing, '')
  // Manrope is one variable face, 200 to 800.
  assert.equal(pickFace(faces, { family: 'Manrope', weight: 800, style: 'normal', characters: 'A' }).face.file, 'manrope/manrope-latin-wght-normal.woff2')
  // Inter 600 is served (AppB added Inter 500/600/800 for the styles); latin-ext letters pick the latin-ext file.
  assert.equal(pickFace(faces, { family: 'Inter', weight: 600, style: 'normal', characters: 'Ł' }).face.file, 'inter/inter-latin-ext-600-normal.woff2')
  // A weight with no face of its own takes the nearest one served.
  assert.match(pickFace(faces, { family: 'Inter', weight: 650, style: 'normal', characters: 'a' }).face.file, /inter-latin-(600|700)-normal/)
  assert.equal(pickFace(faces, { family: 'Comic Sans', weight: 400, style: 'normal', characters: 'a' }), null)
})

test('subsets: open-license theme fonts only, one per face, cached; without fonttools the whole face goes in', async () => {
  const calls = []
  const subset = async (bytes, chars) => {
    calls.push(chars)
    return Uint8Array.from([0x77, 0x4f, 0x46, 0x32, chars.length])
  }
  const used = [
    { family: 'Inter', weight: 700, style: 'normal', characters: 'ABC' },
    { family: 'Manrope', weight: 800, style: 'normal', characters: '62%' },
    { family: 'Roboto', weight: 400, style: 'normal', characters: 'x' },
  ]
  const made = await subsetFonts(used, { fontsDir, subset })
  assert.deepEqual(made.fonts.map((f) => [f.family, f.weight, f.style]), [['Inter', 700, 'normal'], ['Manrope', 800, 'normal']])
  assert.deepEqual([...Buffer.from(made.fonts[0].woff2Base64, 'base64')], [0x77, 0x4f, 0x46, 0x32, 3])
  assert.equal(made.subset, true)
  assert.ok(made.warnings.some((w) => /Not embedded[^]*Roboto/.test(w)))
  await subsetFonts(used.slice(0, 1), { fontsDir, subset })
  assert.deepEqual(calls, ['ABC', '62%'], 'the second Inter 700 "ABC" comes from the cache')
  const whole = await subsetFonts([{ family: 'Lora', weight: 400, style: 'normal', characters: 'Zz' }], { fontsDir, subset: async () => null })
  assert.equal(whole.subset, false)
  assert.equal(Buffer.from(whole.fonts[0].woff2Base64, 'base64').length, readFileSync(`${fontsDir}lora/roman.woff2`).length)
  assert.deepEqual((await subsetFonts([], { fontsDir })).fonts, [])
})

test('the server\'s files: pptx editable; svg and png drawn from the frame and said to be the server\'s drawing; unsourced numbers said', async () => {
  const slate = sampleSlate()
  const pptx = await exportInfographicFile(slate, { format: 'pptx' }, { render: async () => ({ png: Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) }) })
  assert.equal(pptx.fileName, 'Plans-that-stay-current.pptx')
  assert.equal(pptx.mimeType, 'application/vnd.openxmlformats-officedocument.presentationml.presentation')
  assert.ok(pptx.warnings.some((w) => /1 number has no source and no OK yet: 6 h/.test(w)))
  const framesAsked = []
  const deps = {
    slateSvg: (picture, { frame }) => { framesAsked.push(frame); return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${frame.x} ${frame.y} ${frame.width} ${frame.height}"/>` },
    picture: (s) => ({ nodes: s.nodes }),
    render: async (svg, opts) => ({ png: Uint8Array.from([0x89, 0x50, 0x4e, 0x47, opts.density]), width: 1080 * (opts.density / 72), height: 1350 * (opts.density / 72) }),
  }
  const svg = await exportInfographicFile(slate, { format: 'svg-design' }, deps)
  assert.equal(svg.fileName, 'Plans-that-stay-current-design.svg')
  assert.match(Buffer.from(svg.bytes).toString(), /viewBox="1000 2000 1080 1350"/)
  assert.ok(svg.warnings.some((w) => /Drawn by the server/.test(w)))
  const { nodes: [first] } = slate
  const wordy = { ...slate, nodes: [{ options: { ...first.options, id: 'wordy', opacity: 1, textOpacity: 1, svgContent: undefined, text: 'far too many words for one picture '.repeat(400), fontSize: 16 } }, ...slate.nodes] }
  const cut = await exportInfographicFile(wordy, { format: 'svg' }, { slateSvg: (picture, options) => slateSvg(picture, options), picture: slatePicture, link: { href: 'https://app.example/canvas/Plan1', closed: true } })
  assert.ok(cut.warnings.includes("This file does not show everything on the slate: 1 note has more words than fit. Give people the slate's link with it (only people with access can open it): https://app.example/canvas/Plan1"), cut.warnings.join(' | '))
  const png = await exportInfographicFile(slate, { format: 'png', scale: 4 }, deps)
  assert.equal(png.fileName, 'Plans-that-stay-current-4x.png')
  assert.equal(png.scale, 4)
  assert.equal(png.width, 4320)
  assert.deepEqual(framesAsked[0], { x: 1000, y: 2000, width: 1080, height: 1350 })
  await assert.rejects(exportInfographicFile(slate, { format: 'gif' }, deps), /format is svg, svg-design, png, pptx/)
  await assert.rejects(exportInfographicFile({ options: {}, nodes: [] }, { format: 'pptx' }, deps), /nothing to export/)
  assert.equal(exportNameOf('', 'svg'), 'infographic.svg')
})

test('a browser\'s SVG for Canva is refused when it could run or reach out', () => {
  const ok = '<svg xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="g"/></defs><rect fill="url(#g)"/><use href="#g"/></svg>'
  assert.equal(checkGraphicSvg(ok), ok)
  const declared = `<?xml version="1.0" encoding="UTF-8"?>\n<!-- made in Slatebox -->${ok.replace('<defs>', '<style><![CDATA[@font-face{src:url("data:font/woff2;base64,AA==")}]]></style><defs>')}`
  assert.equal(checkGraphicSvg(declared), declared)
  for (const [bad, why] of [
    ['<svg><script>alert(1)</script></svg>', /a script/],
    ['<svg><rect onload="x()"/></svg>', /an event attribute/],
    ['<svg><foreignObject/></svg>', /foreignObject/],
    ['<svg><image href="https://evil.example/x.png"/></svg>', /an outside link/],
    ['<svg><rect fill="url(https://evil.example/x)"/></svg>', /an outside url/],
    ['<svg><a xlink:href="javascript:alert(1)"/></svg>', /outside link|javascript/],
    ['<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY x "y">]><svg/>', /entity/],
    ['hello', /an SVG document/],
    // the allowlist holds where a blocklist would not
    ['<svg xmlns:svg="http://www.w3.org/2000/svg"><svg:script>alert(1)</svg:script></svg>', /a script/],
    ['<svg><set attributeName="href" to="https://x.example/y.png"/></svg>', /the element <set>/],
    ['<svg><animate attributeName="href" values="https://x.example/"/></svg>', /the element <animate>/],
    ['<svg><style>@import "https://x.example/a.css";</style></svg>', /an outside url/],
    ['<svg><style>@font-face{src:url(https://x.example/f.woff2)}</style></svg>', /an outside url/],
    ['<svg><style/><rect fill="red"/></svg>', /a broken style sheet/],
    ['<svg><use href="javascript&#58;alert(1)"/></svg>', /encoded attribute value|outside link/],
    ['<svg><rect style="fill:url(https://x.example/)"/></svg>', /an outside url/],
  ]) assert.throws(() => checkGraphicSvg(bad), why)
  assert.throws(() => checkGraphicSvg(`<svg>${'x'.repeat(3 * 1024 * 1024)}</svg>`), /larger than 3 MB/)
})

test('a browser\'s SVG for Canva that is taken holds no script, no event and no address outside it, to an XML reader and to an HTML one', () => {
  const next = numbers(17)
  const parts = ['<g>', '</g>', '<title>', '</title>', '<style>', '</style>', '<style/>', '<script>', '</script>', '<rect fill="red"/>', '<rect fill="url(#a)"/>', '<rect fill="url(https://x.example/a)"/>', '<use href="#a"/>',
    '<image href="https://x.example/a.png"/>', '<rect onload="x()"/>', '<rect id="a"', '<!--', '-->', '<![CDATA[', ']]>', '<?', '?>', '>', '/>', '"', 'words', ' ', 'rect{fill:red}', '@import "https://x.example/a.css";']
  const wrong = (name, attributes) => /(?:^|:)script$/i.test(name) || attributes.some(([key, value]) => /^on/i.test(key) || (/href$/i.test(key) && !/^(?:#|data:)/.test(value)) || /https:/.test(value.replace(/^http:\/\/www\.w3\.org.*/, '')))
  let taken = 0
  for (let i = 0; i < 60000; i++) {
    const svg = `<svg>${mixed(next, parts, 6)}</svg>`
    try { checkGraphicSvg(svg) } catch { continue }
    taken += 1
    const walk = (node) => {
      assert.ok(!wrong(node.nodeName, (node.attrs || []).map((a) => [a.name, a.value])), svg)
      if (node.nodeName === 'style') assert.doesNotMatch((node.childNodes || []).map((c) => c.value).join(''), /https:/, svg)
      for (const child of node.childNodes || []) walk(child)
    }
    walk(parseFragment(svg))
    const xml = new SaxesParser()
    let whole = true // an XML reader ends at the first mistake
    xml.on('error', () => { whole = false })
    xml.on('opentag', (tag) => assert.ok(!whole || !wrong(tag.name, Object.entries(tag.attributes)), svg))
    xml.write(svg).close()
  }
  assert.ok(taken > 1000, `${taken} taken`)
})

test('an infographic too large for the scale asked is drawn at the largest that fits; what a file leaves out, or why there is none, is said', async () => {
  const note = (id, more) => ({ options: { id, xPos: 0, yPos: 0, width: 4000, height: 2500, text: 'Plan', fontSize: 16, ...more } })
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47])
  const deps = { ...infographicDrawing({}, Infinity), render: async () => ({ png }) }
  const large = { options: { name: 'Large' }, nodes: [note('a')] }
  const made = await exportInfographicFile(large, { format: 'png', scale: 4 }, deps)
  assert.equal(made.scale, 1)
  assert.ok(made.warnings.includes('This slate is too large for 4x: it is drawn at 1x.'))
  const long = { options: {}, nodes: [note('a', { text: 'x'.repeat(300001) }), note('b')] }
  assert.deepEqual((await exportInfographicFile(long, { format: 'pptx' }, deps)).warnings.filter((w) => /300,000/.test(w)), ['A note keeps its first 300,000 letters. The rest of its words are left out.'])
  const failing = { ...deps, render: async () => { throw new SvgRenderError('too-large', 'no') } }
  const said = await exportInfographicFile(large, { format: 'png' }, failing).catch(infographicProblem)
  assert.deepEqual([said.status, said.message], [413, 'That export is too large to draw. Try a smaller scale, an SVG or a PowerPoint file.'])
  const busy = { ...deps, render: async () => { throw new SvgRenderError('busy', 'no') } }
  assert.deepEqual(((e) => [e.status, e.code])(await exportInfographicFile(large, { format: 'png' }, busy).catch(infographicProblem)), [503, 'busy'])
})

test('two infographics on a slate: one picture of both, named after the slate, and the card says so', async () => {
  const one = sampleSlate()
  one.options.name = 'Bakery plans'
  assert.equal(exportTitleOf(one), 'Plans that stay current')
  const two = structuredClone(one)
  for (const [i, x] of [[1, 0], [2, 1200]]) two.nodes.push({ options: { id: `ig-${i}-frame`, xPos: x, yPos: 0, width: 1080, height: 1350, sbRole: 'background', sbPart: { section: 'page', slot: 'backdrop' } } })
  assert.ok(pagesOf(two) >= 2)
  assert.equal(exportTitleOf(two), 'Bakery plans')
  const { fileName } = await exportInfographicFile(two, { format: 'pptx' }, {})
  assert.equal(fileName, 'Bakery-plans.pptx')
  const card = readFileSync(new URL('../web/app/imports/ui/components/infographics/InfographicExportCard.jsx', import.meta.url), 'utf8')
  assert.match(card, /pages > 1 \? `Your \$\{pages\} infographics in one picture` : 'Just the page, at its own size'/)
})
