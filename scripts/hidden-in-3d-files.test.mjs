// With 3D on, a note a board still hides is in no picture and no file made of the slate: not its shape, its words, its lines,
// nor what a style wrote out of it. Every 3D file, made by an agent on the server and by a person in the Export dialog, is byte
// for byte the file of a slate that never had the note; and no slide, PDF page or PowerPoint slide of a step in 3D shows it.
// The page's own dialog and the server's own actions run here (lib/export-page.mjs); the last needs a graphics chip.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { after, before, test } from 'node:test'
import { SOLID_FILE_FORMATS } from '../web/app/imports/api/common/solids/formats.mjs'
import { MAKE } from '../web/app/imports/api/common/solids/page.mjs'
import { wearStyle } from '../web/app/imports/ui/components/presentations/presentationBake.mjs'
import { readZip } from '../web/app/server/diagram-import/zip.mjs'
import { hues, missing, openExportPage } from './lib/export-page.mjs'
import { ALL, HUES, SEEN, boards, held, slateOf } from './lib/hidden-3d-slate.mjs'
import { browserSkip } from './lib/test-skips.mjs'
import { solidWorld } from './solid-world.mjs'

const need = createRequire(new URL('../web/app/package.json', import.meta.url)), sharp = need('sharp')
// ---- an agent's, made on the server -----------------------------------------------------------------

test('every 3D file and picture an agent or a person asks the server for is the one of a slate that never had the note', { timeout: 120000 }, async (t) => {
  const ways = [...SOLID_FILE_FORMATS.map((format) => ['solids.export', { format }]), ['solids.export', { format: 'dxf', purpose: 'workshop' }], ...['corner', 'top', 'front'].map((view) => ['solids.picture', { view, width: 400 }])]
  for (const [id, input] of ways) {
    const w = await solidWorld(t)
    const put = (shareId, whole, at) => { const { options, nodes } = slateOf(whole); w.put(shareId, nodes, { options, ...held(at) }) }
    put('hidden', true, 'tray'); put('never', false, 'tray'); put('answered', true, 'yes')
    for (const who of [await w.principalFor(), w.owner]) {
      const said = `${id} ${JSON.stringify(input)}, ${who.kind}`
      const ask = async (shareId) => {
        const { url, expiresAt: _a, shareId: _b, fileName: _c, warnings, issues, ...body } = (await w.registry.run(who, id, { shareId, ...input })).body, told = warnings ?? issues, waits = ({ code }) => code === 'notes_hidden'
        return { bytes: Buffer.from(await (await fetch(url)).arrayBuffer()), body: { ...body, told: told.filter((one) => !waits(one)) }, waiting: told.filter(waits).map(({ message, noteIds }) => [message.split(' until ')[0], noteIds]) }
      }
      const [hidden, never, answered] = [await ask('hidden'), await ask('never'), await ask('answered')]
      assert.ok(never.bytes.length > 100, `${said}: a file`)
      assert.ok(hidden.bytes.equals(never.bytes), `${said}: something of the note is in it`)
      assert.equal(answered.bytes.equals(never.bytes), false, `${said}: answered, it is in it`)
      // and what is said beside the file is the same, but for the one line that says something waits
      assert.deepEqual(hidden.body, never.body, said)
      assert.deepEqual([hidden.waiting, never.waiting, answered.waiting], [[['2 notes stay hidden', []]], [], []], said)
    }
  }
})

// ---- a person's, made on the page ------------------------------------------------------------------

let site = null
const skip = browserSkip(missing)
before(async () => { if (!skip) site = await openExportPage() }, { timeout: 120000 })
after(async () => { await site?.close() })

/** The Export dialog, open on this slate. */
async function dialog(t, whole, at, make = null) {
  const tab = await site.page(), slate = slateOf(whole)
  t.after(() => tab.context().close())
  const talk = make?.(slate) ?? { slate }
  const waiting = await tab.evaluate((all) => window.openSlate(all), { slate: talk.slate, boards: boards(at), row: talk.row ?? null })
  assert.deepEqual(waiting, whole && at === 'tray' ? ['answer', 'lone'] : [])
  const press = async (button) => { const [saved] = await Promise.all([tab.waitForEvent('download', { timeout: 60000 }), button.click()]); return { name: saved.suggestedFilename(), bytes: readFileSync(await saved.path()) } }
  return { tab, press }
}

