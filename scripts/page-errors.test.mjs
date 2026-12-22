// A page that broke, as our own server is told of it (2026-12-21: a guest's page went back to "Opening your slate…" for
// good, on production for three weeks, and nothing said so). Five words and never a person's: the error's name or React's
// number, the app's file, the page's pattern, the build. imports/api/common/page-errors.mjs, imports/api/client/page-errors.js,
// server/metrics/page-errors.mjs.
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { NAMES, OTHER, cleanBreak, errorName, fileInScript, fileOf, framesOf, placesOf, routeOf } from '../web/app/imports/api/common/page-errors.mjs'
import { unreached } from '../web/app/imports/api/common/unreached.mjs'
import { KINDS, OF_ONE, createPageErrors } from '../web/app/server/metrics/page-errors.mjs'

const read = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')
// the app's bundler reads a .json import as a module
registerHooks({ load: (url, context, next) => (url.endsWith('/release.json') ? { format: 'module', source: `export default ${readFileSync(new URL(url), 'utf8')}`, shortCircuit: true } : next(url, context)) })
const SECRET = 'ana@example.com wrote "our layoffs"'

test('an error is one of the known names or React\'s number, never its message or a name of somebody\'s making', () => {
  const minified = new Error('Minified React error #299; visit https://react.dev/errors/299 for the full message')
  assert.equal(errorName(minified), 'React 299')
  assert.equal(errorName(new TypeError(SECRET)), 'TypeError')
  assert.equal(errorName(new DOMException(SECRET, 'QuotaExceededError')), 'QuotaExceededError')
  // a name can be anybody's word; a thing thrown that is no error can be called anything
  for (const name of [SECRET, 'payroll.xlsx', 'Ana', 'AnaError']) assert.equal(errorName(Object.assign(new Error('x'), { name })), 'other', name)
  for (const odd of [null, undefined, SECRET, 7, {}, { name: 'payroll.xlsx' }, { name: 'TypeError', message: SECRET }]) assert.equal(errorName(odd), 'other')
  // Meteor builds its errors itself: Errors by their prototype only
  const theirs = Object.create(Error.prototype, { message: { value: SECRET }, stack: { value: `Error: ${SECRET}\n    at Canvas (/imports/ui/pages/Canvas.jsx:1:1)` } })
  assert.equal(errorName(theirs), 'Error')
  assert.equal(placesOf(theirs), '\n    at Canvas (/imports/ui/pages/Canvas.jsx:1:1)')
  // React's number only from React's own sentence
  for (const words of ['Minified React error #299; ana', 'Minified React error #48213; visit https://react.dev/errors/48213', 'x Minified React error #299; visit https://react.dev/errors/299']) assert.equal(errorName(new Error(words)), 'Error', words)
  // a part of the app that could not be fetched: the browser's own words for it, or an answer that was none
  for (const words of ['Failed to fetch', 'Load failed', 'NetworkError when attempting to fetch resource.']) assert.equal(errorName(new TypeError(words)), 'Unreached')
  assert.equal(errorName(new Response('', { status: 503 })), 'Unreached')
  for (const other of [new TypeError('x is not a function'), new Error('Failed to fetch'), null, 'Failed to fetch']) assert.equal(unreached(other), false)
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

const from = (reads) => ({ own: () => true, read: reads })

test('the file: one that loaded on its own is named by the browser; one that came with the page is looked up in the built script', async () => {
  // Chrome, Firefox and Safari
  const own = ['    at AgentStarters (/imports/ui/components/AgentStarters.jsx:2:4120)', 'AgentStarters@/imports/ui/components/AgentStarters.jsx:2:4120',
    '    at AgentStarters (https://app.slatebox.com/imports/ui/components/AgentStarters.jsx:2:4120)']
  for (const row of own) assert.equal(await fileOf(`\n${row}\n    at Canvas (/imports/ui/pages/Canvas.jsx:1:1)`, from(() => null)), 'ui/components/AgentStarters.jsx', row)
  assert.deepEqual(framesOf('Error: a\n    at div (<anonymous>)\n    at x'), [])
  // the guard around a part is never what broke
  assert.equal(await fileOf('at Beside (/imports/ui/common/Beside.jsx:1:9)\nat Canvas (/imports/ui/pages/Canvas.jsx:1:9)', from(() => null)), 'ui/pages/Canvas.jsx')
  // a library's own file is passed over for the app's file that uses it
  assert.equal(await fileOf('at Portal (/node_modules/@mui/material/Portal/Portal.js:1:9)\nat Bar (/enterprise/client/Bar.jsx:1:9)', from(() => null)), 'enterprise/client/Bar.jsx')
  // what guards a part is never what broke
  assert.equal(await fileOf('at Drawn (/imports/ui/common/guarded.jsx:1:1)\nat x (/imports/ui/common/ready-part.mjs:1:1)\nat Canvas (/imports/ui/pages/Canvas.jsx:1:9)', from(() => null)), 'ui/pages/Canvas.jsx')
  // a file the app does not hold is nobody's to name
  assert.equal(await fileOf('at x (/imports/ana-jones-salary.js:1:1)\nat Canvas (/imports/ui/pages/Canvas.jsx:1:9)', { own: (id) => id === '/imports/ui/pages/Canvas.jsx', read: () => null }), 'ui/pages/Canvas.jsx')
  assert.equal(await fileOf('at x (/imports/ana-jones-salary.js:1:1)', { own: () => false, read: () => null }), 'other')
  const script = ['meteorInstall({"imports":{"ui":{"Main.jsx":["react",function(r,e,m){one()}],"Beside.jsx":["react",function(r,e,m){four()}],"Later.jsx":["react"],',
    '"common":{"atoms.js":["jotai",function(r,e,m){two()}]}}},"node_modules":{"react-dom":{"index.js":function(r,e,m){three()}}}})'].join('\n')
  const at = (word) => { const before = script.slice(0, script.indexOf(word)).split('\n'); return [before.length, before.at(-1).length + 1] }
  assert.equal(fileInScript(script, ...at('one()')), 'Main.jsx')
  assert.equal(fileInScript(script, ...at('two()')), 'atoms.js')
  assert.equal(fileInScript(script, 99, 1), null)
  const url = 'https://app.slatebox.com/3aed.js?meteor_js_resource=true'
  const stack = ['three()', 'two()', 'one()'].map((word) => `at t (${url}:${at(word).join(':')})`).join('\n')
  assert.equal(await fileOf(stack, from(async (asked) => { assert.equal(asked, url); return script })), 'Main.jsx', 'a component before the library under it')
  assert.equal(await fileOf(stack.split('\n')[0], from(() => script)), 'index.js')
  assert.equal(await fileOf(`at t (${url}:${at('four()').join(':')})\n${stack.split('\n')[2]}`, from(() => script)), 'Main.jsx')
  assert.equal(await fileOf(stack, from(() => null)), 'other', 'the script is not to be had')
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
  errors.report({ ...broke, file: `ui/F${KINDS + 4}.jsx` })
  const many = errors.flush()
  assert.equal(many.length, KINDS + 1)
  assert.deepEqual([many[0].file, many[0].n], [`ui/F${KINDS + 4}.jsx`, 2], 'the kinds that came most, whenever they came')
  assert.deepEqual([many.at(-1).how, many.at(-1).n], ['more', 5])
})

test('one caller making kinds up leaves room for a real one', () => {
  const errors = createPageErrors({ log: () => {} })
  const caller = {}
  for (let i = 0; i < 500; i += 1) errors.report({ ...broke, error: `X${i}`, file: `a${i}.js` }, caller)
  errors.report(broke, {})
  const lines = errors.flush()
  assert.equal(lines.filter((one) => /^a\d/.test(one.file)).length, OF_ONE)
  assert.ok(lines.some((one) => one.file === broke.file && one.error === 'React 299'), JSON.stringify(lines))
  assert.deepEqual([lines.at(-1).how, lines.at(-1).n], ['more', 500 - OF_ONE])
  assert.ok(lines.every((one) => !/^X/.test(one.error ?? '')), 'nor a name of its making')
  // the next window counts it afresh
  errors.report({ ...broke, file: 'a1.js' }, caller)
  assert.equal(errors.flush()[0].file, 'a1.js')
})

test('a page sends a few at most and keeps room for each sort, each kind once, the one that ended it always; nothing with Do Not Track', async () => {
  const sent = []
  const win = { location: { origin: 'https://app.slatebox.com' }, __meteor_runtime_config__: { autoupdate: { versions: { 'web.browser': { version: '3aed3a065eefc28c' } } } } }
  globalThis.window = win
  globalThis.document = { querySelector: () => null }
  globalThis.module = { resolve: (id) => id }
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
  for (const how of ['script', 'part', 'promise']) for (const file of ['B', 'C', 'D', 'E']) { page.errors.push(error(file, how)); page.send() }
  // a promise that failed somewhere we cannot tell is not said to be ours
  page.errors.push({ how: 'promise', error: new TypeError(SECRET), path: '/' }, { how: 'promise', error: undefined, path: '/' }); page.send()
  await settle()
  const hows = () => sent.map(([, { broke: one }]) => one.how).sort()
  assert.deepEqual(hows(), ['part', 'part', 'promise', 'script'], 'one sort leaves room for the others')
  page.errors.push(error('F', 'page')); page.send()
  await settle()
  assert.deepEqual(hows(), ['page', 'part', 'part', 'promise', 'script'])
  assert.doesNotMatch(JSON.stringify(sent), /ana|layoffs|a1b2c3/)
  delete globalThis.window
  delete globalThis.document
  delete globalThis.module
})

test('in Safari too: its stacks leave out what follows the "?" of the script, and give no place for code that came on its own', async () => {
  const src = 'https://app.slatebox.com/3aed.js?meteor_js_resource=true'
  const script = 'meteorInstall({"imports":{"ui":{"SBRoutes.jsx":["react",function(r,e,m){one()}]}}})'
  const asked = []
  const sent = []
  globalThis.window = { location: { origin: 'https://app.slatebox.com' }, __meteor_runtime_config__: { autoupdate: { versions: { 'web.browser': { version: '3aed3a065eefc28c' } } } } }
  globalThis.document = { querySelector: () => ({ src }) }
  globalThis.module = { resolve: (id) => id }
  globalThis.fetch = async (url) => { asked.push(url); return new Response(script) }
  Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true })
  globalThis.__paySheetTest = { settings: { public: {} }, userId: () => null, user: () => null, call: async (name, args) => { sent.push(args.broke.file) } }
  // as JavaScriptCore writes them (macOS 26)
  const at = script.indexOf('one()') + 1
  globalThis.window.sbPage = { errors: [{ how: 'page', error: new Error(SECRET), stack: `\nCanvas@\nSBRoutes@https://app.slatebox.com/3aed.js:1:${at}\ndiv@unknown:0:0`, path: '/canvas/a1b2c3' },
    { how: 'part', error: new Error(SECRET), stack: `\nx@https://app.slatebox.com/other.js:1:${at}`, path: '/canvas/a1b2c3' }] }
  await import('../web/app/imports/api/client/page-errors.js?safari')
  await new Promise((resolve) => { setTimeout(resolve, 20) })
  assert.deepEqual([sent.sort(), asked], [['SBRoutes.jsx', 'other'], [src]])
  for (const name of ['window', 'document', 'module', 'fetch']) delete globalThis[name]
})

