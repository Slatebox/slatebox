// docs/design-rights.md tells people what they may do with a design. Every line of it is held here to a license file or to
// the code that takes a picture (scripts/design-rights.mjs).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { drawingRights, fontRights, pageNow, starterFonts } from './design-rights.mjs'
import { SOURCES, CC0, PDM, aicRecord, cmaRecord, metRecord, openverseRecord } from '../web/app/server/pictures/sources.mjs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('every font has a license file whose own words leave a design free to use', () => {
  const fonts = fontRights()
  assert.ok(fonts.length >= 100)
  assert.deepEqual(fonts.filter(({ license }) => !license).map(({ name }) => name).sort(), ['Arial', 'Georgia', 'Times New Roman'], 'only these are the device\'s own, and the page says so')
  for (const { name, by, file } of fonts) if (file) assert.match(by, /©|copyright/i, `${name} says whose it is`)
  const licensed = new Set(fonts.filter(({ file }) => file).map(({ name }) => name))
  assert.deepEqual(starterFonts().filter((name) => !licensed.has(name)), [], 'a finished design uses only fonts we serve')
})

test('every drawing in a finished design is our own', () => {
  const drawings = drawingRights()
  assert.ok(drawings.length >= 100)
  for (const row of drawings) assert.deepEqual([row.author, row.license, /^drawn in code for this (?:starter|list), from no other work$/.test(row.source)], ['Slatebox', 'MIT', true], `${row.where}: ${row.name}`)
})

test('a museum\'s picture is taken only as CC0, and Openverse\'s only as CC0 or public domain', () => {
  assert.deepEqual(Object.keys(SOURCES).sort(), ['aic', 'cma', 'met', 'openverse'], 'a new source needs a line on the page')
  const image = 'https://images.example/a.jpg'
  const works = {
    aic: [aicRecord, { id: 1, image_id: '0123456789abcdef', is_public_domain: true }, { is_public_domain: false }],
    cma: [cmaRecord, { id: 1, share_license_status: 'CC0', images: { web: { url: image } } }, { share_license_status: 'Copyrighted' }],
    met: [metRecord, { objectID: 1, isPublicDomain: true, primaryImageSmall: image }, { isPublicDomain: false }],
  }
  for (const [key, [record, free, not]] of Object.entries(works)) {
    assert.equal(record(free)?.license, CC0, key)
    assert.equal(record({ ...free, ...not }), null, key)
  }
  const photo = { id: '00000000-0000-4000-8000-000000000000', url: image }
  assert.deepEqual(['cc0', 'pdm', 'by', 'by-sa', 'by-nc', undefined].map((license) => openverseRecord({ ...photo, license })?.license ?? null), [CC0, PDM, null, null, null, null])
})

test('the page is the one these files write', () => {
  const { text, next } = pageNow()
  assert.equal(text, next, 'run: node scripts/design-rights.mjs --write')
  for (const said of ['Openverse does not check that', 'have a lawyer check it', 'carry no license here']) assert.ok(text.includes(said), said)
  assert.match(read('docs/README.md'), /\(design-rights\.md\)/)
})
