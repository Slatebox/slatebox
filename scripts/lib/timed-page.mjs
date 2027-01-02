// A published presentation as a visitor's page has it (PresentPublishedSlate.jsx, all of the app's own modules in one bundle with its
// chunks), served on this machine and opened in Chromium. Only Meteor is stood in for. For the checks of one that plays by a
// timetable (timed-player.test.mjs), and of one that does not.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { findEsbuild } from './esbuild.mjs'
import { closeAll, workFolder } from './work-folder.mjs'

const REPO = fileURLToPath(new URL('../../', import.meta.url)), APP = join(REPO, 'web/app'), UI = join(APP, 'imports/ui')
// (Meteor takes this file as it lies there; esbuild goes by what the package exports)
const STYLIS = [APP, REPO].map((at) => join(at, 'node_modules/stylis/dist/umd/stylis.js')).find(existsSync) ?? 'stylis'
let chromium = null
try { ({ chromium } = createRequire(import.meta.url)('playwright')) } catch { /* said below */ }
const esbuild = findEsbuild()
export const missing = !chromium ? 'playwright is not installed' : !esbuild ? 'esbuild is not installed' : false

const note = (id, text, x, y, backgroundColor, more = {}) => ({ options: { id, text, xPos: x, yPos: y, width: 260, height: 140, shape: 'rectangle', vectorPath: 'rectangle', backgroundColor, foregroundColor: '#1f2a24', borderWidth: 0, fontSize: 30, fontFamily: 'Arial', ...more }, relationships: { associations: [] } })
const line = (from, to) => ({ id: `${from}-${to}`, parentId: from, childId: to, lineColor: '#5b6470', lineWidth: 6, lineOpacity: 1 })
/** A small slate in two groups, and a presentation of it: flat, closer, up into 3D, on in 3D, back, and all of it but one note. */
/** reach: so many notes more; deep: the first flight goes from all of them to one, far closer than what was drawn. */
export function rowOf({ timetable = true, reach = 0, deep = false } = {}) {
  const nodes = [note('sun', 'Sun', 0, 0, '#f6c445'), note('panel', 'Panel', 420, 0, '#7fb0d8'), note('battery', 'Battery', 420, 260, '#8fcf9a'), note('lamp', 'Lamp', 0, 260, '#f2996e'),
    note('plan', 'The plan', 1500, 0, '#cbb6ea'), note('monday', 'Monday', 1500, 300, '#f4f1e8'), note('friday', 'Friday', 1900, 300, '#f4f1e8'), note('done', 'Done', 1900, 0, '#e2736b')]
  const link = (from, ...to) => { nodes.find(({ options }) => options.id === from).relationships.associations = to.map((one) => line(from, one)) }
  link('sun', 'panel'); link('panel', 'battery'); link('battery', 'lamp'); link('plan', 'monday', 'done'); link('monday', 'friday')
  for (let i = 0; i < reach; i += 1) nodes.push(note(`more${i}`, `More ${i}`, (i % 12) * 320, 900 + Math.floor(i / 12) * 200, ['#dfe7e2', '#e9dfd0', '#d9dff0'][i % 3]))
  const left = ['sun', 'panel', 'battery', 'lamp'], right = ['plan', 'monday', 'friday', 'done']
  const viewpoints = [{ sid: 'all', nodeIds: [...left, ...right, ...(deep ? [`more${reach - 1}`] : [])], narrative: 'All of it' }, { sid: 'near', nodeIds: deep ? ['sun'] : left, narrative: 'The power' }, { sid: 'up', nodeIds: left, narrative: 'It stands up', lift: { tilt: 48, turn: 24 } },
    { sid: 'on', nodeIds: right, narrative: 'The plan', lift: { tilt: 40, turn: -28, look: 'night' } }, { sid: 'flat', nodeIds: right, narrative: 'Flat again' }, { sid: 'end', nodeIds: [...left, 'plan', 'monday', 'friday'], hide: ['done'], narrative: 'The end' }].map((step) => ({ duration: 3000, ...step }))
  return { _id: 'p', name: 'The lamp', isPublic: true, showNarrative: true, background: '#f5efe2', presentationData: null, svg: '', viewpoints, slateJSON: JSON.stringify({ options: { id: 's', name: 'The lamp', containerStyle: { backgroundColor: '#f5efe2' } }, nodes }), ...(timetable && { timetable: TABLE }) }
}
export const TABLE = Object.freeze({
  v: 1, seconds: 13,
  steps: [{ step: 'all', from: 0, to: 0 }, { step: 'near', from: 1, to: 2, drift: [0, 0, 0.03] }, { step: 'up', from: 3, to: 4.6, drift: [3, 1, 0.02] }, { step: 'on', from: 6, to: 7.5, feel: 'swoop', drift: [-2, 0, 0.02] }, { step: 'flat', from: 8.5, to: 9.6 }, { step: 'end', from: 10.2, to: 11.2 }],
  scenes: [{ at: 0, title: 'The lamp', text: 'A slate about a lamp', go: { to: 'new', title: 'Start one', say: 'Draw how a solar lamp works' } }, { at: 3, title: 'It stands up', text: 'A diagram you can walk around', go: { to: 'slate', title: 'Open the slate' } }, { at: 8.5, title: 'The plan', text: 'A plan with days' }],
  captions: [{ at: 0.2, to: 2.8, text: 'This is one slate.' }, { at: 3.2, to: 7.8, text: 'So is this.' }, { at: 8.6, to: 12.6, text: 'And it is flat again.' }],
  hands: [{ title: 'Mara', color: '#e5452f' }], cues: [{ kind: 'hand', at: 1, hand: 0, path: [[1, 0, 0], [2, 100, 100]] }],
  music: { score: 'first-light', parts: [['bed', 0, 13, 0], ['beat', 2.5, 7.5, 0], ['dusk-bed', 7.5, 10, -2]] }, hits: [['bloom', 4.4, 0], ['bell', 10, -10, 84]],
})