test('10,000 errors full of secrets: nothing of theirs leaves the page, and nothing named in one is asked for', async () => {
  let seed = 20261221
  const random = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648 }
  const pick = (list) => list[Math.floor(random() * list.length)]
  const secret = () => `zq${Math.floor(random() * 1e9).toString(36)}${pick(['', '-jones', '.salary', '@example.com', '/plan', ' layoffs'])}`
  const page = 'https://app.slatebox.com'
  const built = `${page}/3aed.js?meteor_js_resource=true`
  const held = ['/imports/ui/pages/Canvas.jsx', '/imports/ui/components/AgentStarters.jsx', '/enterprise/client/live/ListenButton.jsx']
  // rows as they stand in a stack, and as somebody's words can imitate them
  const place = () => {
    const word = secret()
    return pick([`${page}/canvas/${word}?p=${secret()}:1:1`, `/imports/${word}.js:1:1`, `/imports/ui/${word}.jsx:12:9`, `${page}/imports/${word}.mjs:3:4`, `${built}&k=${word}:1:9`, `${page}/${word}.js?meteor_js_resource=true:1:9`,
      `https://${word.replace(/[^a-z0-9]/g, '')}.example.com/x.js:1:1`, `file:///Users/${word}/a.js:1:1`, `${pick(held)}:1:1`, `${built}:1:${Math.floor(random() * 60)}`])
  }
  const row = () => pick([(at) => `    at ${secret()} (${at})`, (at) => `    at ${at}`, (at) => `${secret()}@${at}`, (at) => `@${at}`, (at) => at, () => secret()])(place())
  const words = () => pick([secret, row, () => `could not read ${place()}`, () => `${secret()}\n${row()}\n${row()}`, () => `Minified React error #${secret()}; ${row()}`, () => `Failed to fetch ${place()}`, () => ''])()
  class Theirs extends Error { get name() { return secret() } }
  const make = () => {
    const error = pick([() => new Error(words(), { cause: new Error(words()) }), () => new TypeError(words()), () => new Theirs(words()), () => Object.assign(new Error(words()), { name: secret() }),
      () => new DOMException(words(), secret()), () => ({ name: secret(), message: words(), stack: row() }), secret, () => null, () => new AggregateError([new Error(words())], words()),
      () => Object.defineProperty(new Error('x'), 'message', { get() { throw new Error(secret()) } })])()
    if (error && typeof error === 'object' && random() < 0.7) try { error.stack = pick([() => `${error.name}: ${error.message}\n${row()}\n${row()}`, () => Array.from({ length: 5 }, row).join('\n'), () => `${secret()}\n${error.message}\n${row()}`])() } catch { /* its own words cannot be read */ }
    return error
  }
  const sent = []
  const asked = []
  const text = 'meteorInstall({"imports":{"ui":{"Main.jsx":["react",function(r,e,m){one()}]}}})'
  globalThis.window = { location: { origin: page }, __meteor_runtime_config__: { autoupdate: { versions: { 'web.browser': { version: '3aed3a065eefc28c' } } } } }
  globalThis.document = { querySelector: () => ({ src: built }) }
  globalThis.module = { resolve: (id) => { if (held.includes(id)) return id; throw new Error('Cannot find module') } }
  globalThis.fetch = async (url) => { asked.push(url); return new Response(text) }
  Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true })
  globalThis.__paySheetTest = { settings: { public: {} }, userId: () => null, user: () => null, call: async (name, args) => { sent.push(args.broke) } }
  const { cleanBreak: check } = await import('../web/app/imports/api/common/page-errors.mjs')
  let made = 0
  // a page tells a few at most, so each batch of errors is a page of its own
  while (made < 10000) {
    const errors = Array.from({ length: 10 }, (_, i) => {
      const how = i === 0 ? 'page' : pick(['part', 'script', 'promise'])
      return { how, error: make(), stack: how === 'script' || how === 'promise' ? undefined : `\n${row()}\n    at Canvas (/imports/ui/pages/Canvas.jsx:1:1)`, path: `/canvas/${secret()}` }
    })
    made += errors.length
    globalThis.window.sbPage = { errors }
    await import(`../web/app/imports/api/client/page-errors.js?fuzz${made}`)
    if (made % 500 === 0) await new Promise((resolve) => { setTimeout(resolve, 5) })
  }
  await new Promise((resolve) => { setTimeout(resolve, 50) })
  assert.ok(sent.length > 2000, `it did send: ${sent.length}`)
  const files = new Set([OTHER, 'Main.jsx', ...held.map((id) => id.replace(/^\/(?:imports\/)?/, ''))])
  for (const report of sent) {
    assert.deepEqual(Object.keys(report), ['how', 'error', 'file', 'route', 'build'])
    assert.ok(NAMES.includes(report.error) || report.error === OTHER, report.error)
    assert.ok(files.has(report.file), report.file)
    assert.match(report.route, /^\/canvas\/:id(?:\/(?::id|plan))?$/)
    assert.doesNotMatch(JSON.stringify(report), /zq|example|jones|salary|layoffs/)
    assert.deepEqual(check(report), report)
  }
  assert.ok(new Set(sent.map((one) => one.file)).size >= 4, 'and it still finds the app\'s own files')
  assert.deepEqual([...new Set(asked)], [built], 'the page\'s own script and no other address')
  for (const name of ['window', 'document', 'module', 'fetch']) delete globalThis[name]
})

