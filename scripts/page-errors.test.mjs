// A page that broke, as our own server is told of it (2026-12-21: a guest's page went back to "Opening your slate…" for
// good, on production for three weeks, and nothing said so). Five words and never a person's: the error's name or React's
// number, the app's file, the page's pattern, the build. imports/api/common/page-errors.mjs, imports/api/client/page-errors.js,
// server/metrics/page-errors.mjs.
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { cleanBreak, errorName, fileInScript, fileOf, framesOf, routeOf } from '../web/app/imports/api/common/page-errors.mjs'
import { KINDS, createPageErrors } from '../web/app/server/metrics/page-errors.mjs'

const read = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')
// the app's bundler reads a .json import as a module
registerHooks({ load: (url, context, next) => (url.endsWith('/release.json') ? { format: 'module', source: `export default ${readFileSync(new URL(url), 'utf8')}`, shortCircuit: true } : next(url, context)) })
const SECRET = 'ana@example.com wrote "our layoffs"'

test('an error is its name or React\'s number, never its message', () => {
  const minified = new Error('Minified React error #299; visit https://react.dev/errors/299 for the full message')
  assert.equal(errorName(minified), 'React 299')
  assert.equal(errorName(new TypeError(SECRET)), 'TypeError')
  assert.equal(errorName(Object.assign(new Error('x'), { name: SECRET })), 'Error')
  for (const odd of [null, undefined, SECRET, 7, {}]) assert.equal(errorName(odd), 'Error')
})