/** The same slate, and how it was made: pointers with names, typing, a drag, a dot, Keep, a chip, a sentence to the agent, notes that come, lights, and a note to type in at the end. words: when those of the step in 3D are read. */
export function madeRow({ words = [4.6, 7] } = {}) {
  const row = rowOf(), slate = JSON.parse(row.slateJSON), left = ['sun', 'panel', 'battery', 'lamp'], right = ['plan', 'monday', 'friday', 'done'], late = ['chip', 'yours']
  slate.nodes.push(note('chip', 'Here', 760, 440, '#2fa36b', { width: 90, height: 90, fontSize: 24 }), note('yours', 'Your idea', 760, 0, '#ffd95e', { width: 340, height: 300, fontSize: 40 }), note('says', 'It stands up', 0, -160, 'transparent', { width: 420, height: 80, fontSize: 40, foregroundColor: '#5b2408' }))
  const steps = [{ sid: 'all', nodeIds: [...left, ...right], hide: late }, { sid: 'made', nodeIds: left, hide: ['yours', 'says'] }, { sid: 'up', nodeIds: right, own: ['says'], hide: late, lift: { tilt: 48, turn: 24 } }, { sid: 'end', nodeIds: ['yours', 'panel'], hide: ['says'] }].map((step) => ({ duration: 3000, narrative: '', ...step }))
  const timetable = {
    v: 1, seconds: 10, still: 'The pointers replay how this slate was made.', end: { note: 'yours', title: 'Start a slate', text: 'Your idea' },
    steps: [{ step: 'all', from: 0, to: 0 }, { step: 'made', from: 1, to: 1.6 }, { step: 'up', from: 4, to: 5, drift: [2, 0, 0.01], words, tall: { lift: { turn: -40 }, hold: ['plan', 'monday'] } }, { step: 'end', from: 7.4, to: 8.4 }],
    scenes: [{ at: 0, title: 'The lamp', text: 'A slate about a lamp', go: { to: 'slate', title: 'Open the slate' } }, { at: 4, title: 'It stands up' }],
    hands: [{ title: 'Mara', color: '#e5452f' }, { title: 'Agent', color: '#12805a', agent: true }],
    cues: [{ kind: 'hand', at: 0.1, hand: 0, path: [[0.1, 300, 200], [1.8, 60, 330], [3.6, 200, 60]] }, { kind: 'hand', at: 4.4, hand: 1, path: [[4.4, 1500, 100, 20], [7, 1900, 380, 20]] }, { kind: 'press', at: 1.8, hand: 0 },
      { kind: 'type', at: 1.8, to: 2.6, note: 'lamp' }, { kind: 'arrive', at: 2, notes: ['panel'] }, { kind: 'drag', at: 2.2, to: 3, note: 'sun', by: [0, -160], hand: 1 }, { kind: 'dot', at: 2.8, note: 'panel', hand: 0 }, { kind: 'keep', at: 3.2, note: 'battery' }, { kind: 'chip', at: 2.4, to: 3.4, note: 'chip', hand: 0 },
      { kind: 'arrive', at: 5.4, notes: ['monday'], how: 'stand' }, { kind: 'type', at: 5.2, to: 6.2, note: 'plan' }, { kind: 'drag', at: 5.4, to: 6.4, note: 'friday', by: [0, -260], hand: 0 }, { kind: 'glow', at: 5, to: 7.2, place: [1700, 200, 80], r: 200, strength: 1.2 }, { kind: 'beam', at: 5, to: 7.2, place: [1700, 200, 80], turn: [[5, 0], [7.2, 200]], long: 900, wide: 160, strength: 1 }],
    hits: [['type', 1.8, -6], ['wood', 3.4, 0], ['air', 4, -9], ['pencil', 5.2, 0], ['fall', 7, -3]],
  }
  return { ...row, viewpoints: steps, slateJSON: JSON.stringify(slate), timetable }
}