test('the message of an error never counts as a place in it', () => {
  const error = new Error('could not read /imports/ui/Main.jsx:1:1\n    at x (/imports/ui/App.jsx:1:1)')
  assert.match(error.stack, /Main\.jsx/)
  assert.doesNotMatch(placesOf(error), /Main\.jsx|App\.jsx/)
  assert.match(placesOf(error), /page-errors\.test/)
  assert.equal(placesOf({ stack: 'at x (/imports/ui/App.jsx:1:1)' }), '')
})

test('wired: the same method and limit as the connection reports, no word kept with Do Not Track, the last window written as it stops', () => {
  const wiring = read('server/metrics/connection.js')
  assert.match(wiring, /if \(report\?\.broke\) \{\n\s+if \(!privacySignalFromHeaders\(this\.connection\?\.httpHeaders\)\) pageErrors\.report\(report\.broke, this\.connection\)\n\s+\} else metrics\.report\(report\)/)
  assert.match(wiring, /const flush = \(\) => \{ metrics\.flush\(\); pageErrors\.flush\(\) \}\nMeteor\.setInterval\(flush, WINDOW_MS\)/)
  assert.match(wiring, /setTimeout\(\(\) => \{ flush\(\); resolve\(\) \}/)
  // it loads after the page, or at once when it breaks, never in the first load, and never from inside the tree: a banner
  // that broke beside it turned it off (review, 2026-12-21)
  const main = read('client/main.jsx')
  assert.match(main, /^const tellOfBreaks = \(\) => \{ import\('\.\.\/imports\/api\/client\/page-errors'\)\.catch/m)
  const started = main.slice(main.indexOf('\nMeteor.startup('))
  assert.match(started, /window\.setTimeout\(tellOfBreaks, 4000\)/)
  assert.match(started, /window\.sbPage\?\.stopped\(unreached\(error\)\)\n\s+tellOfBreaks\(\)/)
  assert.equal((main.slice(0, main.indexOf('\nconst tellOfBreaks')).match(/tellOfBreaks|page-errors/g) || []).length, 0, 'nothing in the tree asks for it')
  assert.doesNotMatch(main, /^import .*page-errors/m)
})
