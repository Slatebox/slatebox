// Meaningful badges in a real browser (feat/meaningful-badges): the AI course's slate in the live presenter's learn mode
// on the real engine in Chrome, its boards drawn as the player draws them, with the real check strip (CheckBar) docked
// over the stop and the real guest ask (GuestStartAsk). It saves pictures of:
//   01  a practice check after two wrong tries: "Not quite", the second hint (the stop that taught it) and Review
//   02  a badge check (a check group's question) after a failed attempt: its score, the attempts left, Start attempt 2
//   03  the same badge check in its cool-off: all attempts used, when the next one opens
//   04  the ask a guest sees just before their first badge check (drawn here on its own)
// The strip is given the state the hook gives it (useComponentTaking), from the same pure pieces (assessment.mjs);
// the server's grading and cool-off are proven in learn-meaningful-badges.test.mjs.
//
//   node scripts/learn-badges-browser.mjs     (SLATEBOX_SHOTS=<dir> for the pictures; ESBUILD=<bin>; SLATEBOX_CHROMIUM)
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { compileCourse, slateOperations } from '../web/app/imports/api/common/learn/course-compile.mjs'

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..')
const APP = join(REPO, 'web/app')
const OUT = process.env.SLATEBOX_SHOTS || join(tmpdir(), 'learn-badges')
mkdirSync(OUT, { recursive: true })
const WORK = join(OUT, '.harness')
mkdirSync(WORK, { recursive: true })

const AI = LIBRARY_COURSES.find((e) => e.slug === 'ai-2010-2026')
const compiled = compileCourse(AI.script, { path: AI.steps })
const draw = (slate) => {
  let doc = { options: { name: slate.title, description: '' }, nodes: [] }
  const ops = slateOperations(slate)
  for (let i = 0; i < ops.length; i += 50) doc = applyPlanToJSON(doc, { message: 'badges', operations: ops.slice(i, i + 50) }, { userMessage: 'badges', requireMatches: true }).slate
  if (slate.background) doc.options = { ...doc.options, containerStyle: { ...(doc.options.containerStyle || {}), backgroundColor: slate.background } }
  return doc
}
writeFileSync(join(WORK, 'course.json'), JSON.stringify({
  root: compiled.tour.steps[0].slate, tour: compiled.tour, script: AI.script,
  slates: Object.fromEntries(compiled.slates.map((s) => [s.key, draw(s)])),
  boards: Object.fromEntries(compiled.slates.map((s) => [s.key, s.boards])),
}))