test('every 3D file of the Export dialog is the one of a slate that never had the note', { skip, timeout: 240000 }, async (t) => {
  const made = {}
  for (const [name, whole, at] of [['never', false, 'tray'], ['hidden', true, 'tray'], ['answered', true, 'yes']]) {
    const { tab, press } = await dialog(t, whole, at)
    made[name] = {}
    for (const { label, key, format } of MAKE.flatMap(({ files }) => files)) made[name][key ?? format] = await press(tab.getByRole('button', { name: `Download ${label}`, exact: true }))
    if (process.env.HIDDEN_3D_SAY) console.log(name, await tab.locator('.sb-solid-told').allTextContents(), await tab.locator('.sb-solid-real').allTextContents())
  }
  for (const [key, never] of Object.entries(made.never)) {
    assert.ok(never.bytes.length > 100, key)
    assert.equal(made.hidden[key].name, never.name)
    assert.ok(made.hidden[key].bytes.equals(never.bytes), `${key}: something of the note is in it`)
    assert.equal(made.answered[key].bytes.equals(never.bytes), false, `${key}: answered, it is in it`)
  }
  assert.deepEqual(site.errors, [])
})

/** A talk: flat, the same in 3D, the answer from near in 3D, and that one flat. */
const plainTalk = (slate) => ({ slate, row: { viewpoints: [{ nodeIds: ALL }, { nodeIds: ALL, lift: {} }, { nodeIds: ['ask', 'answer'], lift: {} }, { nodeIds: ['ask', 'answer'] }].map((step, i) => ({ narrative: `Step ${i + 1}`, duration: 3000, ...step })) } })

const pdfPictures = async (bytes) => {
  const { PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } = need('pdf-lib'), of = ({ dict }, key) => dict.get(PDFName.of(key)), found = [], words = []
  for (const [, one] of (await PDFDocument.load(bytes)).context.enumerateIndirectObjects()) {
    if (!(one instanceof PDFRawStream) || String(of(one, 'Subtype')) !== '/Image' || !String(of(one, 'ColorSpace')).includes('RGB')) continue
    // (the words of a step, which stand over its page, are a picture of their own: low and wide)
    const size = ['Width', 'Height'].map((key) => of(one, key).asNumber())
    if (size[0] > size[1] * 2.5) { words.push(size); continue }
    found.push(String(of(one, 'Filter')).includes('DCT') ? await hues(sharp, Buffer.from(one.contents), HUES)
      : await hues(sharp, Buffer.from(decodePDFRawStream(one).decode()), HUES, { width: of(one, 'Width').asNumber(), height: of(one, 'Height').asNumber(), channels: 3 }))
  }
  assert.equal(words.length, found.length, 'each page of these has its step\'s words')
  return found
}
const pptxPictures = async (bytes) => Promise.all([...readZip(bytes)].filter(([name]) => /^ppt\/media\/.+\.(png|jpe?g)$/.test(name)).map(([, open]) => hues(sharp, Buffer.from(open()), HUES)))

