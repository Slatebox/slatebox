// The library's catalog presentations come drawn with the self-hosted image: a first start stores them and draws none.
// They must be the very ones a server would draw itself, whatever its settings, place and time.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { CATALOG_DECKS } from '../web/app/imports/api/common/library-decks/index.mjs'
import { LIBRARY_TALKS } from '../web/app/imports/api/common/library-talks/index.mjs'
import { catalogDeckContent, seedCatalogDecks } from '../web/app/server/library/catalog-decks.mjs'
import { readyDecks } from '../web/app/server/library/ready-decks.mjs'
import { libraryCollection } from './library-test-stores.mjs'

const out = mkdtempSync(join(tmpdir(), 'library-ready-')), root = join(out, 'one'), other = join(out, 'other')
after(() => rmSync(out, { recursive: true, force: true }))
const script = fileURLToPath(new URL('./library-ready-build.mjs', import.meta.url))
const make = (dir, env) => execFileSync(process.execPath, [...process.execArgv.filter((arg) => !arg.startsWith('--test')), script, '--out', dir], { env: { PATH: process.env.PATH, HOME: process.env.HOME, ...env }, encoding: 'utf8' })
const ALL = [...CATALOG_DECKS, ...LIBRARY_TALKS]
const now = () => Date.parse('2026-12-26T00:00:00Z')
let id = 0
const seed = async (more, stores = { items: libraryCollection(), versions: libraryCollection(), events: libraryCollection() }) => {
  const report = await seedCatalogDecks({ ...stores, newId: () => `e${id += 1}`, now, apply: applyPlanToJSON, decks: ALL, ...more })
  return { ...stores, report }
}
const rows = ({ items, versions }) => JSON.parse(JSON.stringify([items.docs, versions.docs]))
const never = () => { throw new Error('drawn at the start') }

const on = (value, run) => { process.env.SLATEBOX_3D = value ? '1' : '0'; return run().finally(() => { delete process.env.SLATEBOX_3D }) }
const SETS = [['3D on', true, ALL], ['3D off', false, CATALOG_DECKS]]

test('nothing in them is the server\'s own but the 3D switch: another place, language, time zone, address and day', () => {
  assert.match(make(root, { TZ: 'UTC' }), new RegExp(`\\] ${ALL.length} presentations with 3D, ${CATALOG_DECKS.length} without`))
  make(other, { SLATEBOX_3D: '0', TZ: 'Pacific/Auckland', LANG: 'de_DE.UTF-8', HOSTNAME: 'elsewhere', ROOT_URL: 'https://board.example.test', NODE_ENV: 'production', NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent('const D=Date,later=9e10;globalThis.Date=class extends D{constructor(...a){a.length?super(...a):super(D.now()+later)}static now(){return D.now()+later}};let r=0;Math.random=()=>(r=(r+0.37)%1)')}` })
  const files = readdirSync(root, { recursive: true }).filter((file) => file.endsWith('.json')).sort()
  assert.equal(files.length, ALL.length + CATALOG_DECKS.length + 1)
  assert.deepEqual(readdirSync(other, { recursive: true }).filter((file) => file.endsWith('.json')).sort(), files)
  for (const file of files) assert.ok(readFileSync(join(root, file)).equals(readFileSync(join(other, file))), file)
})

for (const [name, solid, decks] of SETS) {
  test(`${name}: a first start stores the ready ones, draws none, and holds the same rows as one that draws them`, () => on(solid, async () => {
    const drawn = await seed({ decks })
    const ready = readyDecks({ dir: root })
    const stored = await seed({ decks, ready, apply: never })
    assert.equal(stored.report.created.length, decks.length)
    assert.deepEqual(rows(stored), rows(drawn))
    // what goes to the database is the same to the last field (JSON drops undefined, the database would keep it as null)
    for (const entry of decks) assert.deepEqual(ready(entry.slug).content(), catalogDeckContent(entry, applyPlanToJSON), entry.slug)
    // the next start reads no file and draws nothing
    const read = []
    const again = await seed({ decks, apply: never, ready: (slug) => ({ ...ready(slug), content: () => { read.push(slug) } }) }, stored)
    assert.deepEqual([again.report.unchanged.length, read], [decks.length, []])
  }))

  test(`${name}: an install that has them already keeps them, nothing written twice`, () => on(solid, async () => {
    const before = await seed({ decks })
    const was = rows(before)
    const { report } = await seed({ decks, ready: readyDecks({ dir: root }), apply: never }, before)
    assert.deepEqual([report.created, report.updated, report.unpublished], [[], [], []])
    assert.deepEqual(rows(before), was)
  }))
}

test('without them, or with a damaged file or one of another build, the server draws them itself', () => on(true, async () => {
  assert.equal(readyDecks({ dir: join(out, 'nowhere') })(ALL[0].slug), null)
  assert.equal(readyDecks({ dir: root })('constructor'), null)
  const [first] = ALL, file = join(other, '3d', `${first.slug}.json`)
  writeFileSync(file, readFileSync(file, 'utf8').slice(0, 900))
  const whole = rows(await seed({ decks: [first] }))
  assert.deepEqual(rows(await seed({ decks: [first], ready: readyDecks({ dir: other }) })), whole)
  const index = JSON.parse(readFileSync(join(other, 'index.json'), 'utf8'))
  index['3d'][first.slug].hash = 'f'.repeat(64)
  writeFileSync(join(other, 'index.json'), JSON.stringify(index))
  const both = [first, ALL[1]]
  const mixed = await seed({ decks: both, ready: readyDecks({ dir: other }) })
  assert.deepEqual(rows(mixed), rows(await seed({ decks: both })), 'neither the file nor the index is right: the drawing counts, and the ones after it are seeded')
  const was = rows(mixed)
  const { report } = await seed({ decks: both, ready: readyDecks({ dir: other }) }, mixed)
  assert.deepEqual([report.unchanged.length, rows(mixed)], [2, was], 'and the next start writes no second version of it')
}))