const ui = (path) => JSON.stringify(join(APP, 'imports', path))
writeFileSync(join(WORK, 'entry.jsx'), `
import React from 'react'
import { createRoot } from 'react-dom/client'
import { Slatebox } from 'slateboxjs'
import * as model from 'slateboxjs/workshops/model'
import 'slateboxjs/workshops/behaviour'
import { mountPresentation } from ${ui('ui/components/presentations/liveDeckStack.mjs')}
import CheckBar from ${ui('ui/components/learn/CheckBar.jsx')}
import GuestStartAsk from ${ui('ui/components/learn/GuestStartAsk.jsx')}
import { checkStageView } from ${ui('api/common/learn/check-taking.mjs')}
import { eraPalette } from ${ui('api/common/learn/course-play.mjs')}
import { practiceHint, hintShape, teachingStep } from ${ui('api/common/learn/assessment.mjs')}
import { courseSignInPath } from ${ui('api/common/learn/course-start.mjs')}
import { courseSignupPath } from ${ui('api/common/learn/course-play.mjs')}

const STRIP = 72
let root = null
const strip = (props) => { root ||= createRoot(document.getElementById('chrome')); root.render(<CheckBar docked top={0} keys={false} {...props} />) }
const noop = () => {}

window.badges = {
  async mount() {
    const data = await (await fetch('course.json')).json()
    window.data = data
    const host = document.getElementById('host')
    window.player = await mountPresentation({
      host, Slatebox, deck: data.tour, slateJSON: structuredClone(data.slates[data.root]), slateKey: data.root, mode: 'learn', name: 'AI 2010-2026',
      loadSlate: async (key) => structuredClone(data.slates[key]),
      learn: {
        boards: () => Object.values(data.boards).flat(), attach: model.attachWorkshop, kitFor: () => null,
        onAnswer: () => false, isMet: () => true, onExplore: noop, paletteOf: (step) => eraPalette(data.script, step), topFor: () => STRIP,
      },
    })
    window.player.setTop?.(0)
  },
  async go(stopId) {
    const i = window.data.tour.steps.findIndex((s) => s.id === stopId)
    await window.player.goTo(i, { instant: true })
    return i
  },
  board(id) { return Object.values(window.data.boards).flat().find((b) => b.id === id) },
  // the learner's chips on a board, ringed or not, as the player draws them
  place(id, placements, perQuestion = null) {
    const b = this.board(id)
    window.player.board?.(id)?.update(checkStageView(b.model, { placements, perQuestion }))
  },
  practice(id) {
    const b = this.board(id)
    const q = b.model.quiz.questions[0]
    const wrongLane = q.lanes[q.lanes.length - 1]
    this.place(id, [{ cardId: q.cards[0], laneId: wrongLane, index: 0 }])
    const found = teachingStep(window.data.script.steps, b.stepId)
    const tip = practiceHint({ wrongs: 2, hint: null, shape: hintShape({ shape: 'placements', type: 'single' }), teaching: found && { stopId: found.stepId, title: found.title } })
    const step = window.data.tour.steps.find((s) => s.id === b.stepId)
    strip({
      palette: eraPalette(window.data.script, step),
      check: {
        taking: true, index: 0, count: 1, qid: q.qid, answered: 1, busy: false, said: '', left: [], done: true, board: b.model, group: null, practice: false,
        attempt: { state: 'submitted', score: 0, max: 1, scoreText: '0 of 1', correct: false, perQuestion: [{ qid: q.qid, correct: false, sentence: 'Question 1: not quite.' }], placements: [] },
        wrong: { text: 'Not quite. Try another column.', n: 2 }, retry: true, once: false, tip, review: noop, submit: noop, again: noop, turn: noop,
      },
    })
  },
  assessment(id, view) {
    const b = this.board(id)
    const q = b.model.quiz.questions[0]
    this.place(id, [{ cardId: q.cards[0], laneId: q.lanes[0], index: 0 }])
    const step = window.data.tour.steps.find((s) => s.id === b.stepId)
    strip({
      palette: eraPalette(window.data.script, step),
      check: {
        taking: true, index: 0, count: 1, qid: q.qid, answered: 1, busy: false, said: '', left: [], done: true, board: b.model, group: b.group, practice: false,
        attempt: { state: 'submitted', correct: false, placements: [], perQuestion: [], group: { checkStepId: b.checkStepId, answered: 4, of: 4, complete: true, score: 1.5, max: 4, percent: 38, passed: false } },
        wrong: null, retry: true, once: false, tip: null, review: null, assessment: view, nextAttempt: noop, submit: noop, again: noop, turn: noop,
      },
    })
  },
  guest() {
    root?.unmount(); root = null
    document.getElementById('host').style.display = 'none'
    createRoot(document.getElementById('chrome')).render(<GuestStartAsk title="AI 2010-2026" signInTo={courseSignInPath('ai-2010-2026')} createTo={courseSignupPath('ai-2010-2026')} onGuest={noop} bg="#15110e" ink="#f5efe6" />)
  },
}
window.harnessReady = true
`)
writeFileSync(join(WORK, 'index.html'), '<!doctype html><html><head><meta charset="utf-8"><title>Meaningful badges</title><link rel="icon" href="data:,"><style>html,body{margin:0;height:100%;background:#111;font-family:Inter,system-ui,sans-serif}#host{position:fixed;inset:0;overflow:hidden}#chrome{position:fixed;inset:0;pointer-events:none}#chrome>*{pointer-events:auto}</style></head><body><div id="host"></div><div id="chrome"></div><script type="module" src="entry.js"></script></body></html>')
const engineDir = realpathSync(join(APP, 'node_modules/slateboxjs'))
const esbuild = process.env.ESBUILD || [join(REPO, 'node_modules/.bin/esbuild'), join(engineDir, 'node_modules/.bin/esbuild')].find((p) => existsSync(p))
const bundleArgs = ['entry.jsx', '--bundle', '--format=esm', '--outfile=entry.js', '--log-level=warning', '--jsx=automatic', '--loader:.js=jsx', '--define:process.env.NODE_ENV="production"']
const env = { ...process.env, NODE_PATH: join(APP, 'node_modules') }
if (esbuild) execFileSync(esbuild, bundleArgs, { cwd: WORK, env, stdio: 'inherit' })
else execFileSync('npx', ['--yes', 'esbuild', ...bundleArgs], { cwd: WORK, env, stdio: 'inherit' })

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' }
const server = createServer((req, res) => {
  const path = join(WORK, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '') || 'index.html')
  if (!path.startsWith(WORK) || !existsSync(path)) { res.writeHead(404); res.end(); return }
  res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream' })
  res.end(readFileSync(path))
}).listen(0, '127.0.0.1')
await new Promise((r) => server.once('listening', r))
const origin = `http://127.0.0.1:${server.address().port}`

const launch = process.env.SLATEBOX_CHROMIUM ? { executablePath: process.env.SLATEBOX_CHROMIUM } : { channel: 'chrome' }
const browser = await chromium.launch(launch)
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage()
await page.addInitScript(() => { console.log = () => {}; console.debug = () => {}; console.info = () => {} })
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const shot = (name) => page.screenshot({ path: join(OUT, `${name}.png`) })
try {
  await page.goto(`${origin}/index.html`)
  await page.waitForFunction(() => window.harnessReady)
  await page.evaluate(() => window.badges.mount())
  await page.evaluate(() => window.badges.go('q-check-transformer'))
  await sleep(500)
  await page.evaluate(() => window.badges.practice('q-check-transformer__board'))
  await sleep(500)
  await shot('01-practice-check-hint-and-review')
  const now = Date.now()
  await page.evaluate(() => window.badges.go('c-check-era-1~q2'))
  await sleep(500)
  await page.evaluate((v) => window.badges.assessment('c-check-era-1-q2__board', v), { passed: false, used: 1, of: 3, left: 2, locked: false, retryAt: null, passMark: 75, coolOffHours: 24, attempt: 2 })
  await sleep(400)
  await shot('02-badge-check-failed-attempts-left')
  await page.evaluate((v) => window.badges.assessment('c-check-era-1-q2__board', v), { passed: false, used: 3, of: 3, left: 0, locked: true, retryAt: new Date(now + 23 * 3_600_000 + 20 * 60_000).toISOString(), passMark: 75, coolOffHours: 24, attempt: 4 })
  await sleep(400)
  await shot('03-badge-check-cool-off')
  await page.evaluate(() => window.badges.guest())
  await sleep(400)
  await shot('04-guest-sign-in-ask')
  if (errors.length) console.error('page errors:', errors.join('\n'))
  console.log(JSON.stringify({ shots: OUT, errors: errors.length }))
} finally {
  await browser.close()
  server.close()
}
