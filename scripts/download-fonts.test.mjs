// A download waits for the fonts its words are in (ui/common/slateLetters.mjs): the PNG and the SVG as the PDF does. One that hangs is
// named after two seconds, beside Cancel, and after fifteen the file is made with the font on the screen, and says so.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, before, test } from 'node:test'
import { fontsAwaitedWords, fontsLateWords, lettersIn } from '../web/app/imports/ui/common/slateLetters.mjs'
import { missing, openExportPage } from './lib/export-page.mjs'
import { browserSkip } from './lib/test-skips.mjs'

const slate = { options: { id: 's', name: 'Harbor' }, nodes: [{ options: { id: 'n0', xPos: 0, yPos: 0, width: 300, height: 120, text: 'Harbor day', fontSize: 30, fontFamily: 'Bebas Neue', shape: 'rectangle', backgroundColor: '#ffffff', foregroundColor: '#111111' } }] }

/** A page that has these font files: each { weight, style?, letters: a pattern of those it holds, here: true, false (it hangs) or null (it cannot be had) }. */
async function lateWith(files, options) {
  const load = (font, text = 'a') => Promise.all(files.filter((file) => (/bold|[6-9]00/.test(font) ? 700 : 400) === file.weight && font.startsWith('italic') === (file.style === 'italic') && [...text].some((letter) => file.letters.test(letter))).map((file) => (file.here ? file : file.here === null ? Promise.reject(new Error('network')) : new Promise(() => {}))))
  const faces = files.map((file) => ({ family: 'Lora', style: file.style ?? 'normal', weight: String(file.weight), status: file.here ? 'loaded' : file.here === null ? 'error' : 'loading' })), had = globalThis.document
  globalThis.document = { fonts: { forEach: (each) => faces.forEach(each), load, ready: Promise.resolve() }, createElement: () => ({ getContext: () => null }) }
  globalThis.requestAnimationFrame ??= (go) => setTimeout(go, 5)
  const told = []
  try {
    const engine = { nodes: { allNodes: [{ options: { id: 'a', text: 'Harbor day', fontSize: 30, fontFamily: 'Lora', ...options } }] } }
    return { late: await lettersIn(engine, new Set(['a']), { wait: { onWait: (one) => told.push(one) }, limitMs: 500, tellMs: 60 }), told }
  } finally { if (had) globalThis.document = had; else delete globalThis.document }
}

test('the file that is missing is the one the words need: their weight, their slant, their letters', { timeout: 20000 }, async () => {
  const LATIN = /[\u0000-\u00ff]/, CYRILLIC = /[\u0400-\u04ff]/, regular = { weight: 400, letters: LATIN, here: true }
  const named = { late: ['Lora'], told: [{ fonts: ['Lora'] }, null] }, none = { late: [], told: [] }
  assert.deepEqual(await lateWith([regular, { weight: 700, letters: LATIN, here: false }], { fontWeight: 700 }), named, 'bold hangs')
  assert.deepEqual((await lateWith([regular, { weight: 700, letters: LATIN, here: null }], { fontWeight: 700 })).late, ['Lora'], 'bold cannot be had')
  assert.deepEqual(await lateWith([regular, { weight: 700, letters: LATIN, here: false }], { text: 'Harbor day\nat noon', textLines: [{ weight: 'bold' }, null] }), named, 'a bold paragraph')
  assert.deepEqual(await lateWith([regular, { weight: 400, style: 'italic', letters: LATIN, here: false }], { fontStyle: 'italic' }), named, 'italic hangs')
  assert.deepEqual(await lateWith([regular, { weight: 400, letters: CYRILLIC, here: false }], { text: '\u041f\u043e\u0440\u0442' }), named, 'Cyrillic hangs')
  // what the words do not use is waited for by nobody
  assert.deepEqual(await lateWith([regular, { weight: 700, letters: LATIN, here: false }, { weight: 400, letters: CYRILLIC, here: false }], {}), none)
  assert.deepEqual(await lateWith([regular, { weight: 700, letters: LATIN, here: true }], { fontWeight: 700 }), none)
})

let site = null
const skip = browserSkip(missing)
before(async () => { if (!skip) site = await openExportPage() }, { timeout: 120000 })
after(async () => { await site?.close() })

/** The slate open while its font takes `ms` to come (none: it never does; null: it cannot be had). */
async function open(t, ms) {
  const tab = await site.page()
  t.after(() => tab.context().close())
  await tab.route('**/fonts/lib/**', async (route) => { if (ms === null) { await route.abort(); return } if (!ms) return; await new Promise((go) => setTimeout(go, ms)); await route.continue().catch(() => {}) })
  await tab.evaluate((all) => window.openSlate(all), { slate, boards: {}, row: null })
  return tab
}
/** Once the font is here and the notes are broken in it: a file made before that is only then compared with one that is right. */
const arrived = async (tab) => { await tab.waitForFunction(() => [...document.fonts].some(({ family, status }) => /bebas neue/i.test(family) && status === 'loaded'), null, { timeout: 20000 }); await tab.waitForTimeout(800) }
const button = (tab, kind) => tab.locator(`[data-export-${kind.toLowerCase()}]`).first()
// (the SVG's button opens a menu of its two files)
const press = async (tab, kind, file = 'web') => { await button(tab, kind).click(); if (kind === 'SVG') await tab.locator(`[data-export-svg-${file}]`).click() }
const saves = async (tab, kind) => { const [file] = await Promise.all([tab.waitForEvent('download', { timeout: 40000 }), press(tab, kind)]); return readFileSync(await file.path()) }

