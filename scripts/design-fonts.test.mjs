// The app's own fonts (scripts/design-fonts/build.py, web/app/public/fonts): every font the app offers is a file it
// serves, with its license beside it; a page opened before a font was offered still draws a slate that uses it; and the
// design studio's fonts are on every surface where it is on, and on none where it is off.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/design-fonts.test.mjs
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { DEFAULT_FONTS } from 'slateboxjs/operations'
import { FAMILIES, FEELINGS, PAIRS } from '../web/app/imports/api/common/design/fonts/catalog.mjs'
import { byFeeling, findFonts, fontNamed, goesWith } from '../web/app/imports/api/common/design/fonts/find.mjs'
import { offerDesignFonts } from '../web/app/imports/api/common/design/fonts/offer.mjs'
import { designOn } from '../web/app/imports/api/common/design/flag.mjs'
import { fontSheet } from '../web/app/imports/api/client/hostFonts.mjs'
import { appliesToCanvas, runFields, runPlan } from '../web/app/imports/api/common/slate-operation-runs.mjs'
import { splitRunFonts } from '../web/app/server/common/run-fonts.mjs'
import { fontsUrl, noSuchFont } from '../web/app/server/design/fonts.mjs'

const FONTS = fileURLToPath(new URL('../web/app/public/fonts/', import.meta.url))
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const sources = JSON.parse(readFileSync(`${FONTS}lib/SOURCES.json`, 'utf8'))
const names = JSON.parse(readFileSync(`${FONTS}lib/names.json`, 'utf8'))
const files = FAMILIES.filter((f) => f.set !== 'system')
const facesOf = (css) => [...css.matchAll(/@font-face\s*{[^}]*}/g)].map(([rule]) => ({
  family: /font-family:\s*'([^']+)'/.exec(rule)[1], file: /url\('?([^')]+)/.exec(rule)[1], split: /unicode-range/.test(rule),
}))