test('an address is its pattern: every fixed word of the app\'s routes, and :id for all else', () => {
  const routes = [read('client/main.jsx'), read('imports/ui/SBRoutes.jsx')].flatMap((page) => [...page.matchAll(/path="(\/[^"]*)"/g)].map((m) => m[1]))
  assert.ok(routes.length > 60)
  for (const route of routes) {
    const parts = route.split('/').filter((part) => part && part !== '*')
    const address = '/' + parts.map((part) => (part.startsWith(':') ? 'Xy7secret' : part)).join('/')
    assert.equal(routeOf(address), '/' + parts.map((part) => (part.startsWith(':') ? ':id' : part)).join('/'), route)
  }
  assert.equal(routeOf('/canvas/a1b2c3?p=key#word'), '/canvas/:id')
  assert.equal(routeOf('/library/our-layoffs-plan/play'), '/library/:id/play')
  assert.equal(routeOf('/login/ana@example.com'), '/login/:id')
  assert.equal(routeOf(routeOf('/map/ana/secret/copy')), '/map/:id/:id/copy')
  assert.equal(routeOf('/'), '/')
  for (const odd of [null, 'canvas', 4]) assert.equal(routeOf(odd), 'other')
})

test('the file: one that loaded on its own is named by the browser; one that came with the page is looked up in the built script', async () => {
  // Chrome, Firefox and Safari
  const own = ['    at AgentStarters (/imports/ui/components/AgentStarters.jsx:2:4120)', 'AgentStarters@/imports/ui/components/AgentStarters.jsx:2:4120',
    '    at AgentStarters (https://app.slatebox.com/imports/ui/components/AgentStarters.jsx:2:4120)']
  for (const row of own) assert.equal(await fileOf(`\n${row}\n    at Canvas (/imports/ui/pages/Canvas.jsx:1:1)`, () => null), 'ui/components/AgentStarters.jsx', row)
  assert.deepEqual(framesOf('Error: a\n    at div (<anonymous>)\n    at x'), [])
  // the guard around a part is never what broke
  assert.equal(await fileOf('at Beside (/imports/ui/common/Beside.jsx:1:9)\nat Canvas (/imports/ui/pages/Canvas.jsx:1:9)', () => null), 'ui/pages/Canvas.jsx')
  // a library's own file is passed over for the app's file that uses it
  assert.equal(await fileOf('at Portal (/node_modules/@mui/material/Portal/Portal.js:1:9)\nat Bar (/enterprise/client/Bar.jsx:1:9)', () => null), 'enterprise/client/Bar.jsx')
  const script = ['meteorInstall({"imports":{"ui":{"Main.jsx":["react",function(r,e,m){one()}],"Beside.jsx":["react",function(r,e,m){four()}],"Later.jsx":["react"],',
    '"common":{"atoms.js":["jotai",function(r,e,m){two()}]}}},"node_modules":{"react-dom":{"index.js":function(r,e,m){three()}}}})'].join('\n')
  const at = (word) => { const before = script.slice(0, script.indexOf(word)).split('\n'); return [before.length, before.at(-1).length + 1] }
  assert.equal(fileInScript(script, ...at('one()')), 'Main.jsx')
  assert.equal(fileInScript(script, ...at('two()')), 'atoms.js')
  assert.equal(fileInScript(script, 99, 1), null)
  const url = 'https://app.slatebox.com/3aed.js?meteor_js_resource=true'
  const stack = ['three()', 'two()', 'one()'].map((word) => `at t (${url}:${at(word).join(':')})`).join('\n')
  assert.equal(await fileOf(stack, async (asked) => { assert.equal(asked, url); return script }), 'Main.jsx', 'a component before the library under it')
  assert.equal(await fileOf(stack.split('\n')[0], () => script), 'index.js')
  assert.equal(await fileOf(`at t (${url}:${at('four()').join(':')})\n${stack.split('\n')[2]}`, () => script), 'Main.jsx')
  assert.equal(await fileOf(stack, () => null), 'other', 'the script is not to be had')
})

const broke = { how: 'page', error: 'React 299', file: 'ui/components/AgentStarters.jsx', route: '/canvas/:id', build: '2.69.0+3aed3a06' }

test('the server keeps the five words and nothing else, whatever a browser sends', () => {
  assert.deepEqual(cleanBreak({ ...broke, userId: 'u1', message: SECRET, stack: SECRET, route: '/canvas/a1b2c3' }), broke)
  const forged = cleanBreak({ how: 'part', error: SECRET, file: '../../etc/ana@example.com', route: `/${SECRET}`, build: SECRET })
  assert.deepEqual(forged, { how: 'part', error: 'other', file: 'other', route: '/:id', build: 'other' })
  for (const bad of [null, [], 'x', {}, { ...broke, how: 'me' }]) assert.equal(cleanBreak(bad), null)
  const slow = `${'a.'.repeat(60000)}`
  const began = Date.now()
  cleanBreak({ ...broke, file: slow })
  assert.ok(Date.now() - began < 200, 'a long word is no work')
})

test('one log line for each kind in a window, however often it came; none when nothing broke', () => {
  const lines = []
  let clock = Date.parse('2026-12-21T15:00:00Z')
  const errors = createPageErrors({ now: () => clock, log: (line) => lines.push(line) })
  assert.deepEqual(errors.flush(), [])
  for (let i = 0; i < 40; i += 1) assert.equal(errors.report({ ...broke, route: `/canvas/slate${i}` }), true)
  errors.report({ ...broke, how: 'part' })
  assert.equal(errors.report({ how: 'x' }), false)
  clock += 300_000
  errors.flush()
  assert.equal(lines.length, 2)
  assert.equal(lines[0], '[page-errors] {"at":"2026-12-21T15:00:00.000Z","s":300,"n":40,"how":"page","error":"React 299","file":"ui/components/AgentStarters.jsx","route":"/canvas/:id","build":"2.69.0+3aed3a06"}')
  assert.deepEqual(errors.flush(), [], 'the next window starts empty')
  for (let i = 0; i < KINDS + 5; i += 1) errors.report({ ...broke, file: `ui/F${i}.jsx` })
  const many = errors.flush()
  assert.equal(many.length, KINDS + 1)
  assert.deepEqual([many.at(-1).how, many.at(-1).n], ['more', 5])
})

test('a page sends a few at most, each kind once, the one that ended it always; nothing with Do Not Track', async () => {
  const sent = []
  const win = { location: { origin: 'https://app.slatebox.com' }, __meteor_runtime_config__: { autoupdate: { versions: { 'web.browser': { version: '3aed3a065eefc28c' } } } } }
  globalThis.window = win
  globalThis.__paySheetTest = { settings: { public: {} }, userId: () => null, user: () => null, call: async (name, args) => { sent.push([name, args]) } }
  const { Meteor } = await import('meteor/meteor')
  Meteor.isModern = true
  const stackOf = (file) => `at X (/imports/ui/${file}.jsx:1:1)`
  const error = (file, how = 'script') => ({ how, error: new TypeError(SECRET), stack: stackOf(file), path: '/canvas/a1b2c3' })
  const settle = () => new Promise((resolve) => { setTimeout(resolve, 20) })
  const signal = (value) => Object.defineProperty(globalThis, 'navigator', { value, configurable: true })
  const load = async (nav, errors) => {
    signal(nav)
    win.sbPage = { errors }
    await import(`../web/app/imports/api/client/page-errors.js?${Math.random()}`)
    await settle()
    return win.sbPage
  }
  for (const nav of [{ doNotTrack: '1' }, { globalPrivacyControl: true }]) {
    const page = await load(nav, [error('A')])
    page.errors.push(error('B', 'page'))
    page.send()
    await settle()
    assert.deepEqual(sent, [], JSON.stringify(nav))
  }
  // noted before this loaded, then as it happens
  const page = await load({}, [error('A'), error('A')])
  assert.equal(sent.length, 1, 'what broke before it loaded, and each kind once')
  assert.deepEqual(sent[0], ['connection.report', { broke: { how: 'script', error: 'TypeError', file: 'ui/A.jsx', route: '/canvas/:id', build: `${JSON.parse(read('imports/ui/common/release.json')).version}+3aed3a06` } }])
  for (const file of ['B', 'C', 'D', 'E']) { page.errors.push(error(file)); page.send() }
  await settle()
  assert.equal(sent.length, 3)
  page.errors.push(error('F', 'page')); page.send()
  await settle()
  assert.equal(sent.length, 4)
  assert.equal(sent[3][1].broke.how, 'page')
  assert.doesNotMatch(JSON.stringify(sent), /ana|layoffs|a1b2c3/)
  delete globalThis.window
})

test('wired: the same method and limit as the connection reports, no word kept with Do Not Track, the last window written as it stops', () => {
  const wiring = read('server/metrics/connection.js')
  assert.match(wiring, /if \(report\?\.broke\) \{\n\s+if \(!privacySignalFromHeaders\(this\.connection\?\.httpHeaders\)\) pageErrors\.report\(report\.broke\)\n\s+\} else metrics\.report\(report\)/)
  assert.match(wiring, /const flush = \(\) => \{ metrics\.flush\(\); pageErrors\.flush\(\) \}\nMeteor\.setInterval\(flush, WINDOW_MS\)/)
  assert.match(wiring, /setTimeout\(\(\) => \{ flush\(\); resolve\(\) \}/)
  // it loads after the page, in the growth beacon's own request, never in the first load
  const main = read('client/main.jsx')
  assert.match(main, /const GrowthBeacon = lazy\(\(\) => \{\n\s+import\('\.\.\/imports\/api\/client\/page-errors'\)\.catch/)
  assert.doesNotMatch(main, /^import .*page-errors/m)
})
