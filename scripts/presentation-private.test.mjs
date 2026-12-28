// A presentation from before December 2026 may hold the id of the owner of the slate it was made from (sourceOwnerId:
// imports/api/common/presentation-private.mjs), and so may a library item. Nothing writes or reads it any more; it goes with
// that person's account (account-private-rows.test.mjs). Until then it is in no answer a person or an agent gets: every read
// through the collection leaves it out (models.js), and the raw reads that send rows on (the team export, the library's
// featured decks) leave it out by name.
// Run: node --test scripts/presentation-private.test.mjs
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { BEFORE_STYLE, GONE_STEPS, HELD_WORDS, ORIGINAL_NAMES, PRESENTATION_HIDDEN, PUBLISHED_AS, REWRITTEN, SAVE_MARK, SOURCE_OWNER, presentationReadOptions, withoutHidden } from '../web/app/imports/api/common/presentation-private.mjs'

const APP = new URL('../web/app/', import.meta.url).pathname
const read = (rel) => readFileSync(join(APP, rel), 'utf8')

test('a read of every field, or one that leaves some out, leaves the server\'s own fields out too: the source owner, and the words a board hides', () => {
  assert.deepEqual(presentationReadOptions(undefined), { fields: { [SOURCE_OWNER]: 0, [HELD_WORDS]: 0, [SAVE_MARK]: 0, [REWRITTEN]: 0, [BEFORE_STYLE]: 0, [ORIGINAL_NAMES]: 0, [PUBLISHED_AS]: 0, [GONE_STEPS]: 0 } })
  assert.deepEqual(presentationReadOptions({ sort: { version: -1 } }), { sort: { version: -1 }, fields: { [SOURCE_OWNER]: 0, [HELD_WORDS]: 0, [SAVE_MARK]: 0, [REWRITTEN]: 0, [BEFORE_STYLE]: 0, [ORIGINAL_NAMES]: 0, [PUBLISHED_AS]: 0, [GONE_STEPS]: 0 } })
  assert.deepEqual(presentationReadOptions({ fields: { speakerNotes: 0 } }), { fields: { speakerNotes: 0, [SOURCE_OWNER]: 0, [HELD_WORDS]: 0, [SAVE_MARK]: 0, [REWRITTEN]: 0, [BEFORE_STYLE]: 0, [ORIGINAL_NAMES]: 0, [PUBLISHED_AS]: 0, [GONE_STEPS]: 0 } })
  assert.deepEqual(presentationReadOptions({ projection: {} }), { projection: { [SOURCE_OWNER]: 0, [HELD_WORDS]: 0, [SAVE_MARK]: 0, [REWRITTEN]: 0, [BEFORE_STYLE]: 0, [ORIGINAL_NAMES]: 0, [PUBLISHED_AS]: 0, [GONE_STEPS]: 0 } })
  // a read that names its fields gets only those (and _id): the source owner only when named
  assert.deepEqual(presentationReadOptions({ fields: { name: 1 } }), { fields: { name: 1 } })
  assert.deepEqual(presentationReadOptions({ fields: { _id: 0, deck: 1 } }), { fields: { _id: 0, deck: 1 } })
  assert.deepEqual(withoutHidden({ _id: 'p', name: 'x', [SOURCE_OWNER]: 'u1' }), { _id: 'p', name: 'x' })
  assert.deepEqual(withoutHidden({ _id: 'p', [HELD_WORDS]: { ids: [], words: {} }, [SAVE_MARK]: 'm', [REWRITTEN]: {}, [BEFORE_STYLE]: {}, [ORIGINAL_NAMES]: {}, [PUBLISHED_AS]: {} }), { _id: 'p' })
  assert.deepEqual(PRESENTATION_HIDDEN, { [SOURCE_OWNER]: 0, [HELD_WORDS]: 0, [SAVE_MARK]: 0, [REWRITTEN]: 0, [BEFORE_STYLE]: 0, [ORIGINAL_NAMES]: 0, [PUBLISHED_AS]: 0, [GONE_STEPS]: 0 })
})

