// No name the app uses is missing (check-names.mjs): the whole of web/app, enterprise/ and packages/ as it is now, and that
// the check speaks up for each kind of miss.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { GIVEN, JOINED, KNOWN_MISSING, checkNames, factsOf, filesOf, lineOf, missingNames } from './check-names.mjs'

const real = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
/** What is missing among these files alone: { path: text }. */
const missingIn = (files, more = {}) => missingNames(Object.keys(files), { read: (file) => files[file], there: (file) => Object.hasOwn(files, file), ...more }).map(lineOf)

test('every name the app uses is declared, imported and exported', () => {
  const { files, missing, known, gone } = checkNames()
  assert.ok(files > 2500, `read ${files} files`)
  assert.deepEqual(missing.map(lineOf), [], 'declare or import the name in that file, or export it from the other. A name the browser or Meteor gives: window.<name>, or GIVEN in scripts/check-names.mjs with its reason')
  assert.deepEqual(gone, [], 'no longer missing: take it out of KNOWN_MISSING in scripts/check-names.mjs')
  assert.equal(known.length, KNOWN_MISSING.length)
})

test('the list of names missing from before only gets shorter', () => {
  assert.equal(KNOWN_MISSING.length, 0, 'repair the name instead of listing it')
  assert.ok(KNOWN_MISSING.every((one) => one.why))
})

test('every name listed as given is used where it is listed', () => {
  const files = filesOf()
  for (const { in: place, names, why } of GIVEN) {
    assert.ok(why)
    const used = new Set(files.filter((file) => (place.endsWith('/') ? file.startsWith(place) : file === place)).flatMap((file) => factsOf(real(file)).undeclared.map((one) => one.name)))
    assert.deepEqual(names.filter((name) => !used.has(name)), [], `not used in ${place} any more: take it out of GIVEN`)
  }
})

test('a page that uses a hook without importing it is named', () => {
  const file = 'web/app/imports/ui/pages/Canvas.jsx'
  const page = real(file)
  assert.match(page, /const storedNotes = React\.useRef\(null\)/)
  const line = page.slice(0, page.indexOf('const storedNotes =')).split('\n').length
  const undeclared = (code) => missingIn({ [file]: code }).filter((one) => one.includes('nothing declares'))
  assert.deepEqual(undeclared(page), [])
  assert.deepEqual(undeclared(page.replace('const storedNotes = React.useRef(null)', 'const storedNotes = useRef(null)')),
    [`${file}:${line} 'useRef' is used here, and nothing declares or imports it`])
})

test('an export taken away is named where it is imported', () => {
  const [page, other] = ['web/app/imports/api/client/offlineCanvas.js', 'web/app/imports/api/common/offline-slates.mjs']
  const lost = (code) => missingIn({ [page]: real(page), [other]: code }).filter((one) => one.includes(`is not exported by ${other}`))
  const code = real(other)
  assert.match(code, /^export const goneFrom = /m)
  assert.deepEqual(lost(code), [])
  const [said, ...more] = lost(code.replace(/^export const goneFrom = /m, 'const goneFrom = '))
  assert.match(said, /'goneFrom' is not exported by/)
  assert.deepEqual(more, [])
})

test('names used and never declared', () => {
  const says = (code) => missingIn({ 'web/app/imports/a.jsx': code }).map((one) => one.match(/'(.+?)'/)[1])
  assert.deepEqual(says('export const A = () => <Card>{title}</Card>'), ['Card', 'title'])
  assert.deepEqual(says('later = 1; export {}'), ['later'])
  assert.deepEqual(says('export const f = () => { { const inner = 1; inner } return inner }'), ['inner'])
  // what window has under a name that is as likely a forgotten variable
  assert.deepEqual(says('export const f = () => name + event + location'), ['name', 'event', 'location'])
  assert.deepEqual(says('export const f = ({ a, ...rest }, [b] = []) => { try { return window.name + a + b + rest + document.title } catch (error) { return error } }'), [])
  assert.deepEqual(missingIn({ 'web/app/server/a.js': 'export const f = () => Assets' }), [])
  assert.equal(missingIn({ 'web/app/imports/a.js': 'export const f = () => Assets' }).length, 1)
})

