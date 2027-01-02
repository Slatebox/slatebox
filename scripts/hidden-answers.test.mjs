// A note a board shows only once it is answered is in no picture or file made in the browser before that, whoever makes it
// (web/app/imports/ui/common/hiddenNotes.mjs): the page's own modules and the installed engine, in Chromium.
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import express from 'express'
import { readZip } from '../web/app/server/diagram-import/zip.mjs'
import { wearStyle } from '../web/app/imports/ui/components/presentations/presentationBake.mjs'

const app = fileURLToPath(new URL('../web/app/', import.meta.url))
const engine = fileURLToPath(new URL('../web/app/node_modules/slateboxjs/', import.meta.url))

/** The engine's entries as a page finds them. */
const imports = () => Object.fromEntries(Object.entries(JSON.parse(readFileSync(engine + 'package.json', 'utf8')).exports)
  .map(([name, entry]) => [`slateboxjs${name.slice(1)}`, entry?.import?.default ?? entry?.import ?? entry])
  .filter(([, file]) => typeof file === 'string' && /\.m?js$/.test(file)).map(([name, file]) => [name, '/engine' + file.slice(1)]))

async function page(t) {
  const { chromium } = createRequire(import.meta.url)('playwright')
  const server = express()
  server.get('/', (_req, res) => res.type('html').send(`<!doctype html><script type="importmap">${JSON.stringify({ imports: { ...imports(), 'pdf-lib/dist/pdf-lib.min.js': '/pdf-lib.js' } })}</script><div id="slate" style="width:900px;height:600px"></div>`))
  server.get('/pdf-lib.js', (_req, res) => res.type('js').sendFile(app + 'node_modules/pdf-lib/dist/pdf-lib.esm.js', { dotfiles: 'allow' }))
  server.use('/app', express.static(app))
  server.use('/engine', express.static(engine))
  const listening = server.listen(0, '127.0.0.1')
  await new Promise((resolve) => listening.once('listening', resolve))
  t.after(() => new Promise((resolve) => { listening.close(resolve); listening.closeAllConnections() }))
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const opened = await browser.newPage()
  await opened.goto(`http://127.0.0.1:${listening.address().port}/`)
  return opened
}

