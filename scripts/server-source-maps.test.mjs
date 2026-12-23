// The server's bundle without its source maps (web/app/scripts/server-source-maps.mjs), and a stack from it read with the
// maps kept (scripts/translate-stack.mjs).
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runInNewContext } from 'node:vm'
import { gzipSync } from 'node:zlib'
import { plainStacks, takeOutSourceMaps, withoutEmbedded } from '../web/app/scripts/server-source-maps.mjs'
import { mapsIn, translator } from './translate-stack.mjs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const COMMENT = '//# sourceMappingURL=data:application/json;charset=utf8;base64,'

const BOOT = `var sourcemap_support = require('source-map-support')
  sourcemap_support.install({
    retrieveSourceMap: retrieveSourceMap,
  });
`
// built line 3 is line 1 of server/ours.js, built line 4 its line 2
const MAP = { version: 3, sources: ['meteor://💻app/server/ours.js'], names: [], mappings: ';;AAAA;AACA' }
const APP = `// built\nvar words = "${COMMENT}no map";\nfunction broken() {\n  return new Error('one').stack\n}\nbroken()\n    ${COMMENT}${Buffer.from(JSON.stringify(MAP)).toString('base64')}\n`

function server(t, { boot = BOOT, load = [{ path: 'packages/meteor.js' }, { path: 'app/app.js', sourceMap: 'app/app.js.map', sourceMapRoot: 'x' }] } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'server-maps-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const at = join(dir, 'server')
  for (const folder of ['app', 'packages']) mkdirSync(join(at, folder), { recursive: true })
  writeFileSync(join(at, 'boot.js'), boot)
  writeFileSync(join(at, 'program.json'), JSON.stringify({ format: 'javascript-image-pre1', load }))
  writeFileSync(join(at, 'packages/meteor.js'), 'var Meteor = {}\n')
  writeFileSync(join(at, 'app/app.js'), APP, { mode: 0o444 })
  writeFileSync(join(at, 'app/app.js.map'), JSON.stringify(MAP), { mode: 0o444 })
  return { at, keep: join(dir, 'kept') }
}

test('the maps leave the list, the folder and the files, and are kept; the code and its line numbers stay', (t) => {
  const { at, keep } = server(t)
  const done = takeOutSourceMaps(at, keep)
  assert.equal(done.maps, 1)
  assert.ok(done.bytes > 100)
  assert.deepEqual(JSON.parse(readFileSync(join(at, 'program.json'), 'utf8')), { format: 'javascript-image-pre1', load: [{ path: 'packages/meteor.js' }, { path: 'app/app.js' }] })
  assert.equal(existsSync(join(at, 'app/app.js.map')), false)
  assert.deepEqual(JSON.parse(readFileSync(join(keep, 'app/app.js.map'), 'utf8')), MAP)
  const after = readFileSync(join(at, 'app/app.js'), 'utf8')
  assert.equal(after, APP.replace(/ {4}\/\/# source.*\n$/, '    \n'))
  assert.ok(after.includes(`"${COMMENT}no map"`), 'the same words in a line of code are code')
  assert.equal(readFileSync(join(at, 'packages/meteor.js'), 'utf8'), 'var Meteor = {}\n')
})

test('an embedded map is found wherever its line is, and with no line after it', () => {
  const cut = (words) => withoutEmbedded(Buffer.from(words)).toString()
  assert.equal(cut(`a\n${COMMENT}x\nb\n\t${COMMENT}y\nc💻`), 'a\n\nb\n\t\nc💻')
  assert.equal(cut(`${COMMENT}x`), '')
  assert.equal(cut(`a\n${COMMENT}x`), 'a\n')
  const plain = Buffer.from('a\nb')
  assert.equal(withoutEmbedded(plain), plain)
})

test('stacks are left as Node writes them, and a boot.js that is not the known one stops the build with nothing changed', (t) => {
  assert.equal(plainStacks(BOOT), BOOT.replace('  sourcemap_support.install', '  if (false) sourcemap_support.install'))
  for (const boot of ['', BOOT + BOOT]) {
    const { at, keep } = server(t, { boot })
    assert.throws(() => takeOutSourceMaps(at, keep), /has Meteor changed/)
    assert.equal(readFileSync(join(at, 'app/app.js'), 'utf8'), APP)
    assert.ok(existsSync(join(at, 'app/app.js.map')))
  }
  const none = server(t, { load: [{ path: 'app/app.js' }] })
  assert.throws(() => takeOutSourceMaps(none.at, none.keep), /names no source map/)
})

test('a stack from the built server is read as lines of ours, and the rest of a log stays as it is', (t) => {
  const { at, keep } = server(t)
  takeOutSourceMaps(at, keep)
  const stack = runInNewContext(readFileSync(join(at, 'app/app.js'), 'utf8'), {}, { filename: 'app/app.js' })
  assert.match(stack, /app\/app\.js:4:10/)
  const translate = translator(mapsIn(keep))
  assert.match(stack.split('\n').map(translate).join('\n'), /at broken \(server\/ours\.js:2:1\)/)
  assert.equal(translate('    at async /opt/bundle/bundle/programs/server/app/app.js:3:1'), '    at async server/ours.js:1:1')
  writeFileSync(join(keep, 'app/app.js.map.gz'), gzipSync(readFileSync(join(keep, 'app/app.js.map'))))
  rmSync(join(keep, 'app/app.js.map'))
  assert.equal(translator(mapsIn(keep))('    at app/app.js:3:1'), '    at server/ours.js:1:1', 'zipped maps are read too')
  for (const line of ['GET /app/app.js 200', '    at x (packages/other.js:4:2)', '    at app/app.js:1:1', 'said at 12:30:15'])
    assert.equal(translate(line), line)
})

test('both images take the maps out, after the build and before anything is copied from it', () => {
  for (const path of ['web/Dockerfile', 'self-host/Dockerfile']) {
    const file = read(path)
    const step = file.indexOf('scripts/server-source-maps.mjs $APP_BUNDLE_FOLDER/bundle/programs/server --keep /source-maps')
    assert.ok(step > file.indexOf('build-meteor-bundle.sh'), path)
    assert.ok(step < file.indexOf('COPY --from=meteor-build'), path)
    assert.match(file, /FROM scratch AS source-maps\nCOPY --from=meteor-build \/source-maps \/source-maps\n/)
    assert.equal(file.match(/--from=(meteor-build|source-maps) \/source-maps/g).length, 1, `${path}: only the stage of their own has them`)
  }
})