const ENTRY = `
import React from 'react'
import { createRoot } from 'react-dom/client'
import '${UI}/common/main.css'
import { createTheme, ThemeProvider } from '@mui/material/styles'
import { BrowserRouter } from '${UI}/router.browser.js'
import PresentPublishedSlate from '${UI}/components/PresentPublishedSlate.jsx'
import { playableDeck } from '${UI}/components/presentations/presentationBake.mjs'

// what the sound card is given, and what it says it plays
window.sounds = []
const Real = window.AudioContext
if (Real) window.AudioContext = class extends Real {
  constructor(...given) { super(...given); window.card = this }
  createBufferSource() {
    const source = super.createBufferSource(), start = source.start.bind(source), stop = source.stop.bind(source), its = { stopped: false }
    source.start = (when, offset = 0) => { window.sounds.push(Object.assign(its, { when, offset, loop: source.loop })); start(when, offset) }
    source.stop = () => { its.stopped = true; stop() }
    return source
  }
}
let root = null
// (what a test asks of a page counts as a press to the browser)
let pressed = false
Object.defineProperty(navigator, 'userActivation', { get: () => ({ hasBeenActive: pressed, isActive: pressed }) })
window.open3 = ({ row, opensSlate = true, came = false, props = {} }) => {
  pressed = came
  window.sounds.length = 0
  const answer = { presentation: { ...row, deck: row.deck ?? playableDeck({ viewpoints: row.viewpoints, slateJSON: row.slateJSON }) }, ...(row.timetable && { opensSlate }) }
  if (props.withEnd) props.ending = () => React.createElement('span', { id: 'its-end' }, 'More like it')
  root?.unmount(); root = createRoot(document.getElementById('page'))
  root.render(React.createElement(ThemeProvider, { theme: createTheme({ palette: { mode: 'dark' } }) }, React.createElement(BrowserRouter, null, React.createElement(PresentPublishedSlate, { slateShareId: 'share', load: async () => answer, ...props }))))
}
/** As a slate's own link opens it: the page asks the server (window.called: what for). sound: what the slate's own sound is. */
window.openLink = ({ row, opensSlate = true, sound = null }) => {
  window.called = []
  const answer = { presentation: { ...row, deck: row.deck ?? playableDeck({ viewpoints: row.viewpoints, slateJSON: row.slateJSON }) }, ...(row.timetable && { opensSlate }) }
  window.Meteor.callAsync = async (name) => { window.called.push(name); return name === 'presentations.forPlayer' ? answer : name === 'presentations.getSound' ? sound : null }
  root?.unmount(); root = createRoot(document.getElementById('page'))
  root.render(React.createElement(ThemeProvider, { theme: createTheme({ palette: { mode: 'dark' } }) }, React.createElement(BrowserRouter, null, React.createElement(PresentPublishedSlate, { slateShareId: 'share' }))))
}
window.close3 = () => { root?.unmount(); root = null }
/** The second on screen, as the time's own line has it. */
window.second = () => Number(document.querySelector('.sbt-time')?.style.getPropertyValue('--sbt-at')) * Number(document.querySelector('.sbt-time')?.max)
window.isReady = true
`
const PAGE = (styles) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="icon" href="data:,">${styles.map((name) => `<link rel="stylesheet" href="/${name}">`).join('')}<style>html,body{margin:0;height:100%;background:#19241e}#presentMain{position:fixed;inset:0;overflow:clip}</style>
<script>window.Meteor = { settings: { public: { env: 'cloud', solids: { on: true }, baseUrl: '/' } }, userId: () => null, user: () => null, callAsync: async () => null, status: () => ({ connected: true }), startup() {}, subscribe: () => ({ ready: () => true }) }</script></head>
<body><div id="presentMain"><div id="page" style="display:contents"></div></div><script type="module" src="/entry.js"></script></body></html>`
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' }

/** entry: the page's own module, where it shows something else. faces: with the app's own typefaces, for a test that compares pictures. */
/** → { page(options): a tab with window.open3, asked: every path the page fetched, errors, origin, browser, close() }. launch: more for Chromium. paths: where more of what the app asks for by a name of its own lies (as a tsconfig has them). */
export async function openTimedPage({ launch = {}, entry = ENTRY, faces = false, paths = null } = {}) {
  const { work, remove } = workFolder('timed-page-')
  writeFileSync(join(work, 'entry.jsx'), entry)
  writeFileSync(join(work, 'meteor.mjs'), 'export const Meteor = globalThis.Meteor\n')
  writeFileSync(join(work, 'random.mjs'), 'export const Random = { id: () => crypto.randomUUID() }\n')
  writeFileSync(join(work, 'accounts.mjs'), 'export const Accounts = { _storedLoginToken: () => null }\n')
  writeFileSync(join(work, 'tracker.mjs'), 'export const useTracker = (read) => read()\nexport const Tracker = { autorun: (run) => { const computation = { stop() {} }; run(computation); return computation } }\n')
  if (paths) writeFileSync(join(work, 'paths.json'), JSON.stringify({ compilerOptions: { paths } }))
  execFileSync(esbuild, ['entry.jsx', ...(paths ? ['--tsconfig=paths.json'] : []), '--bundle', '--splitting', '--format=esm', '--outdir=.', '--log-level=error', '--chunk-names=[name]-[hash]', '--loader:.js=jsx', '--loader:.svg=dataurl', '--loader:.png=dataurl', '--external:node:*', '--external:module', '--alias:meteor/meteor=./meteor.mjs', '--alias:meteor/random=./random.mjs', '--alias:meteor/accounts-base=./accounts.mjs', '--alias:meteor/react-meteor-data=./tracker.mjs', '--alias:meteor/tracker=./tracker.mjs', `--alias:stylis/dist/umd/stylis.js=${STYLIS}`, '--define:process.env.NODE_ENV="production"'],
    { cwd: work, stdio: 'inherit', env: { ...process.env, NODE_PATH: [join(APP, 'node_modules'), join(REPO, 'node_modules')].join(':') } })
  const asked = [], styles = [...(faces ? ['fonts/fonts.css'] : []), ...readdirSync(work).filter((name) => name.endsWith('.css'))]
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname)
    asked.push(path)
    if (path === '/') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(PAGE(styles)); return }
    // (3D's worker and its kernel are the committed ones, at the page's own addresses)
    const root = path.startsWith('/solid/') || (faces && path.startsWith('/fonts/')) ? join(APP, 'public') : work, file = join(root, path)
    if (!file.startsWith(root) || !existsSync(file)) { res.writeHead(404); res.end(); return }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' })
    res.end(readFileSync(file))
  }).listen(0, '127.0.0.1')
  await new Promise((done) => server.once('listening', done))
  const browser = await chromium.launch({ ...launch, args: ['--ignore-gpu-blocklist', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : []), '--autoplay-policy=user-gesture-required', ...(launch.args ?? [])] }), errors = [], origin = `http://127.0.0.1:${server.address().port}/`
  return {
    asked, errors, origin, browser, work,
    async page({ context = null, before = null, ...options } = {}) {
      const tab = await (context ?? await browser.newContext({ viewport: { width: 1440, height: 810 }, ...options })).newPage()
      tab.on('pageerror', (error) => errors.push(String(error)))
      tab.on('console', (message) => { if (message.type() === 'error' || /3D|lift|timetable/i.test(message.text())) errors.push(message.text()) })
      if (before) await before(tab)
      await tab.goto(origin)
      await tab.waitForFunction(() => window.isReady)
      return tab
    },
    close: () => closeAll({ browser, server, remove }),
  }
}
