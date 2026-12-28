// The editable infographic PPTX (P2-1, docs/infographics-contract.md §7): every note a real
// PowerPoint shape with real text, never a picture of one; gradients, shadows and glows as
// DrawingML; artwork and icons as SVG pictures with a PNG fallback; no chart objects; one slide the
// frame's size. The builder is self-contained (its source alone builds the same file), like the
// presentation PPTX's, so the server may run it in a worker.
// Run: node --test scripts/infographic-pptx.test.mjs
import assert from 'node:assert/strict'
import { runInNewContext } from 'node:vm'
import { test } from 'node:test'
import { infographicPptxBuilder, slateToEditablePptx } from '../web/app/imports/api/common/infographics/pptx-native.mjs'
import { buildInfographicPptx, EXPORT_LIMITS, picturesOf } from '../web/app/server/infographics/export.mjs'
import { crc32, readZip } from '../web/app/server/diagram-import/zip.mjs'
import { sampleSlate } from './fixtures-infographic-export.mjs'

const date = new Date(Date.UTC(2026, 11, 2, 12, 0, 0))
const FRAME = { x: 1000, y: 2000, width: 1080, height: 1350 }
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4])
const pictures = { art: { svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#0f766e"/></svg>', png: PNG } }

function unzip(bytes) {
  const buffer = Buffer.from(bytes)
  const parts = new Map()
  for (const [name, open] of readZip(buffer)) {
    const data = open()
    parts.set(name, /\.(xml|rels)$/.test(name) ? data.toString('utf8') : data)
  }
  let at = buffer.length - 22
  while (buffer.readUInt32LE(at) !== 0x06054b50) at -= 1
  let dir = buffer.readUInt32LE(at + 16)
  for (let k = 0; k < buffer.readUInt16LE(at + 10); k += 1) {
    const nameLength = buffer.readUInt16LE(dir + 28)
    const name = buffer.subarray(dir + 46, dir + 46 + nameLength).toString('utf8')
    const data = parts.get(name)
    assert.equal(buffer.readUInt32LE(dir + 16), crc32(Buffer.isBuffer(data) ? data : Buffer.from(data, 'utf8')), `${name} CRC`)
    dir += 46 + nameLength + buffer.readUInt16LE(dir + 30) + buffer.readUInt16LE(dir + 32)
  }
  return parts
}

/** Well-formed XML: every tag closes in order, attributes are quoted, no stray < or &. */
function wellFormed(xml, name) {
  const body = xml.replace(/^<\?xml[^>]*\?>\s*/, '')
  const stack = []
  const tag = /<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[\w:.-]+="[^"<]*")*)\s*(\/?)>|([^<]+)/gy
  let m
  let end = 0
  while ((m = tag.exec(body))) {
    end = tag.lastIndex
    if (m[5] !== undefined) {
      assert.doesNotMatch(m[5], /&(?!(amp|lt|gt|quot|apos|#\d+);)/, `${name}: a bare & in text`)
      continue
    }
    if (m[1]) assert.equal(stack.pop(), m[2], `${name}: </${m[2]}> closes the wrong tag`)
    else if (!m[4]) stack.push(m[2])
  }
  assert.equal(end, body.length, `${name}: unreadable at ${end}: ${body.slice(end, end + 60)}`)
  assert.deepEqual(stack, [], `${name}: unclosed ${stack.join(', ')}`)
}

const build = (slate = sampleSlate(), opts = {}) => slateToEditablePptx(slate, { frame: FRAME, title: 'Plans that stay current', date, pictures, ...opts })

test('one slide the frame\'s size, every part well-formed, only the frame\'s notes, no chart objects', () => {
  const made = build()
  const parts = unzip(made.bytes)
  for (const [name, data] of parts) if (/\.(xml|rels)$/.test(name)) wellFormed(data, name)
  assert.match(parts.get('ppt/presentation.xml'), /<p:sldSz cx="10287000" cy="12858750"\/>/, '1080 x 1350 px at 9525 EMU each')
  const slide = parts.get('ppt/slides/slide1.xml')
  assert.doesNotMatch(slide, /Not in the frame/, 'a note outside the frame stays out')
  assert.doesNotMatch(slide, /graphicFrame|<c:chart|chart\d*\.xml/, 'no native chart objects')
  assert.ok(![...parts.keys()].some((n) => /charts?\//.test(n)))
  assert.equal(made.width, 10287000)
  assert.equal(made.height, 12858750)
  assert.ok(made.shapes >= 10)
})

test('notes are real shapes: preset outlines, custGeom for polygons and a note\'s own path (arcs become curves)', () => {
  const slide = unzip(build().bytes).get('ppt/slides/slide1.xml')
  assert.match(slide, /<a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val \d+"\/>/)
  assert.match(slide, /<a:prstGeom prst="ellipse">/)
  const custom = slide.match(/<a:custGeom>[\s\S]*?<\/a:custGeom>/g) || []
  assert.ok(custom.length >= 2, 'the star and the ring path')
  const ring = custom.find((xml) => /cubicBezTo/.test(xml))
  assert.ok(ring, 'the ring\'s arcs are drawn as cubic curves')
  assert.match(ring, /<a:path w="\d+" h="\d+">/)
  // The curve fills its note's box, as the engine fits a path: sampled along its length, every point is inside and it reaches the box's right and bottom edges.
  const [, w, h] = ring.match(/<a:path w="(\d+)" h="(\d+)">/).map(Number)
  const samples = []
  let at = null
  for (const m of ring.matchAll(/<a:(moveTo|lnTo|cubicBezTo)>((?:<a:pt x="-?\d+" y="-?\d+"\/>)+)/g)) {
    const pts = [...m[2].matchAll(/x="(-?\d+)" y="(-?\d+)"/g)].map((p) => [+p[1], +p[2]])
    if (m[1] === 'cubicBezTo') {
      const [c1, c2, end] = pts
      for (let t = 0; t <= 1; t += 0.05) {
        const u = 1 - t
        samples.push([0, 1].map((k) => u ** 3 * at[k] + 3 * u * u * t * c1[k] + 3 * u * t * t * c2[k] + t ** 3 * end[k]))
      }
      at = end
    } else {
      at = pts[0]
      samples.push(at)
    }
  }
  for (const [x, y] of samples) assert.ok(x >= -w * 0.002 && x <= w * 1.002 && y >= -h * 0.002 && y <= h * 1.002, `point ${x},${y} inside ${w} x ${h}`)
  assert.ok(Math.max(...samples.map(([x]) => x)) >= w * 0.995, 'the outer arc reaches the right edge')
  assert.ok(Math.max(...samples.map(([, y]) => y)) >= h * 0.995, 'and the bottom edge')
})

test('fills: the engine gradient as gradFill at its angle, radial from its center, solid with opacity; shadows and glow', () => {
  const slide = unzip(build().bytes).get('ppt/slides/slide1.xml')
  assert.match(slide, /<a:gradFill rotWithShape="1"><a:gsLst><a:gs pos="0"><a:srgbClr val="6366F1"\/><\/a:gs><a:gs pos="100000"><a:srgbClr val="312E81"\/><\/a:gs><\/a:gsLst><a:lin ang="8100000" scaled="0"\/>/, '135 degrees, clockwise from left to right, as the engine draws it')
  assert.match(slide, /<a:outerShdw blurRad="114300" dist="76200" dir="5400000" algn="t" rotWithShape="0"><a:srgbClr val="0B1220"><a:alpha val="18000"\/>/, 'e2: the wide layer (8 down, blur 12) at both layers\' strength')
  assert.match(slide, /<a:glow rad="152400"><a:srgbClr val="FBBF24"><a:alpha val="60000"\/>/)
  const { gradientOf } = infographicPptxBuilder()
  assert.deepEqual(gradientOf({ fillGradient: { type: 'radial', center: { x: 0.25, y: 0.75 }, stops: [{ offset: 0, color: '#fff' }, { offset: 1, color: '#000', opacity: 0.5 }] } }).center, { x: 0.25, y: 0.75 })
  const radial = slateToEditablePptx({ nodes: [{ options: { id: 'r', xPos: 0, yPos: 0, width: 100, height: 100, fillGradient: { type: 'radial', center: { x: 0.25, y: 0.75 }, stops: [{ offset: 0, color: '#ffffff' }, { offset: 1, color: '#000000', opacity: 0.5 }] } } }] }, { frame: { x: 0, y: 0, width: 200, height: 200 }, date })
  assert.match(unzip(radial.bytes).get('ppt/slides/slide1.xml'), /<a:path path="circle"><a:fillToRect l="25000" t="75000" r="75000" b="25000"\/><\/a:path>/)
  assert.match(unzip(radial.bytes).get('ppt/slides/slide1.xml'), /<a:srgbClr val="000000"><a:alpha val="50000"\/>/)
  // The slate's background gradient (a CSS angle: 180 runs top to bottom) is the slide's background.
  assert.match(unzip(build().bytes).get('ppt/slides/slide1.xml'), /<p:bg><p:bgPr><a:gradFill rotWithShape="1">[\s\S]*?<a:lin ang="5400000"/)
})

test('text is real runs in the note\'s own font, weight, size, spacing and color; the words stay the words written', () => {
  const slide = unzip(build().bytes).get('ppt/slides/slide1.xml')
  // 64 px title: 48 pt (sz 4800), 800 weight is bold, -0.02 em tracking is -96 hundredths of a point.
  assert.match(slide, /<a:rPr lang="en-US" sz="4800" b="1" spc="-96" dirty="0"><a:solidFill><a:srgbClr val="0F172A"\/><\/a:solidFill><a:latin typeface="Manrope"\/>[^]*?<a:t>Plans that stay current<\/a:t>/)
  // The kicker is uppercase by All caps: its stored words are as written.
  assert.match(slide, /cap="all"[^>]*>[^]*?<a:t>Team planning, 2026<\/a:t>/)
  assert.doesNotMatch(slide, /TEAM PLANNING/)
  // A line break is a new paragraph; italic stays italic; line height becomes spacing.
  assert.match(slide, /<a:t>Sources: Example survey 2026; Ops review.<\/a:t><\/a:r><a:endParaRPr[^>]*\/><\/a:p><a:p><a:pPr algn="l"><a:lnSpc><a:spcPct val="116667"\/><\/a:lnSpc><\/a:pPr><a:r><a:rPr[^>]* i="1"/)
  assert.match(slide, /<a:bodyPr wrap="square"[^>]* anchor="t"/)
  // Escaped, never dropped.
  const odd = slateToEditablePptx({ nodes: [{ options: { id: 'n', xPos: 0, yPos: 0, width: 100, height: 40, text: 'R&D <now> "62%"' } }] }, { frame: { x: 0, y: 0, width: 200, height: 200 }, date })
  assert.match(unzip(odd.bytes).get('ppt/slides/slide1.xml'), /<a:t>R&amp;D &lt;now&gt; &quot;62%&quot;<\/a:t>/)
})

test('a transparent text box (opacity 0, as the compiler draws words) keeps its words at full strength', () => {
  const pptx = slateToEditablePptx({ nodes: [{ options: { id: 't', xPos: 0, yPos: 0, width: 300, height: 60, text: 'Two ways to plan', opacity: 0, backgroundColor: '#ffffff', foregroundColor: '#1B2540' } }] }, { frame: { x: 0, y: 0, width: 400, height: 200 }, date })
  const slide = unzip(pptx.bytes).get('ppt/slides/slide1.xml')
  assert.match(slide, /<a:solidFill><a:srgbClr val="1B2540"\/><\/a:solidFill>[^]*?<a:t>Two ways to plan<\/a:t>/)
  assert.doesNotMatch(slide, /<a:srgbClr val="1B2540"><a:alpha val="0"\/>/)
})

test('artwork is an SVG picture with a PNG fallback; a section\'s notes are one group', () => {
  const made = build()
  const parts = unzip(made.bytes)
  const slide = parts.get('ppt/slides/slide1.xml')
  const rels = parts.get('ppt/slides/_rels/slide1.xml.rels')
  const pic = slide.match(/<p:pic>[\s\S]*?<\/p:pic>/)[0]
  const png = pic.match(/<a:blip r:embed="(rId\d+)"/)[1]
  const svg = pic.match(/<asvg:svgBlip xmlns:asvg="http:\/\/schemas.microsoft.com\/office\/drawing\/2016\/SVG\/main" r:embed="(rId\d+)"\/>/)[1]
  assert.match(rels, new RegExp(`Id="${png}"[^>]*Target="../media/image1.png"`))
  assert.match(rels, new RegExp(`Id="${svg}"[^>]*Target="../media/image2.svg"`))
  assert.deepEqual([...parts.get('ppt/media/image1.png')], [...PNG])
  assert.match(parts.get('[Content_Types].xml'), /Extension="svg" ContentType="image\/svg\+xml"/)
  assert.equal(made.pictures, 1)
  // s1: the card, its stat and its label in a row: one group, in the same stacking order.
  const group = slide.match(/<p:grpSp><p:nvGrpSpPr><p:cNvPr id="\d+" name="Section s1"\/>[\s\S]*?<\/p:grpSp>/)
  assert.ok(group, 'the s1 section is a group')
  assert.ok(group[0].indexOf('card card1') < group[0].indexOf('stat stat1') && group[0].indexOf('stat stat1') < group[0].indexOf('label label1'))
  // A picture with no art is left out and said.
  const missing = slateToEditablePptx(sampleSlate(), { frame: FRAME, date, pictures: {} })
  assert.ok(missing.warnings.some((w) => /pictures could not be drawn/.test(w)))
  assert.equal(missing.pictures, 0)
})

test('the same slate and date give the same bytes, and the builder\'s source alone builds them (worker-safe)', () => {
  assert.deepEqual(Buffer.from(build().bytes), Buffer.from(build().bytes))
  const context = { TextEncoder }
  const isolated = runInNewContext(`(${infographicPptxBuilder.toString()})()`, context)
  const isolatedDate = runInNewContext(`new Date(${date.getTime()})`, context)
  const a = isolated.slateToEditablePptx(sampleSlate(), { frame: FRAME, title: 'Plans that stay current', date: isolatedDate, pictures })
  assert.deepEqual(Buffer.from(a.bytes), Buffer.from(build().bytes))
})

test('the shadow table is the engine\'s (ELEVATION_LAYERS), when the installed engine exports it', async () => {
  let engine = null
  try {
    engine = await import('slateboxjs/operations')
  } catch {
    engine = null
  }
  const { ELEVATION_LAYERS } = infographicPptxBuilder()
  if (!engine?.ELEVATION_LAYERS) {
    // Until the engine's infographic names ship, the copy matches the contract's table.
    assert.deepEqual(ELEVATION_LAYERS.e2, [{ dx: 0, dy: 2, blur: 2, opacity: 0.08 }, { dx: 0, dy: 8, blur: 12, opacity: 0.1 }])
    return
  }
  assert.deepEqual(JSON.parse(JSON.stringify(ELEVATION_LAYERS)), JSON.parse(JSON.stringify(engine.ELEVATION_LAYERS)))
})

test('colors: hex, short hex with alpha, rgb(a), hsl and names; none and transparent paint nothing', () => {
  const { colorOf } = infographicPptxBuilder()
  assert.deepEqual(colorOf('#4F46E5'), { hex: '4F46E5', alpha: 1 })
  assert.deepEqual(colorOf('#0008'), { hex: '000000', alpha: 136 / 255 })
  assert.deepEqual(colorOf('rgba(255, 0, 0, 0.5)'), { hex: 'FF0000', alpha: 0.5 })
  assert.deepEqual(colorOf('hsl(0, 100%, 50%)'), { hex: 'FF0000', alpha: 1 })
  assert.deepEqual(colorOf('white'), { hex: 'FFFFFF', alpha: 1 })
  assert.equal(colorOf('transparent'), null)
  assert.equal(colorOf('none'), null)
  assert.equal(colorOf('url(#x)'), null)
})

test('a frame larger than PowerPoint\'s largest slide is drawn smaller in proportion, and said', () => {
  const big = slateToEditablePptx({ nodes: [{ options: { id: 'n', xPos: 0, yPos: 0, width: 100, height: 100, text: 'x' } }] }, { frame: { x: 0, y: 0, width: 10000, height: 2000 }, date })
  assert.equal(big.width, 51206400)
  assert.ok(big.warnings.some((w) => /largest slide/.test(w)))
  assert.throws(() => slateToEditablePptx({ nodes: [] }, { frame: null }), /no frame/)
})

test('buildInfographicPptx draws each artwork\'s PNG fallback from its token-painted SVG at 2x', async () => {
  const drawn = []
  const render = async (svg, opts) => {
    drawn.push({ svg, opts })
    return { png: PNG, width: 10, height: 10 }
  }
  const made = await buildInfographicPptx(sampleSlate(), undefined, null, { render, date })
  assert.equal(drawn.length, 1)
  assert.equal(drawn[0].opts.density, 144)
  assert.match(drawn[0].svg, /width="936" height="360" preserveAspectRatio="xMidYMid meet"/)
  assert.match(drawn[0].svg, /stop-color="#bae6fd"/)
  assert.match(drawn[0].svg, /fill="#f97316"/)
  assert.match(drawn[0].svg, /fill="#0f766e"/)
  const parts = unzip(made.bytes)
  assert.match(parts.get('ppt/media/image2.svg').toString(), /fill="#0f766e"/, 'the SVG picture carries the painted tokens too')
  assert.ok(made.warnings.some((w) => /grain/.test(w)))
})

test('the pictures of one file are held once each, and the export stops as soon as they pass what a file may be', async () => {
  const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
  const picture = (i) => { const bytes = Buffer.alloc(4 * 1024 * 1024, i); bytes.set(PNG); return bytes }
  const noteWith = (i, more) => ({ options: { id: `n${i}`, text: '', xPos: i * 100, yPos: 0, width: 90, height: 90, ...more }, relationships: { associations: [] } })
  const drawing = { artwork: { kind: 'svg' }, svgContent: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" fill="#123456"/></svg>' }
  // (photos: SVGs from an address, drawn here; any other photo has its share of the file, and is made to fit it)
  const kinds = { drawings: () => drawing, photos: (i) => ({ image: `https://cdn.example/${i}.svg` }) }
  const svg = (i) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><!-- ${i} --><path d="M0 0h9v9z"/></svg>`)
  const frame = { x: 0, y: 0, width: 5000, height: 100 }
  for (const [kind, more] of Object.entries(kinds)) {
    const slate = { shareId: 's', options: {}, nodes: Array.from({ length: 40 }, (_, i) => noteWith(i, more(i))) }
    let made = 0
    const next = (same) => async () => { made += 1; return same ? picture(1) : picture(made) }
    const deps = (one) => ({ render: async () => ({ png: await one() }), fetchImage: async (url) => svg(url) })
    await assert.rejects(picturesOf(slate, frame, deps(next(false))), { status: 413, code: 'too_large' }, kind)
    assert.ok(made >= 10 && made <= 13, `${kind}: no more are made than were under way (${made})`)
    const same = Object.values((await picturesOf(slate, frame, deps(next(true)))).pictures)
    assert.equal(same.length, 40)
    assert.equal(new Set(same.map(({ png }) => png)).size, 1, `${kind}: one copy in memory`)
  }
})

test('pictures from elsewhere that pass the limit while this install\'s own are being read end only that export', async () => {
  const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
  let made = 0
  const render = async () => { made += 1; const png = Buffer.alloc(20 * 1024 * 1024, made); png.set(PNG); return { png } }
  const svg = (words) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><!-- ${words} --></svg>`)
  const images = ['https://cdn.example/1.svg', 'https://cdn.example/2.svg', 'https://cdn.example/3.svg', '/files/own.svg']
  const nodes = images.map((image, i) => ({ options: { id: `n${i}`, text: '', xPos: i * 100, yPos: 0, width: 90 - i, height: 90, image }, relationships: { associations: [] } }))
  const uncaught = []
  const note = (error) => uncaught.push(error)
  process.on('unhandledRejection', note)
  const readOwn = async (url) => { if (!url.startsWith('/')) return null; await new Promise((next) => { setTimeout(next, 150) }); return svg('own') }
  await assert.rejects(picturesOf({ shareId: 's', options: {}, nodes }, { x: 0, y: 0, width: 500, height: 100 }, { render, readOwn, fetchImage: async (url) => svg(url) }), { code: 'too_large' })
  await new Promise((next) => { setTimeout(next, 200) })
  process.off('unhandledRejection', note)
  assert.deepEqual(uncaught, [])
})