test('hidden for all, seen by one person, answered for all: what the page\'s pictures and files hold', { timeout: 60000 }, async (t) => {
  const seen = await (await page(t)).evaluate(async () => {
    const [{ Slate }, { attachWorkshop }, , { waitingOn }, { boardDrawn, hideInFiles, hiddenWords, unseenUntilDrawn, withoutHidden }, { forExport, slateSvg }, { notesForFile }] = await Promise.all([
      import('slateboxjs'), import('slateboxjs/workshops/model'), import('slateboxjs/workshops/behaviour'), import('/app/imports/api/common/waiting-notes.mjs'),
      import('/app/imports/ui/common/hiddenNotes.mjs'), import('/app/imports/ui/common/slatePicture.mjs'), import('/app/imports/ui/common/everyNote.mjs')])
    const note = (id, text, y) => ({ options: { id, text, xPos: 0, yPos: y, width: 200, height: 80 }, relationships: { associations: id === 'intro' ? [{ id: 'l', parentId: 'intro', childId: 'answer', label: 'Zebra' }] : [] } })
    const slate = new Slate(document.getElementById('slate'), {})
    await slate.loadJSON(JSON.stringify({ options: {}, nodes: [note('intro', 'Your turn', 0), note('answer', 'Forty-two', 200)] }))
    const board = (laneId) => ({ version: 1, title: 'Guess', lanes: ['tray', 'yes', 'no'].map((id) => ({ id, label: id })), cards: [{ id: 'chip', label: 'Chip', laneId }],
      quiz: { mode: 'practice', tray: 'tray', questions: [{ qid: 'q', prompt: 'Well?', lanes: ['yes', 'no'], cards: ['chip'] }] },
      behaviour: { version: 1, rev: 1, rules: [{ id: 'r', kind: 'reveal', on: true, severity: 'warn', set: { by: 'p', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, after: 'answer', notes: ['answer'] }] } })
    const onScreen = () => Number(slate.nodes.one('answer').svgGroup.node.getAttribute('opacity') ?? 1)
    const until = async (shown) => { for (let i = 0; i < 200 && onScreen() !== shown; i++) await new Promise((resolve) => setTimeout(resolve, 50)) }
    const look = async () => {
      const svg = await slateSvg(slate, {}), json = slate.exportJSON()
      const file = withoutHidden(typeof json === 'string' ? JSON.parse(json) : json, slate)
      // (a draw.io or Excalidraw file: the board's own notes too, never the one that waits)
      const diagram = JSON.stringify(notesForFile(slate))
      return { words: [svg.includes('Forty-two'), svg.includes('Your turn')], onScreen: onScreen(), diagram: ['Your turn', 'Forty-two', 'Zebra', 'Chip'].map((said) => diagram.includes(said)), said: hiddenWords(slate), file: file.nodes.map((n) => n.options.id), lines: file.nodes.flatMap((n) => n.relationships?.associations ?? []).length,
        page: (await slateSvg(slate, { nodes: ['intro', 'answer'] })).includes('Forty-two'), chosen: (await slateSvg(slate, { nodes: ['answer'] }, { picked: true })).includes('Forty-two'),
        // (its line's label, in a copy of the note it starts from)
        label: forExport(() => { const out = slate.svg({ nodes: ['intro'] }); return typeof out === 'string' ? out : out.svg }, { slate, picked: ['intro'] }).includes('Zebra'),
        picked: forExport(() => { const out = slate.svg({ nodes: ['answer'] }); return typeof out === 'string' ? out : out.svg }, { slate, picked: true }).includes('Forty-two'), kept: slate.nodes.one('answer')?.options.text, own: Object.hasOwn(slate, 'governanceOf') }
    }
    const out = { free: await look() }
    // The notes are drawn before the board is: unseen from the first, and the board has them the moment it is there.
    const group = slate.nodes.one('answer').svgGroup.node, visible = () => [getComputedStyle(group).visibility, onScreen()].join(' ')
    unseenUntilDrawn([{ id: 'main', notes: ['7 a"]{}\n*{color:red}', 'answer'] }, { id: 'b2', notes: [] }], slate)
    out.early = [visible()]
    out.before = await look()
    const live = attachWorkshop(slate, board('tray'), { origin: { x: 400, y: 0 }, readOnly: true })
    out.early.push(visible())
    await boardDrawn('main', slate, live, () => false)
    out.early.push(document.head.innerHTML.includes('[data-node-id=answer]:not('))
    await boardDrawn('main', slate, live)
    out.early.push(visible(), document.head.innerHTML.includes('[data-node-id=answer]:not('))
    // A board without its rule by now lets them go.
    unseenUntilDrawn([{ id: 'main', notes: ['intro'] }], slate)
    const other = slate.nodes.one('intro').svgGroup.node
    out.early.push(getComputedStyle(other).visibility)
    await boardDrawn('main', slate, live)
    out.early.push(getComputedStyle(other).visibility)
    unseenUntilDrawn([{ id: 'main', notes: ['intro'] }], slate)
    unseenUntilDrawn([], slate)
    out.early.push(getComputedStyle(other).visibility)
    let saved = board('tray')
    hideInFiles(slate, 'main', () => waitingOn(saved))
    out.waiting = await look()
    // One person's own answer: their screen shows the note, the saved board does not know.
    live.update(board('yes'))
    await until(1)
    out.one = await look()
    saved = board('yes')
    out.all = await look()
    return out
  })
  const whole = { words: [true, true], page: true, chosen: true, label: true, said: '', file: ['intro', 'answer'], lines: 1, picked: true, kept: 'Forty-two', own: false, diagram: [true, true, true, true] }
  const without = { ...whole, diagram: [true, false, false, true], words: [false, true], page: false, label: false, said: '1 note stays hidden until its board is answered.', file: ['intro'], lines: 0 }
  assert.deepEqual(seen.free, { ...whole, onScreen: 1, diagram: [true, true, true, false] }) // (its board is not drawn yet)
  assert.deepEqual(seen.before, { ...without, onScreen: 1, diagram: [true, false, false, false] }, 'no file made before the board is drawn has them either')
  assert.deepEqual(seen.early, ['hidden 1', 'hidden 1', true, 'hidden 0', false, 'hidden', 'visible', 'visible'], 'and nothing is kept for the slate before')
  assert.deepEqual(seen.waiting, { ...without, onScreen: 0 })
  assert.deepEqual(seen.one, { ...without, onScreen: 1 }, 'what one person has earned stays theirs')
  assert.deepEqual(seen.all, { ...whole, onScreen: 1 })
})

// The note is the only red on the slate, so its pixels can be counted in the finished file.
test('a PNG leaves a hidden note out, also one drawn again with fewer pixels; a note the person picked is in it', { timeout: 60000 }, async (t) => {
  const seen = await (await page(t)).evaluate(async () => {
    const [{ Slate }, { hideInFiles }, { slatePng }] = await Promise.all([import('slateboxjs'), import('/app/imports/ui/common/hiddenNotes.mjs'), import('/app/imports/ui/common/slatePicture.mjs')])
    const note = (id, y, backgroundColor) => ({ options: { id, text: id, xPos: 0, yPos: y, width: 200, height: 80, backgroundColor, foregroundColor: '#000000' }, relationships: { associations: [] } })
    const slate = new Slate(document.getElementById('slate'), {})
    await slate.loadJSON(JSON.stringify({ options: {}, nodes: [note('intro', 0, '#00ff00'), note('answer', 200, '#ff0000')] }))
    const look = async (opts = {}, more) => {
      let said
      const file = await slatePng(slate, { scale: 2, asBinary: true, ...opts }, (_, heard) => { said = heard }, more)
      const { width, height } = await createImageBitmap(file), canvas = Object.assign(document.createElement('canvas'), { width, height }), ink = canvas.getContext('2d')
      ink.drawImage(await createImageBitmap(file), 0, 0)
      const { data } = ink.getImageData(0, 0, width, height), found = { red: 0, green: 0 }
      for (let i = 0; i < data.length; i += 4) { const [r, g, b] = data.slice(i, i + 3); if (r > 200 && g < 60 && b < 60) found.red += 1; else if (g > 200 && r < 60 && b < 60) found.green += 1 }
      // (a few pixels are no note, and not none either: their number)
      return { width, bytes: file.size, red: found.red / width / height > 0.02 || found.red || false, green: found.green / width / height > 0.02, smaller: Boolean(said.smaller) }
    }
    const out = { free: await look() }
    hideInFiles(slate, 'board', () => ['answer'])
    out.hidden = await look()
    out.smaller = await look({ maxBytes: Math.floor(out.hidden.bytes * 0.7) })
    out.picked = await look({ nodes: ['answer'] }, { picked: ['answer'] })
    out.pickedSmaller = await look({ nodes: ['answer'], maxBytes: Math.floor(out.picked.bytes * 0.7) }, { picked: ['answer'] })
    return out
  })
  const colors = ({ red, green, smaller }) => ({ red, green, smaller })
  assert.deepEqual(colors(seen.free), { red: true, green: true, smaller: false })
  assert.deepEqual(colors(seen.hidden), { red: false, green: true, smaller: false })
  assert.deepEqual(colors(seen.smaller), { red: false, green: true, smaller: true })
  assert.ok(seen.smaller.width < seen.hidden.width && seen.smaller.bytes < seen.hidden.bytes, JSON.stringify(seen))
  assert.deepEqual(colors(seen.picked), { red: true, green: false, smaller: false })
  assert.deepEqual(colors(seen.pickedSmaller), { red: true, green: false, smaller: true })
})

// The same in the pictures inside a finished PowerPoint file and PDF: a level slide, a turned one, a close-up of the note itself.
test('no slide picture, PowerPoint file or PDF has a hidden note', { timeout: 180000 }, async (t) => {
  const need = createRequire(new URL('../web/app/package.json', import.meta.url)), sharp = need('sharp'), { PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } = need('pdf-lib')
  const files = await (await page(t)).evaluate(async () => {
    const [{ Slate }, { hideInFiles }, pdf] = await Promise.all([import('slateboxjs'), import('/app/imports/ui/common/hiddenNotes.mjs'), import('/app/imports/ui/components/slate/slatePdf.js')])
    const note = (id, y, backgroundColor) => ({ options: { id, text: id, xPos: 0, yPos: y, width: 200, height: 80, backgroundColor, foregroundColor: '#000000' }, relationships: { associations: [] } })
    const slate = new Slate(document.getElementById('slate'), {})
    await slate.loadJSON(JSON.stringify({ options: { containerStyle: { backgroundColor: '#eef4ff', backgroundGrain: { opacity: 0.25 } } }, nodes: [note('intro', 0, '#00ff00'), note('answer', 200, '#ff0000')] }))
    const box = { x: -60, y: -40, width: 320, height: 360 }, step = (more) => ({ box, camera: { fill: 1 }, hide: [], ...more })
    const steps = [step(), step({ camera: { fill: 1, roll: 5 } }), step({ box: { x: 0, y: 190, width: 200, height: 100 }, deep: true })]
    const text = (bytes) => { let out = ''; for (let i = 0; i < bytes.length; i += 32768) out += String.fromCharCode(...bytes.subarray(i, i + 32768)); return btoa(out) }
    const all = async () => ({ slides: (await pdf.deckSlideImages(slate, steps)).map(({ image }) => image.split(',')[1]), powerPoint: text((await pdf.deckPptxBytes(slate, steps, { title: 'T' })).bytes),
      deckPdf: text((await pdf.deckPdfBytes(slate, steps, {})).bytes), slatePdf: text((await pdf.slatePdfBytes(slate, {})).bytes), tiledPdf: text((await pdf.slatePdfBytes(slate, { layout: 'tiled' })).bytes) })
    const free = await all()
    hideInFiles(slate, 'board', () => ['answer'])
    return { free, hidden: await all() }
  })
  const bytes = (text) => Buffer.from(text, 'base64')
  const red = async (picture, raw) => {
    const data = await sharp(picture, raw && { raw }).removeAlpha().raw().toBuffer()
    let count = 0
    for (let i = 0; i < data.length; i += 3) if (data[i] > 170 && data[i + 1] < 90 && data[i + 2] < 90) count += 1
    return count
  }
  const inPdf = async (text) => {
    const found = [], of = ({ dict }, key) => dict.get(PDFName.of(key))
    for (const [, one] of (await PDFDocument.load(bytes(text))).context.enumerateIndirectObjects()) {
      if (!(one instanceof PDFRawStream) || String(of(one, 'Subtype')) !== '/Image' || !String(of(one, 'ColorSpace')).includes('RGB')) continue
      found.push(await (String(of(one, 'Filter')).includes('DCT') ? red(Buffer.from(one.contents)) : red(Buffer.from(decodePDFRawStream(one).decode()), { width: of(one, 'Width').asNumber(), height: of(one, 'Height').asNumber(), channels: 3 })))
    }
    return found
  }
  const counted = async ({ slides, powerPoint, ...pdfs }) => ({ slides: await Promise.all(slides.map((one) => red(bytes(one)))),
    powerPoint: await Promise.all([...readZip(bytes(powerPoint))].filter(([name]) => /^ppt\/media\/.+\.(png|jpe?g)$/.test(name)).map(([, open]) => red(Buffer.from(open())))),
    ...Object.fromEntries(await Promise.all(Object.entries(pdfs).map(async ([name, text]) => [name, await inPdf(text)]))) })
  const free = await counted(files.free), hidden = await counted(files.hidden), said = JSON.stringify({ free, hidden })
  for (const [name, most] of Object.entries({ slides: 3, powerPoint: 3, deckPdf: 3, slatePdf: 1, tiledPdf: 1 })) {
    assert.ok(free[name].length >= most && free[name].some((count) => count > 1000), `${name}, with the note: ${said}`)
    assert.equal(hidden[name].length >= most && hidden[name].every((count) => count === 0), true, `${name}, without it: ${said}`)
  }
  for (const name of ['slides', 'powerPoint', 'deckPdf']) assert.ok(free[name].every((count) => count > 1000), `each step shows it: ${said}`)
})

/** What the brackets or braces opened right before `at` hold. */
const upToClose = (code, at) => {
  for (let i = at, deep = 1; i < code.length; i++) {
    if ('([{'.includes(code[i])) deep += 1
    else if (')]}'.includes(code[i]) && !(deep -= 1)) return code.slice(at, i)
  }
  return ''
}
// How many there are, a film or a page this person has just opened: nothing of a note they don't see.
const OF_THEIR_OWN = (words) => [`${words} nodes selected`, `Copied ${words} node(s)`, `Pasted ${words} node(s)`, `${words} ${words}`, `On ${words}`]
/**
 * Every sentence about a note that the installed engine can say from its canvas (slate.announce), with these words wherever it
 * fills something in. Read out of the engine's own files, so a sentence that is new or says it another way is here by itself.
 * Not the boards', which name their own cards, nor the 3D view's, which has a region of its own (solid-hidden.test.mjs).
 */
function engineSays(words) {
  const said = new Set()
  for (const file of readdirSync(engine + 'dist').filter((name) => name.endsWith('.mjs') && !/^(solid|boards|workshop)/.test(name))) {
    const code = readFileSync(`${engine}dist/${file}`, 'utf8')
    for (const { index } of code.matchAll(/\.announce\??\.?\(/g)) {
      const given = upToClose(code, code.indexOf('(', index) + 1)
      assert.match(given, /["'`]/, `${file}: a sentence that is written somewhere else is not looked at here: announce(${given})`)
      for (let at = given.indexOf('`'); at >= 0; at = given.indexOf('`', at)) {
        let text = ''
        for (at += 1; given[at] !== '`'; at += 1) {
          if (given.startsWith('${', at)) { const filled = upToClose(given, at + 2); text += /^Math\.\w+\(/.test(filled) ? '7' : words; at += filled.length + 2 } else text += given[at]
        }
        at += 1
        said.add(text)
      }
    }
  }
  return [...said].filter((text) => text.includes(words) && !OF_THEIR_OWN(words).includes(text))
}

test('a note kept from the person at the screen is not there for a screen reader, find in page or a selection, and is never read aloud', { timeout: 60000 }, async (t) => {
  const opened = await page(t)
  const at = async (readOnly, taken = false) => {
    await opened.evaluate(async ([reader, gone]) => {
      const [{ Slate }, { attachWorkshop }, , { waitingOn }, { boardDrawn, hideInFiles, unseenUntilDrawn }] = await Promise.all([
        import('slateboxjs'), import('slateboxjs/workshops/model'), import('slateboxjs/workshops/behaviour'), import('/app/imports/api/common/waiting-notes.mjs'), import('/app/imports/ui/common/hiddenNotes.mjs')])
      const note = (id, text, y) => ({ options: { id, text, xPos: 0, yPos: y, width: 200, height: 80 }, relationships: { associations: [] } })
      const board = (laneId) => ({ version: 1, title: 'Guess', lanes: ['tray', 'yes', 'no'].map((id) => ({ id, label: id })), cards: [{ id: 'chip', label: 'Chip', laneId }],
        quiz: { mode: 'practice', tray: 'tray', questions: [{ qid: 'q', prompt: 'Well?', lanes: ['yes', 'no'], cards: ['chip'] }] },
        behaviour: { version: 1, rev: 1, rules: [{ id: 'r', kind: 'reveal', on: true, severity: 'warn', set: { by: 'p', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, after: 'answer', notes: ['answer'] }] } })
      window.said = []
      const now = new Map() // (each region's text, so that only a new one counts as said)
      new MutationObserver(() => { for (const el of document.querySelectorAll('[aria-live]')) if (now.get(el) !== el.textContent) { now.set(el, el.textContent); if (el.textContent) window.said.push(el.textContent) } }).observe(document.getElementById('slate'), { childList: true, subtree: true, characterData: true })
      const slate = new Slate(document.getElementById('slate'), {})
      unseenUntilDrawn([{ id: 'main', notes: ['answer'] }], slate)
      await slate.loadJSON(JSON.stringify({ options: {}, nodes: [note('intro', 'Your turn', 0), ...(gone ? [] : [note('answer', 'Forty-two', 200)])] }))
      // (each of the slate's notes is news of its own, the hidden one last)
      await new Promise((resolve) => setTimeout(resolve, 400))
      let saved = board('tray')
      const live = attachWorkshop(slate, saved, { origin: { x: 400, y: 0 }, readOnly: reader })
      hideInFiles(slate, 'main', () => waitingOn(saved))
      await boardDrawn('main', slate, live)
      window.at = { slate, answered: () => { saved = board('yes'); live.update(saved) }, cleared: () => { saved = board('tray'); live.update(saved) } }
    }, [readOnly, taken])
    return look()
  }
  const look = async () => {
    await opened.waitForTimeout(700)
    const reach = await opened.evaluate(() => {
      const find = (words) => { getSelection().removeAllRanges(); return window.find(words, false, false, true) }, found = [find('Your turn'), find('Forty-two')]
      const range = document.createRange(); range.selectNodeContents(document.getElementById('slate')); getSelection().removeAllRanges(); getSelection().addRange(range)
      const selected = getSelection().toString().includes('Forty-two'); getSelection().removeAllRanges()
      return { found, selected, said: window.said.splice(0).filter((words) => words.includes('Forty-two')) }
    })
    const tree = (await opened.locator('#slate').ariaSnapshot())
    return { ...reach, tree: [tree.includes('Your turn'), tree.includes('Forty-two')] }
  }
  const away = { found: [true, false], selected: false, said: [], tree: [true, false] }
  assert.deepEqual(await at(true), away, 'a reader, the board not answered')
  // What the page goes by (hiddenNotes.mjs MARK, UNSEEN): an engine that hides a note from a reader in another way must change that file with it.
  const drawn = () => opened.evaluate(() => { const el = window.at.slate.nodes.one('answer').svgGroup.node; return [el.hasAttribute('data-workshop-reveal'), el.getAttribute('opacity'), getComputedStyle(el).visibility] })
  assert.deepEqual(await drawn(), [true, '0', 'hidden'], 'the engine marks a note it hides from a reader, and draws it at the opacity "0" exactly')
  await opened.evaluate(() => window.at.slate.announce('Node selected: Forty-two'))
  assert.deepEqual((await look()).said, [], 'nor when it is chosen')
  const sentences = engineSays('Forty-two')
  assert.ok(sentences.length >= 3, `found in the engine: ${sentences}`)
  for (const sentence of sentences) {
    await opened.evaluate((text) => window.at.slate.announce(text), sentence)
    await opened.waitForTimeout(120)
    assert.deepEqual(await opened.evaluate(() => window.said.splice(0)), [], `read aloud to who does not see that note (hiddenNotes.mjs EDITS): ${sentence}`)
  }
  await opened.evaluate(() => window.at.answered())
  const shown = await look()
  assert.deepEqual({ ...shown, selected: true }, { found: [true, true], selected: true, said: ['Revealed: Forty-two'], tree: [true, true] }, 'answered, it is there for everybody, and said')
  await opened.evaluate(() => window.at.cleared())
  assert.deepEqual(await look(), away, 'hidden once more, and what was said of it is gone from the page')
  await opened.evaluate(() => window.at.answered())
  await look()
  await opened.evaluate(() => window.at.slate.announce('Zoom: 90%'))
  await look()
  await opened.evaluate(() => window.at.cleared())
  await look()
  assert.equal(await opened.evaluate(() => [...document.querySelectorAll('#slate [aria-live]')].map((el) => el.textContent).join('')), 'Zoom: 90%', 'what names no hidden note stays')
  await opened.evaluate(() => window.at.slate.removeNode('answer'))
  assert.deepEqual((await look()).said, [], 'nor when somebody takes it off the slate')
  await opened.reload()
  const editor = await at(false)
  assert.deepEqual(editor.tree, [true, true], 'whoever may edit has it, faint')
  assert.deepEqual(await drawn(), [true, '0.55', 'visible'], 'marked for them too, and never at "0"')
  await opened.evaluate(() => window.at.slate.announce('Node selected: Forty-two'))
  assert.deepEqual((await look()).said, ['Node selected: Forty-two'], 'and hears of it')
  // (the words of whatever is added, and none of the hidden note's)
  const hears = async (words) => { await opened.evaluate((text) => window.at.slate.announce(text), words); await opened.waitForTimeout(200); return opened.evaluate(() => window.said.splice(0)) }
  assert.deepEqual(await hears('Node added: A colleague'), ['Node added: A colleague'], 'and of every other change')
  assert.deepEqual(await hears('Line from Your turn to Forty-two'), ['Line from Your turn to Forty-two'], 'and which notes they joined')
  await opened.evaluate(() => window.at.slate.removeNode('answer'))
  await opened.waitForTimeout(200)
  assert.deepEqual(await opened.evaluate(() => window.said.splice(0)), ['Node removed: Forty-two'], 'of the hidden note taken off the slate too')
  assert.deepEqual(await hears('Node added: One more'), ['Node added: One more'], 'and of what changes after that')
  // (the engine says "Node added" 0.1 s late: a colleague's deletion can come in between, before the note is drawn or after)
  for (const wait of [null, 0, 60]) {
    await opened.reload()
    await at(true, true)
    await opened.evaluate(async (ms) => { const { slate } = window.at; slate.addNode({ id: 'answer', text: 'Forty-two', xPos: 0, yPos: 200, width: 200, height: 80 }); if (ms !== null) await new Promise((resolve) => setTimeout(resolve, ms)); slate.nodes.remove('answer') }, wait)
    assert.deepEqual((await look()).said, [], `a hidden note gone again before it is said to have come (${wait === null ? 'at once' : wait + ' ms'})`)
  }
  await opened.evaluate(() => { const { slate } = window.at; slate.addNode({ id: 'answer', text: 'Forty-two', xPos: 0, yPos: 200, width: 200, height: 80 }); const node = slate.nodes.one('answer'), drawn = node.svgGroup; node.svgGroup = null; slate.announce('Node added: Forty-two'); node.svgGroup = drawn })
  assert.deepEqual((await look()).said, [], 'nor one that is not drawn yet')
  await opened.reload()
  await at(false, true)
  await opened.evaluate(() => window.at.slate.addNode({ id: 'two', text: 'Two more', xPos: 0, yPos: 400, width: 200, height: 80 }))
  await opened.waitForTimeout(400)
  assert.deepEqual(await opened.evaluate(() => window.said.splice(0)), ['Node added: Two more'], 'also on a slate opened after the hidden note was taken off, whose board still names it')
  assert.deepEqual(await hears('Node selected: Your turn'), ['Node selected: Your turn'], 'and which note is chosen there')
})

test('a number a style drew out of a hidden note is unseen on the canvas with it, in no file, and there again once it is answered', { timeout: 60000 }, async (t) => {
  const seen = await (await page(t)).evaluate(async () => {
    const [{ Slate }, { attachWorkshop }, , { quotingArt, waitingOn }, { boardDrawn, hiddenSettled, hiddenWords, hideInFiles, unseenUntilDrawn, withoutHidden }, { slateSvg }] = await Promise.all([
      import('slateboxjs'), import('slateboxjs/workshops/model'), import('slateboxjs/workshops/behaviour'), import('/app/imports/api/common/waiting-notes.mjs'),
      import('/app/imports/ui/common/hiddenNotes.mjs'), import('/app/imports/ui/common/slatePicture.mjs')])
    const note = (id, text, y, styleRole) => ({ options: { id, text, xPos: 0, yPos: y, width: 200, height: 80, ...(styleRole && { styleRole }) }, relationships: { associations: [] } })
    const nodes = [note('intro', 'Guess the growth', 0), note('answer', 'Sales grew 42% in Spain', 200), note('big', '42%', 400, 'number'), note('title', 'Guess the growth', 600, 'title')]
    const slate = new Slate(document.getElementById('slate'), {})
    const board = (laneId) => ({ version: 1, title: 'Guess', lanes: ['tray', 'yes', 'no'].map((id) => ({ id, label: id })), cards: [{ id: 'chip', label: 'Chip', laneId }],
      quiz: { mode: 'practice', tray: 'tray', questions: [{ qid: 'q', prompt: 'Well?', lanes: ['yes', 'no'], cards: ['chip'] }] },
      behaviour: { version: 1, rev: 1, rules: [{ id: 'r', kind: 'reveal', on: true, severity: 'warn', set: { by: 'p', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, after: 'answer', notes: ['answer'] }] } })
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
    const onScreen = (id) => getComputedStyle(slate.nodes.one(id).svgGroup.node).visibility
    const look = async () => { const json = slate.exportJSON(), file = withoutHidden(typeof json === 'string' ? JSON.parse(json) : json, slate), svg = await slateSvg(slate, {})
      return { big: onScreen('big'), title: onScreen('title'), svg: /42%/.test(svg), file: file.nodes.map((n) => n.options.id), said: hiddenWords(slate) } }
    const out = {}
    unseenUntilDrawn([{ id: 'main', notes: ['answer'], art: [...quotingArt(nodes, new Set(['answer']))] }], slate)
    await slate.loadJSON(JSON.stringify({ options: {}, nodes }))
    out.early = await look()
    let saved = board('tray')
    const live = attachWorkshop(slate, saved, { origin: { x: 400, y: 0 }, readOnly: true })
    const undo = hideInFiles(slate, 'main', () => waitingOn(saved), () => quotingArt)
    hiddenSettled(slate)
    await boardDrawn('main', slate, live)
    out.reader = await look()
    live.setReadOnly(false); await wait(600)
    out.editor = await look()
    out.faint = slate.nodes.one('answer').svgGroup.node.getAttribute('opacity')
    // a style put on meanwhile writes the number once more
    slate.nodes.one('title').options.text = 'Spain: 42%'; slate.nodes.one('title').svgGroup.node.append(document.createElementNS('http://www.w3.org/2000/svg', 'g')); await wait(200)
    out.written = onScreen('title')
    slate.nodes.one('title').options.text = 'Guess the growth'; slate.nodes.one('title').svgGroup.node.lastChild.remove(); await wait(200)
    out.own = Object.keys(JSON.parse(typeof slate.exportJSON() === 'string' ? slate.exportJSON() : JSON.stringify(slate.exportJSON())).nodes).length
    // one person's own answer
    live.setReadOnly(true); live.update(board('yes'))
    for (let i = 0; i < 60 && onScreen('big') !== 'visible'; i += 1) await wait(50)
    out.one = await look()
    saved = board('yes'); hiddenSettled(slate)
    out.all = await look()
    // cleared again, then the board is gone
    saved = board('tray'); live.update(saved); hiddenSettled(slate); await wait(600)
    out.again = await look()
    undo()
    out.gone = [onScreen('big'), [...document.head.querySelectorAll('style')].some((one) => one.textContent.includes('"big"') || one.textContent.includes('=big]'))]
    return out
  })
  const ids = ['intro', 'answer', 'big', 'title'], waiting = { big: 'hidden', title: 'visible', svg: false, file: ['intro', 'title'], said: '1 note stays hidden until its board is answered.' }
  assert.deepEqual(seen.early, waiting, 'before the board is drawn')
  assert.deepEqual(seen.reader, waiting); assert.deepEqual(seen.editor, waiting)
  assert.ok(Number(seen.faint) > 0 && Number(seen.faint) < 1, `an editor sees the note faint: ${seen.faint}`)
  assert.equal(seen.written, 'hidden', 'also what is written while the board waits')
  assert.equal(seen.own, 4, 'the slate itself keeps it')
  assert.deepEqual(seen.one, { ...waiting, big: 'visible' }, 'whoever has answered sees it; a file goes without')
  assert.deepEqual(seen.all, { big: 'visible', title: 'visible', svg: true, file: ids, said: '' })
  assert.deepEqual(seen.again, waiting)
  assert.deepEqual(seen.gone, ['visible', false])
})

test('a slate that wears a style: its picture and its talk are framed on the notes in sight, and a hidden note is in neither', { timeout: 60000 }, async (t) => {
  const note = (id, text, x) => ({ options: { id, text, xPos: x, yPos: 5000, width: 200, height: 80 }, relationships: { associations: [] } })
  const { slate: worn } = wearStyle({ options: {}, nodes: [note('intro', 'Your turn', 5000), note('two', 'Second', 5300), note('answer', 'Forty-two', 9000)] }, { id: 'voyage' }, { ambient: true })
  const seen = await (await page(t)).evaluate(async (json) => {
    const [{ Slate }, { hiddenNotes, hideInFiles }, { slateSvg }, { default: prepareSlateSurface }, { previewFrame }] = await Promise.all([import('slateboxjs'), import('/app/imports/ui/common/hiddenNotes.mjs'), import('/app/imports/ui/common/slatePicture.mjs'),
      import('/app/imports/ui/components/presentations/prepareSlateSurface.js'), import('/app/imports/ui/components/presentations/previewFrame.mjs')])
    const slate = new Slate(document.getElementById('slate'), {})
    await slate.loadJSON(JSON.stringify(json))
    await new Promise((resolve) => setTimeout(resolve, 500))
    let hidden = []
    hideInFiles(slate, 'main', () => hidden)
    const look = async () => {
      const { svg, rawSvg } = await prepareSlateSurface(slate), hid = hiddenNotes(slate), frame = previewFrame(slate.nodes.allNodes.filter(({ options }) => !hid.has(options.id)))
      const says = (drawing) => [drawing.includes('Second'), drawing.includes('Forty-two')], wide = (drawing) => Number(/viewBox="([^"]*)"/.exec(drawing)[1].split(/[ ,]+/)[2])
      const file = await slateSvg(slate, { frame })
      return { stage: says(svg), talk: says(rawSvg), link: says(file), same: Math.abs(wide(rawSvg) - frame.width) < 1, width: frame.width }
    }
    const answered = await look()
    hidden = ['answer']
    return { answered, hidden: await look() }
  }, worn)
  const { width: all, ...open } = seen.answered, { width: some, ...kept } = seen.hidden
  assert.deepEqual(open, { stage: [true, true], talk: [true, true], link: [true, true], same: true })
  assert.deepEqual(kept, { stage: [true, false], talk: [true, false], link: [true, false], same: true })
  assert.ok(some < all / 3, `framed on the two notes in sight (${Math.round(some)} of ${Math.round(all)})`)
})

test('a design\'s place that waits for a photo: the drawing of its talk has the note and not its words', { timeout: 60000 }, async (t) => {
  const note = (id, text, x, more) => ({ options: { id, text, xPos: x, yPos: 5000, width: 200, height: 80, ...more }, relationships: { associations: [] } })
  const seen = await (await page(t)).evaluate(async (json) => {
    const [{ Slate }, { default: prepareSlateSurface }] = await Promise.all([import('slateboxjs'), import('/app/imports/ui/components/presentations/prepareSlateSurface.js')])
    const slate = new Slate(document.getElementById('slate'), {})
    await slate.loadJSON(JSON.stringify(json))
    await new Promise((resolve) => setTimeout(resolve, 500))
    const { svg, rawSvg, layout } = await prepareSlateSurface(slate)
    const says = (drawing) => { const drawn = new DOMParser().parseFromString(drawing, 'image/svg+xml'); return ['place', 'name'].map((id) => { const one = drawn.querySelector(`[data-node-id="${id}"]`); return [Boolean(one?.querySelector('path')), one?.textContent.replace(/\s+/g, ' ').trim()] }) }
    return { stage: says(svg), talk: says(rawSvg), layout: JSON.stringify(layout).includes('Put your photo'), canvas: document.getElementById('slate').textContent.includes('Put your photo') }
  }, { options: {}, nodes: [note('place', 'Put your photo here', 5000, { slot: 'picture', backgroundColor: '#dcd3c2' }), note('name', 'Lost cat', 5300)] })
  const want = [[true, ''], [true, 'Lost cat']]
  assert.deepEqual(seen, { stage: want, talk: want, layout: false, canvas: true })
})

test('the picture of a hidden note: its address is in no drawing, a picture in sight stays, and the canvas is left as it was', { timeout: 60000 }, async (t) => {
  const opened = await page(t)
  await opened.route('https://example.com/**', (route) => route.fulfill({ contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') }))
  const seen = await opened.evaluate(async () => {
    const [{ Slate }, { hideInFiles }, { forExport, slateSvg }, { default: prepareSlateSurface }] = await Promise.all([import('slateboxjs'), import('/app/imports/ui/common/hiddenNotes.mjs'), import('/app/imports/ui/common/slatePicture.mjs'), import('/app/imports/ui/components/presentations/prepareSlateSurface.js')])
    const note = (id, y, over) => ({ options: { id, text: id, xPos: 0, yPos: y, width: 200, height: 80, ...over }, relationships: { associations: [] } })
    const slate = new Slate(document.getElementById('slate'), {})
    await slate.loadJSON(JSON.stringify({ options: {}, nodes: [note('intro', 0, { image: 'https://example.com/shown.png' }), note('answer', 200, { image: 'https://example.com/quokka.png' }), note('faded', 400, { backgroundColorAsGradient: true, backgroundGradientType: 'linear', backgroundGradientColors: ['#ff0000', '#00ff00'] })] }))
    await new Promise((resolve) => setTimeout(resolve, 500))
    const says = (svg) => [svg.includes('quokka.png'), svg.includes('shown.png'), (svg.match(/url\(["']?#([^"')]+)/g) ?? []).every((ref) => svg.includes(`id="${ref.replace(/^url\(["']?#/, '')}"`))]
    const look = async () => {
      const surface = await prepareSlateSurface(slate)
      return { file: says(await slateSvg(slate, {})), stage: says(surface.svg), raw: says(surface.rawSvg), copied: says(forExport(() => { const out = slate.svg({ nodes: ['intro'] }); return typeof out === 'string' ? out : out.svg }, { slate, picked: ['intro'] })),
        pickedItself: says(forExport(() => { const out = slate.svg({ nodes: ['answer'] }); return typeof out === 'string' ? out : out.svg }, { slate, picked: ['answer'] })) }
    }
    const canvas = () => document.querySelector('#slate svg').outerHTML
    const out = { free: await look() }
    let hidden = ['answer']
    hideInFiles(slate, 'main', () => hidden)
    const before = canvas()
    out.hidden = await look()
    out.same = canvas() === before
    hidden = []
    out.answered = await look()
    return out
  })
  const all = [true, true, true], without = [false, true, true]
  assert.deepEqual(seen.free, { file: all, stage: all, raw: all, copied: all, pickedItself: all })
  assert.deepEqual(seen.hidden, { file: without, stage: without, raw: without, copied: without, pickedItself: all })
  assert.equal(seen.same, true, 'nothing on the canvas is marked afterwards')
  assert.deepEqual(seen.answered, seen.free)
})
test('the stage shows a board\'s cards where the change that hid or showed a note put them, and never an older drawing over a newer one', { timeout: 60000 }, async (t) => {
  const seen = await (await page(t)).evaluate(async () => {
    const [{ Slate }, { hideInFiles, hiddenSettled }, { stageCopy }, { default: prepareSlateSurface, stageFollowsHidden }] = await Promise.all([import('slateboxjs'),
      import('/app/imports/ui/common/hiddenNotes.mjs'), import('/app/imports/ui/components/presentations/stageCopy.mjs'), import('/app/imports/ui/components/presentations/prepareSlateSurface.js')])
    const note = (id, text, x, y) => ({ options: { id, text, xPos: x, yPos: y, width: 200, height: 80 }, relationships: { associations: [] } })
    const slate = new Slate(document.getElementById('slate'), {})
    await slate.loadJSON(JSON.stringify({ options: {}, nodes: [note('answer', 'Forty-two', 0, 0), note('edge', 'Edge', 900, 0), note('card', 'chip', 300, 300)] }))
    const pictures = []
    let ids = [], sets = 0
    const undo = hideInFiles(slate, 'main', () => ids), surface = await prepareSlateSurface(slate)
    let stage = { slateSVG: surface.svg, orientData: surface.orient, presentationData: surface.layout, slateJSON: stageCopy(slate) }
    const stop = stageFollowsHidden(slate, (change) => { sets += 1; stage = change(stage); pictures.push([ids.length > 0, stage.slateSVG]) }), wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
    const card = () => { const box = document.body.appendChild(document.createElement('div')); box.innerHTML = stage.slateSVG; const el = box.querySelector('[data-node-id="card"]'), { x } = el.getBBox(), at = Math.round(x + (el.getCTM().e - box.querySelector('svg').getCTM().e)); box.remove(); return at }
    const look = () => ({ answer: [stage.slateSVG.includes('Forty-two'), stage.slateJSON.includes('Forty-two')], card: card(), kept: JSON.parse(stage.slateJSON).nodes.find((n) => n.options.id === 'card').options.xPos })
    // (as a board does it: what waits is known first, its card moves a moment later)
    const turn = async (hidden, x, ms = 180, before = 60) => { ids = hidden; hiddenSettled(slate); await wait(before); slate.nodes.one('card').position(x, 300, undefined, undefined, ms) }
    const start = card(), out = { start: look() }
    await turn(['answer'], 600); await wait(250); out.soon = look().answer
    await wait(1500); out.hidden = look()
    await turn([], 300); await wait(20); await turn(['answer'], 600); await wait(1800); out.quick = look()
    await turn([], 300, 1100); await wait(2200); out.slow = look()
    await turn(['answer'], 600, 180, 900); await wait(1600); out.late = look(); await turn([], 300); await wait(1800)
    // (every picture on the stage is a whole one, and none has the note again while it is hidden)
    out.pictures = pictures.map(([hid, svg]) => [(svg.match(/data-node-id="(?:edge|card)"/g) ?? []).length, hid && svg.includes('Forty-two')])
    await turn(['answer'], 600); stop(); const at = sets; await wait(1500); out.after = sets - at
    undo()
    for (const one of [out.start, out.hidden, out.quick, out.slow, out.late]) one.card -= start
    return out
  })
  assert.deepEqual(seen.start, { answer: [true, true], card: 0, kept: 300 })
  assert.deepEqual(seen.soon, [false, false], 'the note is gone at once')
  assert.deepEqual(seen.hidden, { answer: [false, false], card: 300, kept: 600 }, 'and the card stands where it was put')
  assert.deepEqual(seen.quick, { answer: [false, false], card: 300, kept: 600 }, 'answered and cleared at once: the last word counts')
  assert.deepEqual(seen.slow, { answer: [true, true], card: 0, kept: 300 }, 'a card that takes its time is waited for')
  assert.deepEqual(seen.late, { answer: [false, false], card: 300, kept: 600 }, 'and so is one that a slow machine sets off late')
  assert.ok(seen.pictures.length >= 8 && seen.pictures.every(([notes]) => notes === 2), JSON.stringify(seen.pictures))
  assert.equal(seen.after, 0, 'nothing more once the talk is closed')
})

test('a talk plays without it and shows it once it is answered, with nothing else moved', { timeout: 60000 }, async (t) => {
  const seen = await (await page(t)).evaluate(async () => {
    const [{ Slate }, { hideInFiles, hiddenSettled, onHiddenChange }, { stageCopy }, { default: prepareSlateSurface, retakeStage }] = await Promise.all([import('slateboxjs'),
      import('/app/imports/ui/common/hiddenNotes.mjs'), import('/app/imports/ui/components/presentations/stageCopy.mjs'), import('/app/imports/ui/components/presentations/prepareSlateSurface.js')])
    const { playableDeck } = await import('/app/imports/ui/components/presentations/presentationBake.mjs')
    const note = (id, text, x, y) => ({ options: { id, text, xPos: x, yPos: y, width: 200, height: 80 }, relationships: { associations: id === 'intro' ? [{ id: 'l', parentId: 'intro', childId: 'answer' }] : [] } })
    const slate = new Slate(document.getElementById('slate'), {})
    // (the hidden one stands at the edge of the slate)
    await slate.loadJSON(JSON.stringify({ options: {}, nodes: [note('intro', 'Your turn', 0, 0), note('answer', 'Forty-two', 300, 700)] }))
    let ids = ['answer'], told = 0, stage = {}
    const undo = hideInFiles(slate, 'main', () => ids), set = (change) => { stage = change(stage) }
    const look = () => ({ picture: stage.slateSVG.includes('Forty-two'), copy: stage.slateJSON.includes('Forty-two'), lines: JSON.parse(stage.slateJSON).nodes.flatMap((n) => n.relationships?.associations ?? []).length, plan: JSON.stringify(stage.presentationData).includes('Forty-two'), places: JSON.stringify(stage.presentationData).includes('"answer"') })
    const at = () => /viewBox="[^"]*"/.exec(stage.slateSVG)[0]
    const surface = await prepareSlateSurface(slate)
    stage = { slateSVG: surface.svg, orientData: surface.orient, presentationData: surface.layout, slateJSON: stageCopy(slate) }
    const stop = onHiddenChange(slate, async () => { told += 1; await retakeStage(slate, set) })
    const settle = async () => { hiddenSettled(slate); await new Promise((resolve) => setTimeout(resolve, 400)) }
    // (a styled deck frames its steps from the copy: the note's place is framed and lit from the start)
    const steps = () => JSON.stringify(playableDeck({ viewpoints: [{ nodeIds: ['intro'] }, { nodeIds: ['answer'] }, { nodeIds: ['intro', 'answer'] }], slateJSON: stage.slateJSON }).steps.map((step) => [step.box, step.lit]))
    const out = { before: look() }, first = at(), framed = steps()
    await settle()
    out.toldOfNothing = told
    // Who may edit sees such a note faint on the canvas, answered or not: the stage shows it in full.
    const drawn = slate.nodes.one('answer').svgGroup.node
    drawn.setAttribute('data-workshop-reveal', '')
    drawn.setAttribute('opacity', '0.55')
    ids = []
    await settle()
    out.told = told
    const group = new DOMParser().parseFromString(stage.slateSVG, 'image/svg+xml').querySelector('[data-node-id="answer"]')
    out.faint = [group?.getAttribute('opacity') ?? null, drawn.getAttribute('opacity')]
    out.after = look()
    out.still = at() === first && steps() === framed && framed.includes('"answer"')
    stop()
    ids = ['answer']
    await settle()
    out.toldAfterTheEnd = told
    undo()
    return out
  })
  const before = { picture: false, copy: false, lines: 0, plan: false, places: true }
  assert.deepEqual(seen, { before, toldOfNothing: 0, told: 1, faint: [null, '0.55'], after: { ...before, picture: true, copy: true, lines: 1 }, still: true, toldAfterTheEnd: 1 })
})

test('a talk opened before its board is drawn, or while a note is hidden again, says nothing of that note', { timeout: 60000 }, async (t) => {
  const seen = await (await page(t)).evaluate(async () => {
    const [{ Slate }, { hideInFiles, hiddenSettled, onHiddenChange, unseenUntilDrawn }, { stageCopy }, { default: prepareSlateSurface, retakeStage }, { pushInDeckRecord }, { default: buildFallbackPresentation }, { composeDeck, localDirection }, { STYLE_IDS }] = await Promise.all([import('slateboxjs'),
      import('/app/imports/ui/common/hiddenNotes.mjs'), import('/app/imports/ui/components/presentations/stageCopy.mjs'), import('/app/imports/ui/components/presentations/prepareSlateSurface.js'),
      import('/app/imports/ui/components/presentations/presentationPushIns.mjs'), import('/app/imports/ui/components/presentations/buildFallbackPresentation.mjs'), import('/app/imports/ui/components/presentations/presentationCompose.mjs'), import('/app/imports/ui/components/presentations/presentationStyles.mjs')])
    const note = (id, text, x, y) => ({ options: { id, text, xPos: x, yPos: y, width: 200, height: 80 }, relationships: { associations: [] } })
    const slate = new Slate(document.getElementById('slate'), {})
    await slate.loadJSON(JSON.stringify({ options: {}, nodes: [note('intro', 'Your turn', 0, 0), note('two', 'Second', 300, 0), note('three', 'Third', 600, 0), note('answer', 'Forty-two, said the machine at last', 300, 700)] }))
    let stage = {}, raw = ''
    // what PresentSlate puts on the stage
    const open = async () => {
      const made = await prepareSlateSurface(slate), local = pushInDeckRecord({ layout: made.layout, name: 'Talk', scenes: [] })
      raw = made.rawSvg
      stage = { slateSVG: made.svg, orientData: made.orient, presentationData: made.layout, slateJSON: stageCopy(slate), viewpoints: local.viewpoints, plain: buildFallbackPresentation(made.layout, 'Talk').viewpoints, deckLook: { direction: local.direction, style: local.style } }
    }
    // (a line left blank here keeps what it said in its mark, for this page's own saves: hidden-lines.mjs)
    const { withoutMarks, hasHiddenLines } = await import('/app/imports/api/common/hidden-lines.mjs')
    const told = () => Object.entries({ ...stage, raw }).filter(([name, part]) => /forty-two/i.test(JSON.stringify(['viewpoints', 'deckLook'].includes(name) ? withoutMarks(part) : part))).map(([name]) => name).sort()
    unseenUntilDrawn([{ id: 'main', notes: ['answer'] }], slate)
    await open()
    const out = { early: told(), places: JSON.stringify(stage.presentationData).includes('"answer"') }
    unseenUntilDrawn([], slate)
    await open()
    // a talk nobody wrote words for has no captions: somebody writes one about the answer
    const about = stage.viewpoints.findLastIndex(({ nodeIds, layout }) => nodeIds.includes('answer') && !['title', 'overview', 'finale'].includes(layout))
    stage.viewpoints = stage.viewpoints.map((step, k) => (k === about ? { ...step, narrative: 'What it says is forty-two' } : step))
    out.shown = told()
    const steps = stage.viewpoints.length, others = JSON.stringify(stage.deckLook).includes('Your turn')
    // the lines Slatebox takes from the notes by itself: a plain talk's, and each style's headings
    const says = (value) => /forty-two/i.test(JSON.stringify(withoutMarks(value)))
    const looks = STYLE_IDS.map((style) => ({ style: { id: style }, direction: localDirection(stage.presentationData, { name: 'Talk', style }) })), bare = stage.plain
    out.taken = { plain: says(bare), styles: looks.filter(says).length }
    const stop = onHiddenChange(slate, () => retakeStage(slate, (change) => {
      const { plain, ...rest } = stage, now = change(rest)
      if (now.presentationData !== rest.presentationData) out.untold = { plain: says(change({ ...rest, viewpoints: bare }).viewpoints), styles: looks.filter((deckLook) => says(change({ ...rest, deckLook }).deckLook)).length }
      stage = { ...now, plain }
    }, { onRaw: (svg) => { raw = svg } }))
    const undo = hideInFiles(slate, 'main', () => ['answer'])
    hiddenSettled(slate)
    await new Promise((resolve) => setTimeout(resolve, 600))
    out.after = told()
    out.kept = [stage.viewpoints.length === steps, others && JSON.stringify(stage.deckLook).includes('Your turn')]
    out.composed = /forty-two/i.test(JSON.stringify(withoutMarks(composeDeck(stage.presentationData, stage.deckLook.direction, { style: stage.deckLook.style }))))
    out.marked = [stage.viewpoints, stage.deckLook.direction].map(hasHiddenLines)
    stop(); undo()
    return out
  })
  const all = ['deckLook', 'plain', 'presentationData', 'raw', 'slateJSON', 'slateSVG', 'viewpoints']
  const { taken, untold, ...rest } = seen
  assert.ok(taken.plain && taken.styles >= 4, `the note's words are a line of its own in these talks: ${JSON.stringify(taken)}`)
  assert.deepEqual(untold, { plain: false, styles: 0 }, 'a line Slatebox took from the note goes with it, in every style')
  // ("plain" is the test's own copy, never taken again: it shows the steps did have the words)
  assert.deepEqual(rest, { early: [], places: true, shown: all, after: ['plain'], kept: [true, true], composed: false, marked: [true, true] })
})

test('a board that goes while its slate is still on the page gives nothing away; one that is off the slate gives its notes back', { timeout: 60000 }, async (t) => {
  const seen = await (await page(t)).evaluate(async () => {
    const [{ Slate }, { attachWorkshop }, , { quotingArt, waitingOn }, { boardDrawn, hiddenSettled, hideInFiles, leftOut, seenAgain, unseenAgain }] = await Promise.all([
      import('slateboxjs'), import('slateboxjs/workshops/model'), import('slateboxjs/workshops/behaviour'), import('/app/imports/api/common/waiting-notes.mjs'), import('/app/imports/ui/common/hiddenNotes.mjs')])
    const note = (id, text, y, more = {}) => ({ options: { id, text, xPos: 0, yPos: y, width: 200, height: 80, ...more }, relationships: { associations: [] } })
    const board = (laneId) => ({ version: 1, title: 'Guess', lanes: ['tray', 'yes', 'no'].map((id) => ({ id, label: id })), cards: [{ id: 'chip', label: 'Chip', laneId }],
      quiz: { mode: 'practice', tray: 'tray', questions: [{ qid: 'q', prompt: 'Well?', lanes: ['yes', 'no'], cards: ['chip'] }] },
      behaviour: { version: 1, rev: 1, rules: [{ id: 'r', kind: 'reveal', on: true, severity: 'warn', set: { by: 'p', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, after: 'answer', notes: ['answer'] }] } })
    const slate = new Slate(document.getElementById('slate'), {}), pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })
    await slate.loadJSON(JSON.stringify({ options: {}, nodes: [note('intro', 'Your turn', 0), note('answer', 'Quokka sales tripled', 200), note('quote', 'Quokka sales tripled', 400, { styleRole: 'caption' })] }))
    let saved, live, undo
    const draw = async (at) => { saved = board(at); live = attachWorkshop(slate, saved, { origin: { x: 400, y: 0 }, readOnly: true }); undo = hideInFiles(slate, 'main', () => waitingOn(saved), () => quotingArt); hiddenSettled(slate); await boardDrawn('main', slate, live); await pause(500) }
    // what is in sight now: the note, what a style wrote out of it, and another note
    const sight = () => ['answer', 'quote', 'intro'].map((id) => { const el = slate.nodes.one(id).svgGroup.node; return getComputedStyle(el).visibility === 'visible' && Number(el.getAttribute('opacity') ?? 1) > 0 })
    const out = {}
    await draw('tray'); out.waits = sight()
    // access ends, as useWorkshopOnCanvas does it: at once, and a moment later
    unseenAgain('main', slate); live.destroy(); undo({ lost: true }); out.gone = [sight()]; await pause(400); out.gone.push(sight()); out.file = [...leftOut(slate)].sort()
    // it comes back, and is answered
    await draw('tray'); out.back = sight(); saved = board('yes'); live.update(saved); hiddenSettled(slate); await pause(700); out.answered = sight()
    unseenAgain('main', slate); live.destroy(); undo({ lost: true }); await pause(100); out.answeredGone = sight()
    // the page is left, and the board is known to be off the slate a moment later
    await draw('tray'); unseenAgain('main', slate); live.destroy(); undo(); out.left = sight(); seenAgain('main', slate); await pause(100); out.off = [sight(), leftOut(slate).size]
    return out
  })
  const hidden = [false, false, true], all = [true, true, true]
  assert.deepEqual(seen, { waits: hidden, gone: [hidden, hidden], file: ['answer', 'quote'], back: hidden, answered: all, answeredGone: all, left: hidden, off: [all, 0] })
  const hook = readFileSync(app + 'imports/ui/components/workshop/useWorkshopOnCanvas.js', 'utf8')
  assert.match(hook, /if \(!offTheSlate\(\)\) unseenAgain\(boardId, engine\)\n\s+try \{ board\.destroy\(\) \}/)
  assert.match(hook, /if \(taken\) seenAgain\(boardId, engine\)/)
})

test('a line to a note that waits is out of sight with it, its words and its place to click too, from the first frame on', { timeout: 60000 }, async (t) => {
  const seen = await (await page(t)).evaluate(async () => {
    const [{ Slate }, { attachWorkshop }, , { quotingArt, waitingOn }, { boardDrawn, hiddenSettled, hideInFiles, seenAgain, unseenAgain, unseenUntilDrawn }] = await Promise.all([
      import('slateboxjs'), import('slateboxjs/workshops/model'), import('slateboxjs/workshops/behaviour'), import('/app/imports/api/common/waiting-notes.mjs'), import('/app/imports/ui/common/hiddenNotes.mjs')])
    const line = (parentId, childId, label) => ({ id: `${parentId}-${childId}`, parentId, childId, lineColor: '#333333', lineWidth: 3, showChildArrow: true, label })
    const note = (id, x, lines = []) => ({ options: { id, text: `Note ${id}`, xPos: x, yPos: 0, width: 120, height: 60 }, relationships: { associations: lines } })
    const board = (laneId) => ({ version: 1, title: 'Guess', lanes: ['tray', 'yes', 'no'].map((id) => ({ id, label: id })), cards: [{ id: 'chip', label: 'Chip', laneId }],
      quiz: { mode: 'practice', tray: 'tray', questions: [{ qid: 'q', prompt: 'Well?', lanes: ['yes', 'no'], cards: ['chip'] }] },
      behaviour: { version: 1, rev: 1, rules: [{ id: 'r', kind: 'reveal', on: true, severity: 'warn', set: { by: 'p', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, after: 'answer', notes: ['answer'] }] } })
    const slate = new Slate(document.getElementById('slate'), {}), pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })
    // the lines whose parts (line, label, its ground, place to click) are all in sight, or all out of it and not to be clicked; any other is 'half'
    const sight = () => Object.fromEntries((slate.nodes.allNodes ?? []).flatMap((one) => [...(one.connector?.connections ?? [])].filter(([, { source }]) => source === one).map(([id, { connectable: c }]) => {
      const parts = [c.connector, c.label, c.labelBg, c.hitArea].map((part) => getComputedStyle(part.node))
      const there = parts.map(({ visibility }) => visibility === 'visible')
      return [id, there.every(Boolean) && parts[3].pointerEvents !== 'none' ? true : !there.some(Boolean) && parts.every(({ pointerEvents }) => pointerEvents === 'none') ? false : 'half']
    })))
    const out = {}
    let saved = board('tray'), live, undo
    unseenUntilDrawn([{ id: 'main', notes: ['answer'] }], slate)
    const frames = []; let watching = true
    const frame = () => { const now = sight(); if (Object.keys(now).length) frames.push(Object.entries(now).every(([id, one]) => one === (id === 'intro-two'))); if (watching) requestAnimationFrame(frame) }
    requestAnimationFrame(frame)
    await slate.loadJSON(JSON.stringify({ options: {}, nodes: [note('intro', 0, [line('intro', 'answer', 'so'), line('intro', 'two', 'then')]), note('answer', 300, [line('answer', 'two', 'and')]), note('two', 600)] }))
    await pause(200); out.early = sight()
    const draw = async (readOnly = true) => { live = attachWorkshop(slate, saved, { origin: { x: 0, y: 400 }, readOnly }); undo = hideInFiles(slate, 'main', () => waitingOn(saved), () => quotingArt); hiddenSettled(slate); await boardDrawn('main', slate, live); await pause(500) }
    await draw(); out.waits = sight()
    // a line that somebody draws to it, and new words on one, while it waits
    const { connector } = slate.nodes.one('two'); connector.enable?.(); connector.connectTo(slate.nodes.one('answer'), { connectionId: 'two-answer', label: 'back', lineColor: '#333333', lineWidth: 3 }); await Promise.resolve(); out.drawn = sight()
    slate.nodes.one('intro').connector.connections.get('intro-answer').connectable.setLabel(''); slate.nodes.one('intro').connector.connections.get('intro-answer').connectable.setLabel('so now'); await Promise.resolve(); out.words = sight()
    watching = false; out.frames = [frames.length > 9, frames.every(Boolean)]
    // access ends; the board is back, and answered; it goes from the slate
    unseenAgain('main', slate); live.destroy(); undo({ lost: true }); await Promise.resolve(); out.gone = [sight()]; await pause(300); out.gone.push(sight())
    await draw(); saved = board('yes'); live.update(saved); hiddenSettled(slate); await pause(700); out.answered = sight()
    saved = board('tray'); live.update(saved); hiddenSettled(slate); await pause(700); out.again = sight()
    unseenAgain('main', slate); live.destroy(); undo(); seenAgain('main', slate); await pause(100); out.off = sight()
    // who may edit sees the note faint, and its lines as they are
    await draw(false); out.editor = sight()
    return out
  })
  const three = { 'intro-answer': false, 'intro-two': true, 'answer-two': false }, four = { ...three, 'two-answer': false }, all = Object.fromEntries(Object.keys(four).map((id) => [id, true]))
  assert.deepEqual(seen, { early: three, waits: three, drawn: four, words: four, frames: [true, true], gone: [four, four], answered: all, again: four, off: all, editor: all })
})

test('the SVG for design tools, whole or of the notes selected, has neither the note, nor its line, nor its name on a layer', { timeout: 60000 }, async (t) => {
  const seen = await (await page(t)).evaluate(async () => {
    const [{ Slate }, { ONLY_HIDDEN, hideInFiles, hiddenWords, shownOf }, { designSvg }] = await Promise.all([import('slateboxjs'), import('/app/imports/ui/common/hiddenNotes.mjs'), import('/app/imports/ui/common/designSvg.mjs')])
    const note = (id, text, y) => ({ options: { id, text, xPos: 0, yPos: y, width: 200, height: 80 }, relationships: { associations: id === 'intro' ? [{ id: 'l', parentId: 'intro', childId: 'answer' }, { id: 'm', parentId: 'intro', childId: 'last' }] : [] } })
    const slate = new Slate(document.getElementById('slate'), {})
    await slate.loadJSON(JSON.stringify({ options: {}, nodes: [note('intro', 'Your turn', 0), note('answer', 'Forty-two', 200), note('last', 'Thanks', 400)] }))
    const look = async (nodes) => {
      const { svg, notes } = await designSvg(slate, { ...(nodes && { nodes }) })
      return [/Forty-two/.test(svg), (svg.match(/ to (Forty-two|Thanks)"/g) ?? []).length, /Thanks/.test(svg), notes.some((words) => /stays? hidden/.test(words))]
    }
    const out = { free: await look(), words: ONLY_HIDDEN }
    hideInFiles(slate, 'main', () => ['answer'])
    out.whole = await look()
    out.both = await look(['intro', 'answer'])
    out.others = await look(['intro', 'last'])
    out.shown = [shownOf(slate, ['answer', 'last']), shownOf(slate, ['answer']), hiddenWords(slate, ['last']), hiddenWords(slate, ['answer', 'last'])]
    return out
  })
  assert.deepEqual(seen.free, [true, 2, true, false])
  assert.deepEqual(seen.whole, [false, 1, true, true])
  assert.deepEqual(seen.both, [false, 0, false, true], 'a selection made in one sweep')
  assert.deepEqual(seen.others, [false, 1, true, false], 'and nothing is said where none was asked for')
  assert.deepEqual(seen.shown, [['last'], [], '', '1 note stays hidden until its board is answered.'])
})

test('each board on the page says which of its notes wait, as it is saved; a note the person picked is copied as it is', () => {
  const read = (file) => readFileSync(app + 'imports/ui/components/' + file, 'utf8')
  assert.match(read('workshop/useWorkshopOnCanvas.js'), /hideInFiles\(engine, boardId, \(\) => ids, \(\) => art\)[\s\S]{0,200}ids = waitingOn\(workshop\); art = quotingArt; hiddenSettled\(engine\)/)
  // access that ends takes the board's record and the boards' counter from the page: what it hid last stays hidden
  assert.match(read('workshop/useWorkshopOnCanvas.js'), /undo\(\{ lost: !CreativeStates\.findOne\(boardsCounterRecordId\(shareId\)/)
  assert.match(readFileSync(app + 'imports/api/client/createSlate.js', 'utf8'), /unseenUntilDrawn\(hiding, slate\)\n[\s\S]*await loadSlateInSlices\(/)
  assert.match(read('workshop/useWorkshopOnCanvas.js'), /const board = [\s\S]*boardDrawn\(boardId, engine, board, \(\) => live\.current === board\)/)
  for (const file of ['PresentSlate.jsx', 'presentations/FollowPresentation.jsx']) assert.match(read(file), /stageFollowsHidden\(slate, set\w+/)
  assert.match(read('PresentSlate.jsx'), /wearStyle\(current, styleRef, \{[^\n]*presentation, hidden(?:, keepHand)? \}\)[\s\S]{0,700}slateJSON: hidden\.size \? stageCopy\(slate\) : snapshot/)
  assert.match(read('PresentSlate.jsx'), /onRaw: setRawSvg/)
  assert.match(read('stylebar/NoteBar.jsx'), /\{ slate: v2, picked: ids, nodes: ids \}/)
  assert.match(read('stylebar/NoteBar.jsx'), /slatePng\(v2, \{ nodes: ids[^\n]*picked: ids \}/)
  // (the PNG of the notes selected: those it may show, and what is said counts all that were asked for)
  assert.match(read('slate/SlateExport.jsx'), /nodes = shownOf\(here, picked\)\n\s*if \(!nodes\.length\) \{\n\s*msg\(ONLY_HIDDEN\)\n\s*return null/)
  assert.equal(read('slate/SlateExport.jsx').match(/notShown\(said\?\.missing, said\?\.late, picked\)/g).length, 1)
  assert.match(read('chat-cards/drawnDownload.js'), /nodes = picked && shownOf\(engine, picked\)\n\s*const kept = \[hiddenWords\(engine, picked\)\]/)
  assert.equal(read('chat-cards/drawnDownload.js').match(/gray\((?:made\.)?missing\)|, kept\)/g).length, 5, 'every file it saves says so')
  assert.match(read('slate/SlateExport.jsx'), /slateToDiagram\(\{ \.\.\.notesForFile\(engine\(\)\)/)
})

test('Revert to original in Present while a board hides an answer: neither the stage nor a step shows it, whatever becomes of the save', async () => {
  const { showReverted } = await import('../web/app/imports/ui/components/presentations/revertedStage.mjs')
  const steps = [{ nodeIds: ['two'], narrative: 'Next: Quokka sales tripled', kicker: 'The merger' }, { nodeIds: ['intro'], narrative: 'Your turn' }], tells = (value) => /quokka|merger/i.test(JSON.stringify(value) ?? '')
  const look = { deck: { version: 5, steps }, direction: { title: 'Quokka sales tripled' }, style: { id: 'editorial' } }, was = { slateJSON: 'styled, clean', viewpoints: [{ nodeIds: ['two'], narrative: '' }] }
  const run = async ({ stage = 'clean', stored = true, fails = false, opens = true } = {}) => {
    const seen = []; let page = { ...was }; const show = (what) => { page = { ...page, ...what }; seen.push(page) }
    const openAgain = async ({ slateJSON }) => { if (!opens) return null; const viewpoints = [{ nodeIds: ['two'], narrative: '', hiddenWords: { narrative: true } }, steps[1]]; show({ viewpoints, slateJSON }); return viewpoints }
    const save = async () => { seen.push(page); if (fails) throw new Error('changed'); return { linesMissing: false } }
    const said = await showReverted({ stage, snapshot: 'whole: quokka', look, save: stored ? save : null, openAgain, show }).catch((error) => error.message)
    return { page, said, told: seen.some(tells) }
  }
  const good = await run(); assert.deepEqual([good.told, good.page.slateJSON, good.page.viewpoints[1].narrative, good.said], [false, 'clean', 'Your turn', { linesMissing: false }])
  assert.deepEqual([(await run({ fails: true })).told, (await run({ fails: true })).page, (await run({ fails: true })).said], [false, { ...was, slateJSON: 'clean' }, 'changed'])
  assert.deepEqual([(await run({ opens: false })).told, (await run({ opens: false })).page], [false, { ...was, slateJSON: 'clean' }])
  const unsaved = await run({ stored: false }); assert.deepEqual([unsaved.told, unsaved.page.slateJSON, unsaved.page.viewpoints.length], [false, 'clean', 2])
  // nothing hidden: as it always was, at once and with every word
  const plain = await run({ stage: null }); assert.deepEqual([plain.page.slateJSON, plain.page.viewpoints, plain.page.deckLook], ['whole: quokka', steps, look])
  const presenter = readFileSync(app + 'imports/ui/components/PresentSlate.jsx', 'utf8'), revert = presenter.slice(presenter.indexOf('const handleStyleRevert'), presenter.indexOf('const handleStylePick'))
  assert.match(revert, /showReverted\(\{\n\s+stage: hiddenNotes\(slate\)\.size \? stageCopy\(slate\)/); assert.doesNotMatch(revert, /slateJSON: snapshot/)
})

test('whoever hands the stage its slate, it draws the copy without what a board hides now: one gate, in every presenter that has the slate open', async () => {
  const [{ hideInFiles }, { cleanCopy }] = await Promise.all([import('../web/app/imports/ui/common/hiddenNotes.mjs'), import('../web/app/imports/ui/components/presentations/stageCopy.mjs')])
  const note = (id, text, childId) => ({ options: { id, text, xPos: 5, yPos: 6, width: 70, height: 80 }, relationships: { associations: childId ? [{ parentId: id, childId }] : [] } })
  const nodes = [note('intro', 'Your turn', 'answer'), note('answer', 'Quokka sales tripled')], engine = { nodes: { allNodes: nodes, one: (id) => nodes.find((one) => one.options.id === id) }, options: {} }
  const whole = JSON.stringify({ options: { name: 'Plan' }, nodes }); let ids = []
  const stop = hideInFiles(engine, 'main', () => ids)
  assert.equal(cleanCopy(whole, engine), whole, 'nothing hidden: the very same copy'); assert.equal(cleanCopy(null, engine), null)
  ids = ['answer']
  for (const given of [whole, JSON.parse(whole)]) {
    const shown = cleanCopy(given, engine), [intro, answer] = JSON.parse(shown).nodes
    assert.doesNotMatch(shown, /quokka/i); assert.deepEqual([intro.options.text, intro.relationships.associations, answer.options.text, answer.options.xPos, answer.options.width], ['Your turn', [], '', 5, 70])
    assert.equal(cleanCopy(shown, engine), shown, 'a clean one stays as it is, so the stage is not built anew')
  }
  ids = []; assert.equal(cleanCopy(whole, engine), whole, 'answered again'); stop()

  // the gate is where the stage is fed, and no presenter with the slate open goes round it
  const at = app + 'imports/ui/components/', base = readFileSync(at + 'presentations/BasePresent.jsx', 'utf8')
  assert.match(base, /const slateJSON = stageJSON === undefined \? curPresentation\.slateJSON : stageJSON\n/); assert.equal(base.split('curPresentation.slateJSON').length, 2, 'read once, at the gate')
  for (const [file, from] of [['PresentSlate.jsx', 'curPresentation'], ['presentations/FollowPresentation.jsx', 'presentation']]) {
    const page = readFileSync(at + file, 'utf8')
    assert.match(page, new RegExp(`const stageJSON = useCleanStage\\(${from}\\.slateJSON, slate\\)`)); assert.match(page, /<BasePresent[^>]*\sstageJSON=\{stageJSON\}/s)
  }
  const found = execFileSync('grep', ['-rlE', '<(BasePresent|LiveStage)\\b', at, '--include=*.jsx'], { encoding: 'utf8' }).trim().split('\n').map((file) => file.slice(at.length)).sort()
  assert.deepEqual(found, ['PresentPublishedSlate.jsx', 'PresentSlate.jsx', 'presentations/BasePresent.jsx', 'presentations/FollowPresentation.jsx'], 'a new presenter: does it have the slate open? Then it needs the gate')
})

test('the canvas behind the presenter never shows through: a slate\'s own background lies on a solid one', () => {
  const frame = readFileSync(app + 'imports/ui/components/presentations/PresenterFrame.jsx', 'utf8')
  const covering = new Function(`return ${/const covering = (\(surface\) => \(\{[\s\S]*?\n\}\))\n/.exec(frame)[1]}`)()
  for (const surface of ['transparent', 'rgba(255,0,0,.2)', 'linear-gradient(90deg, transparent, #fff)', '#fff']) {
    const { bgcolor, background, isolation, '&::before': under } = covering(surface)
    assert.deepEqual([bgcolor, background, isolation, under.background, under.inset, under.zIndex], ['#ffffff', undefined, 'isolate', surface, 0, -1])
  }
  assert.equal(covering('').bgcolor, 'background.default'); assert.match(frame, /sx: \{ \.\.\.covering\(surface\), display/); assert.doesNotMatch(frame, /background: surface \|\|/)
})

test('a board the page has nothing of any more keeps hiding what it hid last; one taken off the slate lets its notes go', async () => {
  const { hiddenNotes, hiddenSettled, hideInFiles, onHiddenChange } = await import('../web/app/imports/ui/common/hiddenNotes.mjs')
  const engine = { nodes: { one: (id) => ['answer', 'other'].includes(id) } }, now = () => [...hiddenNotes(engine)]
  let told = 0; onHiddenChange(engine, () => { told += 1 })
  const first = hideInFiles(engine, 'main', () => ['answer']); hiddenSettled(engine); assert.deepEqual([now(), told], [['answer'], 1])
  first({ lost: true }); hiddenSettled(engine); assert.deepEqual([now(), told], [['answer'], 1], 'lost: nothing changes, and the stage takes no new copy')
  const again = hideInFiles(engine, 'main', () => ['answer', 'other']); hiddenSettled(engine); assert.deepEqual([now(), told], [['answer', 'other'], 2], 'the board said anew')
  again(); hiddenSettled(engine); assert.deepEqual([now(), told], [[], 3])
})

test('access that ends: the page loses the boards\' counter before any board, so no board is taken as taken off the slate', async () => {
  const { boardOff, boardRecordId, boardRecords, boardsCounterRecordId, recordsGone } = await import('../web/app/imports/api/common/slate-boards.mjs')
  const model = { kind: 'workshop', workshop: { title: 'Guess', lanes: [], cards: [] } }, slateBase = { creative: { model, revision: 1 }, boards: { b2: { model, revision: 1 } } }
  const shown = new Map(boardRecords({ slateBase }, 's')), counter = boardsCounterRecordId('s'), main = boardRecordId('s', 'main')
  shown.set('s:b3', {}) // (a board added later comes after the counter)
  assert.ok(shown.has(main) && shown.has(counter))
  const all = recordsGone(shown.keys(), new Set(), 's'); assert.equal(all[0], counter); assert.deepEqual([...all].sort(), [...shown.keys()].sort())
  assert.deepEqual(recordsGone(shown.keys(), new Set([...shown.keys()].filter((id) => id !== 's:b3')), 's'), ['s:b3'], 'one board taken off: the counter stays')
  // step by step, as a page hears it: access that ends (recordsGone), and signing out (Meteor takes them away as they came)
  const { revealRule } = await import('slateboxjs/workshops/model'), rule = { version: 1, rev: 1, rules: [{ id: 'r', kind: 'reveal', on: true, severity: 'warn', set: { by: 'p', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, after: 'answer', notes: ['answer'] }] }
  const ruled = (on = true) => ({ kind: 'workshop', workshop: { ...board, ...(on && { behaviour: rule }) } }), board = { version: 1, title: 'Guess', lanes: [{ id: 'a', label: 'a' }], cards: [] }
  const slate = (mainRule = true, further = true) => ({ creative: { model: ruled(mainRule), revision: 1 }, ...(further && { boards: { b2: { model: ruled(), revision: 1 } } }) })
  const says = (records, id, state) => boardOff({ state, counter: records.get(counter), hides: Boolean(revealRule(records.get(boardRecordId('s', id))?.model?.workshop ?? {})) }, id)
  const came = new Map(boardRecords({ slateBase: slate() }, 's')), state = { boards: [{ id: 'main' }, { id: 'b2' }] }
  for (const order of [recordsGone(came.keys(), new Set(), 's'), [...came.keys()]]) {
    const left = new Map(came)
    for (const gone of ['nothing yet', ...order]) { left.delete(gone); for (const id of ['main', 'b2']) for (const own of [state, undefined, {}]) assert.equal(says(left, id, own), false, `${order[0]}: after ${gone}, ${id}`) }
  }
  // the board itself, or its rule, taken off a slate that goes on
  assert.equal(says(new Map(boardRecords({ slateBase: slate(true, false) }, 's')), 'b2', state), true); assert.equal(says(new Map(boardRecords({ slateBase: slate(true, false) }, 's')), 'main', state), false)
  assert.equal(says(new Map(boardRecords({ slateBase: slate(false) }, 's')), 'main', state), true); assert.equal(says(came, 'b2', { boards: [{ id: 'main' }] }), true, 'the list says it first')
  assert.match(readFileSync(app + 'imports/ui/components/workshop/useWorkshopOnCanvas.js', 'utf8'), /const offTheSlate = \(\) => boardOff\(\{ state: slateState\(\), counter: CreativeStates\.findOne\(boardsCounterRecordId\(shareId\)[^\n]*\n\s+hides: Boolean\(revealRule\(CreativeStates\.findOne\(/)
  assert.match(readFileSync(app + 'server/methods/creative-slates.js', 'utf8'), /for \(const id of recordsGone\(shown\.keys\(\), new Set\(records\.map\(\(\[id\]\) => id\)\), shareId\)\) \{ this\.removed\(collection, id\); shown\.delete\(id\) \}/)
})