test('names asked of another file, in every form', () => {
  const other = 'export const a = 1, { b } = {}; export function c() {} const d = 1; export { d as e }; export default 1; export * from "./more"'
  const files = (code) => ({ 'web/app/imports/x/page.jsx': code, 'web/app/imports/x/other.js': other, 'web/app/imports/x/more.mjs': 'export class F {}; export default 2' })
  const says = (code) => missingIn(files(code)).map((one) => one.match(/'(.+?)'/)[1])
  assert.deepEqual(says('import one, { a, b, c, e, F } from "./other"; import * as all from "/imports/x/other"; all.a; all.F'), [])
  assert.deepEqual(says('import { d } from "./other"'), ['d'])
  assert.deepEqual(says('import more, { gone as here } from "./more"'), ['gone'])
  assert.deepEqual(says('import * as all from "./other"; all.a; all.gone; all[0]; const { b, lost } = all; <all.Box />'), ['gone', 'lost', 'Box'])
  assert.deepEqual(says('export { a, gone } from "./other"; export * from "./nowhere"'), ['gone', './nowhere'])
  assert.deepEqual(says('export const f = async () => { const { a, gone } = await import("./other"); (await import("./other")).lost; const it = await import("./other"); it.no; it.a }'), ['gone', 'lost', 'no'])
  assert.deepEqual(says('import("./other").then(({ a, gone }) => a); import("./other").then(it => it.lost(it.a))'), ['gone', 'lost'])
  assert.deepEqual(says('import React, { lazy } from "react"; React.lazy(() => import("./other")); lazy(() => import("./page"))'), ['default'])
  assert.deepEqual(says('import "./gone.css"; import x from "../y"'), ['./gone.css', '../y'])
  // a file that says nothing of what it exports (CommonJS) is not judged; a package or Meteor's own neither
  assert.deepEqual(missingIn({ 'packages/a/index.mjs': 'import { x } from "./b.cjs"; import { y } from "react"; import { Meteor } from "meteor/meteor"', 'packages/a/b.cjs': 'module.exports = { z: 1 }' }), [])
})

test('enterprise code is read from the place it runs in', () => {
  const files = { 'enterprise/client/a.jsx': 'import { b } from "../../imports/b"; import { c } from "./c"', 'enterprise/client/c.js': 'export const c = 1', 'web/app/imports/b.js': 'import { c, d } from "/enterprise/client/c"; export const b = c + d' }
  assert.deepEqual(missingIn(files), ["web/app/imports/b.js:1 'd' is not exported by enterprise/client/c.js"])
})

test('the phone page is read with the file it is joined to', () => {
  const [[page, before]] = Object.entries(JOINED)
  const files = { [page]: real(page), [before]: real(before) }
  assert.deepEqual(missingIn(files), [])
  assert.ok(missingIn({ [page]: files[page] }).length > 5)
})

test('a file that cannot be read is said, not passed over', () => {
  assert.match(missingIn({ 'packages/a.mjs': 'const = 1' })[0], /^packages\/a\.mjs:1 cannot be read: /)
})

test('a file git ignores is not read, and does not count as there', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'check-names-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const git = (...args) => execFileSync('git', args, { cwd: root, stdio: 'pipe' })
  const write = (file, text) => { mkdirSync(dirname(join(root, file)), { recursive: true }); writeFileSync(join(root, file), text) }
  const said = (at = root) => checkNames(at).missing.map(lineOf)
  git('init', '-q')
  write('web/app/.gitignore', 'scripts/made/\n*.made.js\n')
  write('web/app/imports/a.js', 'export const a = 1')
  // left by a script, on this machine only: a folder and a file
  write('web/app/scripts/made/deep/old.mjs', 'import { gone } from "../../../imports/a"; lost()')
  write('web/app/imports/old.made.js', 'lost()')
  assert.deepEqual(said(), [])
  // new and not added yet: read
  write('web/app/imports/fresh.js', 'fresh()')
  assert.deepEqual(said(), ["web/app/imports/fresh.js:1 'fresh' is used here, and nothing declares or imports it"])
  write('web/app/imports/fresh.js', '')
  // in git, though .gitignore names it: read
  write('web/app/scripts/made/kept.mjs', 'kept()')
  git('add', '-f', 'web/app/scripts/made/kept.mjs')
  assert.deepEqual(said(), ["web/app/scripts/made/kept.mjs:1 'kept' is used here, and nothing declares or imports it"])
  write('web/app/scripts/made/kept.mjs', '')
  // ours, and asks for one that is on this machine only, with its ending and without
  write('web/app/imports/b.js', 'import "./old.made.js"; import "./old.made"')
  assert.deepEqual(said(), ["web/app/imports/b.js:1 there is no file './old.made.js'", "web/app/imports/b.js:1 there is no file './old.made'"])
  // a copy without git: everything is read
  const copy = join(root, 'copy')
  cpSync(join(root, 'web'), join(copy, 'web'), { recursive: true })
  rmSync(join(root, '.git'), { recursive: true, force: true })
  assert.equal(said(copy).filter((one) => /'(gone|lost)'/.test(one)).length, 3)
})