test('the words of it', () => {
  assert.equal(fontsAwaitedWords(['Bebas Neue']), 'Still waiting for the font Bebas Neue.')
  assert.equal(fontsAwaitedWords(['Bebas Neue', 'Lora', 'Anton']), 'Still waiting for the fonts Bebas Neue, Lora and Anton.')
  assert.equal(fontsLateWords([]), '')
  assert.equal(fontsLateWords(['Lora']), 'The font Lora did not arrive, so its words are in another font.')
  assert.equal(fontsLateWords(['Lora', 'Anton']), 'The fonts Lora and Anton did not arrive, so their words are in other fonts.')
})

test('a PNG and an SVG asked for while the font is on its way are the ones it gives once it is here', { skip, timeout: 90000 }, async (t) => {
  for (const kind of ['PNG', 'SVG']) {
    const tab = await open(t, 1500), early = await saves(tab, kind)
    await arrived(tab)
    const late = await saves(tab, kind)
    assert.ok(early.equals(late), `${kind}: ${early.length} and ${late.length} bytes`)
    if (kind === 'SVG') assert.match(early.toString('utf8'), /@font-face\{font-family:"bebas neue"/i)
  }
})

test('a font that hangs: said after two seconds, with Cancel, which makes no file', { skip, timeout: 60000 }, async (t) => {
  for (const kind of ['PNG', 'SVG', 'PDF']) {
    const tab = await open(t, 0), files = []
    tab.on('download', (file) => files.push(file))
    await press(tab, kind)
    await tab.waitForTimeout(900)
    assert.equal(await tab.locator('[data-export-cancel]').count(), 0, `${kind}: nothing to say yet`)
    await tab.locator('[data-export-cancel]').waitFor({ timeout: 4000 })
    assert.match(await tab.locator('[data-export-progress]').textContent(), /Still waiting for the font Bebas Neue\./, kind)
    await tab.locator('[data-export-cancel]').click()
    await tab.waitForFunction(() => window.said() === 'Canceled. No file was made.', null, { timeout: 3000 })
    assert.equal(await tab.locator('[data-export-cancel]').count(), 0)
    assert.deepEqual(files, [], kind)
  }
})

test('and when nobody cancels, the file is made after fifteen, and says what it is without', { skip, timeout: 90000 }, async (t) => {
  await Promise.all(['PNG', 'SVG', 'PDF'].map(async (kind) => {
    const tab = await open(t, 0), from = Date.now(), file = await saves(tab, kind), took = Date.now() - from
    assert.ok(took > 13000 && took < 24000, `${kind}: ${took} ms`)
    assert.ok(file.length > 300, kind)
    await tab.waitForFunction(() => /^Saved the .*The font Bebas Neue did not arrive, so its words are in another font\.$/.test(window.said()), null, { timeout: 3000 })
  }))
})

test('a font that cannot be had holds nothing up, and is named', { skip, timeout: 60000 }, async (t) => {
  const tab = await open(t, null), from = Date.now()
  await saves(tab, 'PNG')
  assert.ok(Date.now() - from < 9000, `${Date.now() - from} ms`)
  await tab.waitForFunction(() => /The font Bebas Neue did not arrive/.test(window.said()), null, { timeout: 3000 })
})

// The files the chat's Download card makes on the page, and the SVG for design tools, wait as the Export dialog's do.
const CHAT = [{ format: 'png' }, { format: 'svg' }, { format: 'svg', editable: true }, { format: 'pdf' }]
test("the chat's files and the SVG for design tools asked for while the font is on its way are the ones it gives once it is here", { skip, timeout: 120000 }, async (t) => {
  // (a PDF is written with the time it was made: its words are looked at in the picture before it)
  for (const draw of CHAT.filter(({ format }) => format !== 'pdf')) {
    const tab = await open(t, 1500), made = async () => { const [file, notes] = await Promise.all([tab.waitForEvent('download', { timeout: 40000 }), tab.evaluate((one) => window.chatFile(one), draw)]); assert.ok(!notes.join(' ').includes('did not arrive')); return readFileSync(await file.path()) }
    const early = await made()
    await arrived(tab)
    const late = await made()
    assert.ok(early.equals(late), `${JSON.stringify(draw)}: ${early.length} and ${late.length} bytes`)
  }
  const tab = await open(t, 1500), design = async () => { const [file] = await Promise.all([tab.waitForEvent('download', { timeout: 40000 }), press(tab, 'SVG', 'design')]); return readFileSync(await file.path()) }
  const early = await design()
  await arrived(tab)
  assert.ok(early.equals(await design()), 'the dialog, for design tools')
})

test('a font that hangs: the card in the chat names it, with Cancel, and what is made all the same says so', { skip, timeout: 120000 }, async (t) => {
  for (const draw of CHAT) {
    const tab = await open(t, 0), going = tab.evaluate((one) => window.chatFile(one), draw)
    await tab.locator('#coming [role=status]').waitFor({ timeout: 10000 })
    assert.equal(await tab.locator('#coming [role=status]').textContent(), 'Still waiting for the font Bebas Neue.', JSON.stringify(draw))
    await tab.locator('#coming button').click()
    assert.equal(await going, 'canceled', JSON.stringify(draw))
  }
  const none = await open(t, null)
  for (const draw of CHAT) assert.ok((await none.evaluate((one) => window.chatFile(one), draw)).includes(fontsLateWords(['Bebas Neue'])), JSON.stringify(draw))
})