test('no slide, PDF page or PowerPoint slide of a step in 3D shows it, nor the link\'s picture', { skip, timeout: 240000 }, async (t) => {
  if (!site.graphics || /swiftshader|llvmpipe|software/i.test(site.graphics)) return t.skip(browserSkip(`this browser has no graphics chip (${site.graphics || 'no WebGL2'})`))
  const look = async (at) => {
    const { tab, press } = await dialog(t, true, at, plainTalk), out = {}
    for (const name of ['steps', 'link']) out[name] = await Promise.all((await tab.evaluate((one) => window.pictures[one](), name)).map((text, i) => { assert.ok(text.length > 100, `${name} ${i + 1} is a picture: "${text}"`); return hues(sharp, Buffer.from(text, 'base64'), HUES) }))
    await tab.locator('[data-export-pptx]').click() // (its menu: Editable notes, or the presentation's slides)
    out.pptx = await pptxPictures((await press(tab.locator('[data-export-deck-pptx]'))).bytes)
    await tab.getByRole('button', { name: 'More PDF downloads' }).click()
    out.pdf = await pdfPictures((await press(tab.locator('[data-export-deck-pdf]'))).bytes)
    return out
  }
  const answered = await look('yes'), hidden = await look('tray')
  if (process.env.HIDDEN_3D_SAY) console.log(JSON.stringify({ answered, hidden }, null, 1))
  for (const [name, pictures] of Object.entries(answered)) {
    assert.equal(pictures.length, name === 'link' ? 1 : 4, name)
    for (const [i, seen] of pictures.entries()) for (const thing of i > 1 ? ['shape', 'words'] : SEEN) assert.ok(seen[thing] > 100, `${name} ${i + 1}, answered: ${thing} is there to be found: ${JSON.stringify(seen)}`)
  }
  // (a step in 3D is not the flat page it would be were 3D not drawn)
  for (const { steps, pptx, pdf } of [answered, hidden]) for (const pictures of [steps, pptx, pdf]) { assert.notDeepEqual(pictures[1], pictures[0]); assert.notDeepEqual(pictures[2], pictures[3]) }
  for (const [name, pictures] of Object.entries(hidden)) for (const [i, seen] of pictures.entries()) {
    assert.deepEqual(SEEN.filter((thing) => seen[thing] > 0), [], `${name} ${i + 1}: ${JSON.stringify(seen)}`)
    if (i < 2) assert.ok(seen.clue > 100, `${name} ${i + 1}: and the rest is there`)
  }
  assert.deepEqual(site.errors, [], 'and every step in 3D was drawn in 3D')
})

/** The same slate in a style, with a caption that quotes the answer; its hidden things in hues of their own again. */
const wornTalk = (stored) => {
  const style = { id: 'stage' }, step = (layout, nodeIds, caption, more) => ({ layout, nodeIds, caption, ...more })
  const { slate, deck } = wearStyle(JSON.stringify(stored), 'stage', { direction: { style, title: 'Plan', closing: 'Bye', steps: [step('overview', ['ask', 'answer', 'clue', 'lone'], 'All of it'), step('group', ['ask', 'answer', 'lone'], 'Quokkas grew 42% last year', { lift: {} }), step('focus', ['answer'], 'Quokkas grew 42% again', { lift: {} })] } })
  const dressed = typeof slate === 'string' ? JSON.parse(slate) : slate
  for (const { options } of dressed.nodes) {
    if (/quokka/i.test(options.text ?? '')) Object.assign(options, { foregroundColor: '#ff00ff', fontColor: '#ff00ff' })
    if (options.id === 'answer') options.backgroundColor = '#ff0000'
    if (options.id === 'lone') options.backgroundColor = '#0000ff'
  }
  return { slate: dressed, row: { viewpoints: deck.steps, deck, style } }
}

test('nor has the SVG for design tools a word of it, whose text stays text', { skip, timeout: 240000 }, async (t) => {
  const drawn = async (whole, at) => {
    const { tab, press } = await dialog(t, whole, at)
    await tab.locator('[data-export-svg]').click()
    return (await press(tab.locator('[data-export-svg-design]'))).bytes.toString('utf8')
  }
  const answered = await drawn(true, 'yes'), hidden = await drawn(true, 'tray')
  assert.match(answered, /quokka/i, 'answered: its words are there to be found')
  assert.doesNotMatch(hidden, /quokka/i)
  assert.deepEqual(site.errors, [])
})