test('every font the app offers is a file it serves, with its license, and nothing is asked of a font host', () => {
  const page = facesOf(read('web/app/public/fonts/fonts.css'))
  for (const f of files) {
    const own = page.some((face) => face.family === f.name)
    assert.equal(f.set === 'eager', own, `${f.name}: fonts.css and the list agree`)
    const folder = own ? `${FONTS}${f.slug}` : `${FONTS}lib/${f.slug}`
    const license = ['OFL.txt', 'LICENSE.txt'].map((name) => `${folder}/${name}`).find(existsSync)
    assert.ok(license, `${f.name} has its license beside it`)
    assert.match(readFileSync(license, 'utf8'), /SIL OPEN FONT LICENSE Version 1\.1|Apache License/i)
    if (own) continue
    assert.equal(fontSheet(f.name), `/fonts/lib/${f.slug}.css`)
    const css = readFileSync(`${FONTS}lib/${f.slug}.css`, 'utf8')
    assert.doesNotMatch(css, /https?:|\/\//, `${f.name}: its stylesheet names no other site`)
    const faces = facesOf(css)
    assert.ok(faces.length > 0 && faces.every((face) => face.family === f.name && existsSync(`${FONTS}lib/${face.file}`)), f.name)
  }
  const offered = new Set(files.map((f) => f.name).concat(FAMILIES.filter((f) => f.set === 'system').map((f) => f.name)))
  assert.deepEqual(DEFAULT_FONTS.filter((name) => !offered.has(name)), [], 'every font the engine offers is in the list')
  for (const name of ['Arial', 'Georgia', 'sans-serif', '', null]) assert.equal(fontSheet(name), null, `${name} needs no file`)
  assert.equal(fontSheet('Open Sans', 'https://files.example/f'), 'https://files.example/f/open-sans.css', 'the place is one setting')
  // no code of the app or of either image asks a font host for anything
  const asked = spawnSync('git', ['grep', '-lE', 'fonts\\.(googleapis|gstatic)\\.com', '--', 'web', 'self-host', ':!*.md'], { cwd: fileURLToPath(new URL('..', import.meta.url)), encoding: 'utf8' })
  assert.equal(asked.status, 1, `git grep finds none, and says so: ${asked.stdout}${asked.stderr}`)
})

test('each file is the one recorded, with its source, and a reserved name is served whole', () => {
  const recorded = new Set()
  for (const s of sources) {
    assert.ok(['SIL Open Font License 1.1', 'Apache License 2.0'].includes(s.license), `${s.family}: ${s.license}`)
    assert.match(s.copyright, /\S/)
    for (const name of s.reservedNames) assert.match(name, /^[\w '-]{3,40}$/, `${s.family}: a name, not a sentence of the license`)
    for (const from of s.from) assert.match(from.url, /^https:\/\/raw\.githubusercontent\.com\/google\/fonts\/[0-9a-f]{40}\//, 'at one commit')
    for (const [path, hash] of Object.entries(s.files)) {
      const at = existsSync(`${FONTS}lib/${path}`) ? `${FONTS}lib/${path}` : `${FONTS}${path}`
      assert.equal(createHash('sha256').update(readFileSync(at)).digest('hex'), hash, path)
      recorded.add(at)
    }
    const reserved = s.reservedNames.some((name) => s.family.toLowerCase().includes(name.toLowerCase()))
    assert.equal(s.served, reserved ? 'whole' : 'split by script', s.family)
    if (reserved) {
      // the license beside the files (or the font's own notice) says so too, as its makers wrote it
      const folder = [`${FONTS}lib/${fontNamed(s.family).slug}`, `${FONTS}${fontNamed(s.family).slug}`].find(existsSync)
      assert.match(`${readFileSync(`${folder}/OFL.txt`, 'utf8')}\n${s.copyright}`, /with Reserved Font Names? /i, s.family)
      const sheet = existsSync(`${FONTS}lib/${fontNamed(s.family).slug}.css`) ? `${FONTS}lib/${fontNamed(s.family).slug}.css` : `${FONTS}fonts.css`
      assert.ok(facesOf(readFileSync(sheet, 'utf8')).filter((face) => face.family === s.family).every((face) => !face.split), `${s.family} is asked for whole`)
    }
  }
  const all = readdirSync(`${FONTS}lib`, { recursive: true }).filter((name) => name.endsWith('.woff2')).map((name) => `${FONTS}lib/${name}`)
  assert.deepEqual(all.filter((name) => !recorded.has(name)), [], 'no file without a record')
  assert.ok(sources.some((s) => s.reservedNames.length && s.served === 'whole'))
  // the size is said in docs/fonts.md; it does not grow unseen
  const size = all.reduce((sum, name) => sum + statSync(name).size, 0)
  assert.ok(size < 16_500_000, `${size} bytes of fonts a slate may ask for`)
})

test('about sixty more, by feeling, each name in its own letters from one small file', () => {
  const design = FAMILIES.filter((f) => f.set === 'design')
  assert.ok(design.length >= 60, String(design.length))
  assert.equal(new Set(FAMILIES.map((f) => f.name)).size, FAMILIES.length)
  for (const group of byFeeling(FAMILIES)) assert.ok(group.fonts.length >= 4, `${group.name}: ${group.fonts.length}`)
  assert.equal(byFeeling(FAMILIES).length, FEELINGS.length)
  for (const f of FAMILIES) assert.ok(f.use && f.words && f.weights.length, f.name)
  assert.deepEqual(files.filter((f) => !(names.names[f.slug]?.[0] > 0 && names.names[f.slug][1].startsWith('m'))).map((f) => f.name), [])
  assert.ok(statSync(`${FONTS}lib/names.json`).size < 300_000)
  const writes = (script) => FAMILIES.filter((f) => f.set !== 'system' && f.scripts.includes(script)).length
  assert.ok(writes('Cyrillic') >= 20 && writes('Vietnamese') >= 20 && writes('Greek') >= 6 && writes('Devanagari') >= 2 && writes('Hebrew') >= 1)
  for (const p of PAIRS) assert.ok(fontNamed(p.heading) && fontNamed(p.text) && p.heading !== p.text && p.why && p.good, `${p.heading} + ${p.text}`)
  assert.ok(PAIRS.length >= 20)
})

test('a font is found by name, by feeling, by what it is for and by the languages it writes', () => {
  const first = (q, n = 6) => findFonts(q).slice(0, n).map((f) => f.name)
  assert.equal(first('bebas')[0], 'Bebas Neue')
  assert.ok(findFonts('a wedding invitation').slice(0, 6).filter((f) => ['elegant', 'flowing', 'bookish'].includes(f.feel)).length >= 5)
  assert.equal(findFonts('tall poster').slice(0, 5).every((f) => ['narrow', 'loud'].includes(f.feel)), true)
  assert.equal(findFonts('handwriting').slice(0, 5).every((f) => f.feel === 'handwritten'), true)
  assert.ok(findFonts('russian').length >= 20 && findFonts('russian').every((f) => f.scripts.includes('Cyrillic')))
  assert.deepEqual(findFonts('zzqx'), [])
  assert.equal(findFonts('').length, FAMILIES.length)
  assert.equal(findFonts('', { studio: false }).some((f) => f.set === 'design'), false)
  assert.equal(findFonts('', { feeling: 'sturdy' }).every((f) => f.feel === 'sturdy'), true)
  const pair = PAIRS[0]
  assert.ok(goesWith(pair.heading).some((p) => p.name === pair.text && p.as === 'text'))
  assert.ok(goesWith(pair.text.toLowerCase()).some((p) => p.name === pair.heading && p.as === 'heading'))
})

test('the words people really say find a fitting font, and a language no file writes finds none', () => {
  const top = (q, n = 5) => findFonts(q).slice(0, n)
  // "sans serif" is no serif at all
  assert.ok(top('sans serif', 12).every((f) => !/\bserif\b/i.test(`${f.name} ${f.words}`)), top('sans serif').map((f) => f.name).join())
  assert.ok(top('comic sans', 3).every((f) => ['handwritten', 'loud', 'friendly'].includes(f.feel)))
  for (const [q, feels] of [
    ['christmas card', ['flowing']], ['baby shower', ['friendly']], ['a football poster', ['narrow', 'loud', 'vintage']], ['business card', ['clean', 'bookish']],
    ['a funeral', ['elegant']], ['halloween', ['handwritten', 'vintage']],
  ]) assert.ok(top(q, 3).length && top(q, 3).every((f) => feels.includes(f.feel)), `${q}: ${top(q).map((f) => f.name)}`)
  // (Rubik is made with Arabic letters, but the files served here hold none)
  assert.deepEqual(findFonts('arabic'), [])
  for (const q of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) assert.deepEqual(findFonts(q), [], q)
})

test('the studio offers its fonts to every plan once, and nothing where it is off', () => {
  const fonts = ['Manrope', 'Arial']
  const tool = { parameters: { properties: { operations: { items: { anyOf: [{ properties: { style: { properties: { fontFamily: { enum: ['Manrope', 'Arial'] } } } } }] } } } } }
  const added = offerDesignFonts({ fonts, tool })
  assert.equal(added.length, FAMILIES.filter((f) => f.set === 'design').length)
  assert.deepEqual(tool.parameters.properties.operations.items.anyOf[0].properties.style.properties.fontFamily.enum, fonts)
  assert.deepEqual(offerDesignFonts({ fonts, tool }), [])
  assert.equal(new Set(fonts).size, fonts.length)
  assert.deepEqual(offerDesignFonts({ fonts: Object.freeze(['Manrope']) }), [], 'an older engine keeps its own list')
  assert.equal(designOn({}, {}), false)
  assert.equal(designOn({ SLATEBOX_DESIGN: '1' }, {}), true)
  assert.equal(designOn({}, { design: { on: true } }), true)
  assert.equal(designOn({ SLATEBOX_DESIGN: '0' }, { design: { on: 'yes' } }), false)
})

test('a page opened before a font was offered draws the slate: the run it reads does not name the font', () => {
  const plain = { version: 1, operations: [{ kind: 'update_nodes', ids: ['a'], changes: { fontFamily: 'Lora' } }] }
  assert.deepEqual(splitRunFonts(plain), { plan: plain })
  assert.equal(splitRunFonts(plain).plan, plain)
  const plan = {
    version: 1,
    operations: [
      { kind: 'update_nodes', ids: ['a'], changes: { fontFamily: 'Bebas Neue' } },
      { kind: 'update_nodes', ids: ['a'], changes: { fontFamily: 'bebas neue, sans-serif', fontSize: 40 } },
      { kind: 'add_nodes', nodes: [{ id: 'b', text: 'Bebas Neue', style: { fontFamily: 'Great Vibes' } }, { id: 'c', text: 'x', style: { fontFamily: 'Lora' } }] },
      { kind: 'set_style', style: { fonts: { display: 'Anton', body: 'Work Sans' } } },
    ],
  }
  const run = { _id: 'r1', ...splitRunFonts(plan) }
  assert.equal(run.fullPlan, plan)
  assert.deepEqual(run.plan.operations, [
    { kind: 'update_nodes', ids: ['a'], changes: { fontSize: 40 } },
    { kind: 'add_nodes', nodes: [{ id: 'b', text: 'Bebas Neue' }, { id: 'c', text: 'x', style: { fontFamily: 'Lora' } }] },
    { kind: 'set_style', style: { fonts: { display: 'Anton' } } },
  ])
  assert.equal(runPlan(run), plan, 'this version draws it whole')
  assert.equal(runPlan({ plan: plain }), plain)
  assert.equal(runFields(false).fullPlan, 1, 'and is sent it')
  // only the font changed: nothing for an older page to draw, and still a run for this one
  const only = { _id: 'r2', ...splitRunFonts({ version: 1, operations: [plan.operations[0]] }) }
  assert.deepEqual(only.plan.operations, [])
  assert.equal(appliesToCanvas(only), true)
  // every place that saves a run goes through it
  for (const file of ['slate-operations', 'slate-import-core', 'slate-security']) {
    const code = read(`web/app/server/actions/${file}.mjs`)
    assert.match(code, /\.\.\.splitRun\(/, file)
    assert.doesNotMatch(code, /\bplan: (result\.)?materializedPlan,/, file)
  }
})

test('a page offers itself the fonts a plan names; one from after it was opened is drawn without', async () => {
  const { knowsFonts } = await import('../web/app/imports/api/client/planFonts.mjs')
  const plan = (fontFamily) => ({ operations: [{ kind: 'update_nodes', ids: ['a'], changes: { fontFamily, text: 'say "fontFamily":"x"' } }] })
  assert.equal(await knowsFonts(plan('Lora')), true)
  assert.equal(await knowsFonts(plan('A Font Of Tomorrow')), false)
  assert.equal(await knowsFonts(plan('"Lora", serif')), true, 'a font list by its first name')
  // a slate's style names fonts of its own, and the engine refuses the plan over those too
  const style = (display) => ({ operations: [{ kind: 'update_slate', changes: { style: { id: 'studio', overrides: { fonts: { display } } } } }] })
  assert.equal(await knowsFonts(style('Lora')), true)
  assert.equal(await knowsFonts(style('A Font Of Tomorrow')), false)
  assert.equal(await knowsFonts({ operations: [] }), true)
  // (the pinned engine of a checkout may be one whose list is frozen: it keeps its own fonts)
  assert.equal(await knowsFonts(plan('Bebas Neue')), !Object.isFrozen(DEFAULT_FONTS))
  assert.match(read('web/app/imports/ui/components/SlateOperationListener.jsx'), /await knowsFonts\(runPlan\(run\)\) \? runPlan\(run\) : run\.plan/)
})

test('the place the files are in is one setting; an address with no file is a 404, and yesterday\'s parts still answer', () => {
  assert.equal(fontsUrl({}, {}), '/fonts/lib')
  assert.equal(fontsUrl({}, { fonts: { url: 'https://files.example.com/fonts/' } }), 'https://files.example.com/fonts')
  assert.equal(fontsUrl({ SLATEBOX_FONTS_URL: '/files/fonts' }, { fonts: { url: 'https://x.example' } }), '/files/fonts')
  for (const url of ['http://x.example/f', '//x.example/f', 'javascript:alert(1)', 'https://u@x.example/f', 'https://x.example/f?a=1'])
    assert.throws(() => fontsUrl({}, { fonts: { url } }), /settings\.fonts\.url/, url)
  const answer = (path) => {
    const out = { headers: {} }
    const res = { setHeader: (k, v) => { out.headers[k] = v }, status: (s) => { out.status = s; return res }, type: (t) => { out.type = t; return res }, send: (b) => { out.body = b }, redirect: (s, to) => { out.status = s; out.to = to } }
    noSuchFont({ path }, res)
    return out
  }
  assert.equal(answer('/fonts/lib/no-such-font.css').status, 404)
  for (const [path, to] of [
    ['/fonts/lora/lora-latin-700-normal.woff2', '/fonts/lora/roman.woff2'],
    ['/fonts/pt-sans/pt-sans-latin-ext-700-normal.woff2', '/fonts/pt-sans/roman-700.woff2'],
    ['/fonts/ibm-plex-mono/ibm-plex-mono-latin-400-normal.woff2', '/fonts/ibm-plex-mono/roman.woff2'],
    ['/fonts/abril-fatface/abril-fatface-latin-400-normal.woff2', '/fonts/abril-fatface/roman.woff2'],
  ]) {
    assert.equal(answer(path).to, to)
    assert.ok(existsSync(`${FONTS}${to.slice('/fonts/'.length)}`), to)
  }
  assert.equal(answer('/fonts/lora/pt-sans-latin-400-normal.woff2').status, 404)
  // the hook is set before a slate is made, and the server publishes where the files are
  assert.match(read('web/app/client/main.jsx'), /import '\.\.\/imports\/api\/client\/hostFonts\.mjs'/)
  assert.match(read('web/app/server/main.js'), /import '\.\/design\/fonts-meteor'/)
})

test('fonts.list answers an agent the same as the picker, and is not there while the studio is off', async () => {
  const { createAppRegistry } = await import('../web/app/server/actions/index.mjs')
  const { fontsList } = await import('../web/app/server/actions/fonts.mjs')
  const { buildClientManifest, listedManifest } = await import('../web/app/server/actions/client-render.mjs')
  const out = await fontsList.handler({ kind: 'agent' }, { q: 'a wedding invitation' })
  assert.deepEqual(out.fonts.map((f) => f.name), findFonts('a wedding invitation').slice(0, 12).map((f) => f.name))
  assert.equal(out.feelings.length, FEELINGS.length)
  assert.equal((await fontsList.handler({}, {})).fonts.length, FAMILIES.length)
  assert.ok((await fontsList.handler({}, { script: 'Hebrew' })).fonts.every((f) => f.scripts.includes('Hebrew')))
  const has = (design) => {
    const registry = createAppRegistry({ design })
    return listedManifest(buildClientManifest(registry), registry.turnedOn).methods.some((m) => m.name === 'fonts.list')
  }
  assert.equal(has(true), true)
  assert.equal(has(false), false)
})

test('the MCP lists are byte for byte the same with the studio on', async () => {
  const { createAppRegistry } = await import('../web/app/server/actions/index.mjs')
  const { buildClientManifest, instructionsFor, listedManifest, listedTools, renderExecTool } = await import('../web/app/server/actions/client-render.mjs')
  const { directoryTools } = await import('../web/app/server/mcp/directory.mjs')
  const lists = (design) => {
    const registry = createAppRegistry({ design })
    const tools = renderExecTool(listedManifest(buildClientManifest(registry), registry.turnedOn))
    return JSON.stringify([...['core', 'all'].map((typed) => [listedTools(tools, { typed }), instructionsFor(tools, typed)]), directoryTools(tools).map(({ served }) => served)])
  }
  const off = lists(false)
  assert.ok(off.length > 10000)
  offerDesignFonts()
  assert.equal(lists(true), off)
})

test('a slate\'s own fonts are asked for before it is drawn, so its words do not move', async (t) => {
  const { loadSlateFaces } = await import('../web/app/imports/ui/components/presentations/slateFaces.mjs')
  const before = globalThis.SLATEBOX_FONTS
  t.after(() => { globalThis.SLATEBOX_FONTS = before })
  globalThis.SLATEBOX_FONTS = (family) => fontSheet(family)
  const faces = [{ family: 'Manrope', status: 'loaded' }]
  const asked = []
  const sheets = []
  const doc = {
    fonts: { forEach: (f) => faces.forEach(f), load: async (font, words) => { asked.push(words ? `${font} | ${words}` : font); return [] }, get size() { return faces.length }, [Symbol.iterator]: () => faces[Symbol.iterator]() },
    createElement: () => ({ remove() {} }),
    head: { appendChild: (link) => { sheets.push(link.href); setTimeout(() => { if (link.href.includes('bebas')) faces.push({ family: 'Bebas Neue', status: 'unloaded' }); link.onload() }, 5) } },
  }
  await loadSlateFaces({ nodes: [{ options: { text: 'Привет', fontFamily: 'Bebas Neue', fontWeight: 'bold' } }, { options: { text: 'a', fontFamily: 'Manrope' } }, { options: { text: 'b', fontFamily: 'Arial, sans-serif' } }] }, { doc })
  assert.deepEqual(sheets, ['/fonts/lib/bebas-neue.css'])
  assert.ok(asked.some((font) => /Bebas Neue/.test(font)), asked.join('\n'))
  assert.ok(asked.some((font) => /Bebas Neue.*\| .*П/.test(font)), 'and its Cyrillic file, which a Latin word would not fetch')
})

test('the server draws a picture in the same files: both images make them from the app\'s own', () => {
  for (const file of ['web/Dockerfile', 'self-host/Dockerfile']) assert.match(read(file), /system-fonts\.py/, file)
  const { payFonts } = createRequire(import.meta.url)('../web/app/imports/ui/components/billing/pay/appearance.mjs')
  for (const font of payFonts('https://app.example')) {
    const path = /^url\(https:\/\/app\.example\/fonts\/([^)]+)\)$/.exec(font.src)?.[1]
    assert.ok(path && existsSync(`${FONTS}${path}`), font.src)
  }
})

test('the image\'s list of licenses names who made each font, never a line of the license itself', (t) => {
  const at = fileURLToPath(new URL('../web/app/scripts/system-fonts.py', import.meta.url))
  // (the names alone need no font tools)
  const code = `import sys, types, importlib.util, json
for name in ('fontTools', 'fontTools.ttLib'): sys.modules[name] = types.ModuleType(name)
sys.modules['fontTools.ttLib'].TTFont = None
sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location('fonts', ${JSON.stringify(at)}); fonts = importlib.util.module_from_spec(spec); spec.loader.exec_module(fonts)
print(json.dumps([fonts.license_row(folder, folder) for folder in json.loads(sys.argv[1])]))`
  const folders = files.map((f) => (existsSync(`${FONTS}${f.slug}`) ? `${FONTS}${f.slug}` : `${FONTS}lib/${f.slug}`))
  const ran = spawnSync('python3', ['-c', code, JSON.stringify(folders)], { encoding: 'utf8' })
  if (ran.error) { t.skip('no python3 here'); return }
  assert.equal(ran.status, 0, ran.stderr)
  for (const [folder, line, title] of JSON.parse(ran.stdout)) {
    const slug = folder.split('/').at(-1)
    const said = line ?? sources.find((s) => fontNamed(s.family).slug === slug)?.copyright
    assert.match(said ?? '', /(copyright|\(c\)|©).{0,30}[12]\d{3}/i, `${slug} (${title}): ${said}`)
  }
})

test('an export an agent asks for says which of the studio\'s fonts it could not draw; while the studio is off it says what it always said', async (t) => {
  const was = process.env.SLATEBOX_DESIGN
  t.after(() => { if (was === undefined) delete process.env.SLATEBOX_DESIGN; else process.env.SLATEBOX_DESIGN = was })
  const { exportSlateFile, inRoboto } = await import('../web/app/server/common/slate-export.mjs')
  const note = (id, fontFamily, text = 'Night market') => ({ id, x: 0, y: 0, w: 200, h: 80, text, fontFamily, fontSize: 20 })
  const said = async (...nodes) => (await exportSlateFile({ nodes, lines: [] }, { format: 'svg' })).warnings
  for (const on of ['0', '1']) {
    process.env.SLATEBOX_DESIGN = on
    assert.deepEqual(await said(note('a', 'Great Vibes'), note('b', 'Rye'), note('c', 'Manrope'), note('d', 'Arial, sans-serif'), note('e', null)), [], on === '1' ? 'on, it draws them' : 'off')
  }
  const named = (n) => inRoboto(['Alegreya', 'Bangers', 'Bitter', 'Bungee', 'Cinzel', 'Rye', 'Unbounded'].slice(0, n)).split(' are drawn')[0]
  assert.deepEqual([1, 5, 6, 7].map(named), ['Words in Alegreya', 'Words in Alegreya, Bangers, Bitter, Bungee, Cinzel', 'Words in Alegreya, Bangers, Bitter, Bungee, Cinzel and 1 more font', 'Words in Alegreya, Bangers, Bitter, Bungee, Cinzel and 2 more fonts'])
})

test('a font not drawn yet keeps the room it will take, so the list does not move under a finger', () => {
  const css = readFileSync(new URL('../web/app/imports/ui/components/design/fonts/shelf.css', import.meta.url), 'utf8')
  const shelf = readFileSync(new URL('../web/app/imports/ui/components/design/fonts/FontShelf.jsx', import.meta.url), 'utf8')
  const name = Number(/function Name\(\{[^}]*size = (\d+)/.exec(shelf)[1])
  const [, px, line] = /\.fs-use \{ font: 500 (\d+)px\/([\d.]+)/.exec(css)
  const gap = Number(/\.fs-font \{[^}]*gap: (\d+)px/.exec(css)[1])
  assert.equal(Number(/contain-intrinsic-size: auto (\d+)px/.exec(css)[1]), Math.round(name + gap + px * line))
})

test('the docs tell a self-hosted container the design settings by the name it takes, and keep the others for an app started from source', () => {
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\s+/g, ' ')
  // the names the container knows are the list in its start-up step; any other stops it (self-host/tests/configure.test.mjs)
  const container = read('self-host/rootfs/opt/slatebox/lib/configure.mjs')
  for (const page of ['docs/fonts.md', 'docs/library.md'].map(read)) {
    assert.ok(page.includes(`SLATEBOX_SETTINGS='{"design":{"on":true}}'`))
    for (const [, name, after] of page.matchAll(/`(SLATEBOX_[A-Z_]+)(?:=[^`]*)?`(.{0,60})/g)) if (!container.includes(name)) assert.match(after, /^ (?:for an app started )?from source/, name)
  }
})