test('every read through the collection on the server goes through it (publications and answers included)', () => {
  const models = read('imports/api/common/models.js')
  assert.match(models, /if \(Meteor\.isServer\) \{[\s\S]{0,300}?for \(const name of \['find', 'findOne', 'findOneAsync'\]\)/)
  assert.match(models, /SlatePresentations\[name\] = \(\.\.\.args\) => read\(selectorOf\(args\), presentationReadOptions\(args\[1\]\)\)/)
})

test('nothing writes or reads whose slate a presentation or a library item was made from, in any part of the app', () => {
  const ROOT = new URL('../', import.meta.url).pathname
  // each place that may still name it, and what for
  const NAMED = {
    'web/app/imports/api/common/presentation-private.mjs': 'its name, left out of every read',
    'web/app/server/actions/mount.js': 'a copy of an old deck leaves it behind',
    'web/app/server/team-export/fields.mjs': 'never in an export, never taken from one an older server made',
    'web/app/server/account-data/private-rows.mjs': 'cleared when that person\'s account is deleted',
    'web/app/server/account-data/register.mjs': 'the register of what names a person',
    'web/app/server/indexes/accounts.mjs': 'the index that finds it then',
  }
  const all = (dir) => readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (['node_modules', '.meteor', 'dist', 'build'].includes(name) || name.startsWith('.')) return []
    return statSync(path).isDirectory() ? all(path) : /\.(m?js|cjs|jsx|ts|tsx|json)$/.test(name) ? [path] : []
  })
  const found = ['web/app/client', 'web/app/imports', 'web/app/server', 'enterprise', 'packages', 'desktop', 'integrations', 'self-host'].map((dir) => join(ROOT, dir)).filter(existsSync).flatMap(all)
    .filter((path) => /sourceOwner|SOURCE_OWNER/i.test(readFileSync(path, 'utf8'))).map((path) => path.slice(ROOT.length)).sort()
  assert.deepEqual(found, Object.keys(NAMED).sort())
  assert.match(read('server/actions/mount.js'), /const \{ isFeatured: _retired, speakerNotes, \[SOURCE_OWNER\]: _theirs, teamImportId: _import, importedVisibility: _shown, \.\.\.deck \} = structuredClone\(presentation\.libraryCopy \? asAuthors\(presentation\) : presentation\)/)
  assert.equal((read('server/actions/mount.js').match(/SOURCE_OWNER/g) || []).length, 2, 'the import and that line')
})

// Raw reads of presentations (they skip the collection's guard). Each either names its fields, leaves the source owner
// out by name, or is listed here with why its rows never reach anyone.
const RAW_KEPT = new Map([
  ['server/team-export/import-core.mjs', 'reads ids and visibility of imported decks'],
])
const files = (dir) => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name)
  if (name === 'node_modules' || name.startsWith('.')) return []
  return statSync(path).isDirectory() ? files(path) : /\.(m?js|jsx)$/.test(name) && !name.includes('.test.') ? [path] : []
})

test('a raw read of presentations that sends rows on leaves the source owner out', () => {
  const loose = []
  for (const path of files(join(APP, 'server'))) {
    const rel = path.slice(APP.length)
    const text = readFileSync(path, 'utf8')
    for (const match of text.matchAll(/\b(?:db\.)?presentations\.(find|findOne)\(([^\n]*)/g)) {
      const line = match[2]
      if (/projection: (PRESENTATION_HIDDEN|\{[^}]*: 1)/.test(line)) continue
      if (RAW_KEPT.has(rel)) continue
      loose.push(`${rel}: presentations.${match[1]}(${line.slice(0, 80)}`)
    }
  }
  assert.deepEqual(loose, [], 'a raw read of presentations with every field: leave out PRESENTATION_HIDDEN, or name the fields')
})

test('the team export and the library\'s featured decks leave it out by name', () => {
  const exported = read('server/team-export/export-core.mjs')
  assert.equal((exported.match(/db\.presentations\.find\(\{ slateShareId: \{ \$in: batch \} \}, \{ projection: PRESENTATION_HIDDEN \}\)/g) || []).length, 2)
  assert.match(read('server/library/migrate.mjs'), /presentations\.find\(featuredSelector\(\), \{ projection: PRESENTATION_HIDDEN \}\)/)
})

test('no library answer or export shows whose slate an old item was made from', () => {
  const core = read('server/library/core.mjs')
  // answers are built field by field (summary, detail): the source owner is never one of them
  const shapes = core.slice(core.indexOf('function summary(item)'), core.indexOf('function versionShape') > 0 ? core.indexOf('function versionShape') : core.indexOf('function summary(item)') + 6000)
  assert.doesNotMatch(shapes, /sourceOwnerId|fromClassSlate/)
  assert.doesNotMatch(shapes, /\.\.\.item\s*[,}]/)
  const exported = read('server/team-export/export-core.mjs')
  const library = exported.slice(exported.indexOf('async function libraryOf'), exported.indexOf('async function libraryOf') + 2000)
  assert.doesNotMatch(library, /sourceOwnerId|fromClassSlate|\.\.\.item\s*[,}]/)
})