test('a slate that wears a style: a caption that quotes the hidden note is on no page of a step in 3D', { skip, timeout: 240000 }, async (t) => {
  if (!site.graphics || /swiftshader|llvmpipe|software/i.test(site.graphics)) return t.skip(browserSkip(`this browser has no graphics chip (${site.graphics || 'no WebGL2'})`))
  // (its words, and the caption and headline written out of them, all in one hue; the single note in the hue of its line, for
  // the style's own accent is close to yellow)
  const look = async (at) => {
    const { tab } = await dialog(t, true, at, wornTalk)
    return Promise.all((await tab.evaluate(() => window.pictures.steps())).map((text) => hues(sharp, Buffer.from(text, 'base64'), HUES)))
  }
  const answered = await look('yes'), hidden = await look('tray')
  if (process.env.HIDDEN_3D_SAY) console.log(JSON.stringify({ worn: { answered, hidden } }))
  for (const [i, things] of [[2, ['words', 'shape', 'art', 'line']], [3, ['words', 'shape']]]) for (const thing of things) assert.ok(answered[i][thing] > 100, `step ${i + 1}, answered: ${thing}: ${JSON.stringify(answered[i])}`)
  assert.deepEqual(hidden.map(({ words, shape, art, line }) => [words, shape, art, line]), answered.map(() => [0, 0, 0, 0]))
  assert.deepEqual(site.errors, [])
})

test('nor is the label of a line to it on the picture of any step, or the link\'s: each is, dot for dot, that of a slate whose line has none', { skip, timeout: 240000 }, async (t) => {
  if (!site.graphics || /swiftshader|llvmpipe|software/i.test(site.graphics)) return t.skip(browserSkip(`this browser has no graphics chip (${site.graphics || 'no WebGL2'})`))
  // (a label has the same colors on every line, so it cannot be looked for by its hue)
  const labelled = (make, label) => (slate) => {
    const talk = make(slate)
    for (const { relationships } of talk.slate.nodes) for (const one of relationships?.associations ?? []) if (one.childId === 'answer') Object.assign(one, { label, labelFontSize: 40 })
    return talk
  }
  const dots = (text) => sharp(Buffer.from(text, 'base64')).ensureAlpha().raw().toBuffer()
  const draw = async (name, make, at, label) => {
    const { tab } = await dialog(t, true, at, labelled(make, label))
    return Promise.all([...await tab.evaluate(() => window.pictures.steps()), ...(name === 'plain' ? await tab.evaluate(() => window.pictures.link()) : [])].map(dots))
  }
  // how many dots of a page differ from another's, by more than `over` in any color
  const differ = (page, other, over) => { let n = 0; for (let k = 0; k < page.length; k += 4) if ([0, 1, 2].some((c) => Math.abs(page[k + c] - other[k + c]) > over)) n++; return n }
  for (const [name, make] of [['plain', plainTalk], ['worn', wornTalk]]) for (const at of ['yes', 'tray']) {
    const withLabel = await draw(name, make, at, 'Zebra'), without = [await draw(name, make, at, '')]
    if (at === 'yes') {
      const other = withLabel.map((page, i) => differ(page, without[0][i], 24))
      if (process.env.HIDDEN_3D_SAY) console.log(JSON.stringify({ label: name, at, other }))
      assert.ok(other[name === 'plain' ? 1 : 2] > 100, `${name}, answered: the label is there to be found in 3D: ${other}`)
      continue
    }
    // Hidden, each page is byte for byte one the slate draws without the label. Chromium draws the same page in one of two
    // ways (the edges of a title's letters a few levels apart, with or without a label, a 2D canvas on the graphics chip or
    // not), so the pages without it are drawn again, up to 12 times, until every page drawn with it is among them; the one
    // with the label is never drawn again.
    const found = (i) => without.some((page) => page[i].equals(withLabel[i]))
    while (withLabel.some((_, i) => !found(i)) && without.length < 12) without.push(await draw(name, make, at, ''))
    const left = withLabel.map((page, i) => (found(i) ? 0 : Math.min(...without.map((other) => differ(page, other[i], 0)))))
    if (process.env.HIDDEN_3D_SAY) console.log(JSON.stringify({ label: name, at, drawnWithout: without.length, left }))
    assert.deepEqual(left, left.map(() => 0), `${name}, hidden: dots that no page drawn without the label has (${without.length} drawn): ${left}`)
  }
  assert.deepEqual(site.errors, [])
})
