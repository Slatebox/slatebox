// What the app's browser bundle weighs as Meteor builds it: the engine's ceilings
// (slateboxjs `check:budget`) measure the engine's own files, but Meteor loads the engine's .cjs
// builds through its stub files and minifies them again into its own bundle, so only a real
// `meteor build` says what a person downloads.
//
//   node scripts/check-client-bundle.mjs [--out DIR] [--record]
//
// Builds web/app into DIR (a new temporary folder by default), then measures, gzip -9:
// - eager: every script a page loads before any dynamic import (web.browser/*.js);
// - boards: the dynamic modules of slateboxjs/boards (the kits, the board layer, Dragology's use);
// - rules: the dynamic modules of slateboxjs/workshops/rules;
// - timed: what a presentation with a timetable fetches beside the presenter, its sound included, and no other page ever does.
// Each is compared with scripts/client-bundle-baseline.json; the check fails when eager grows by
// more than `allowance.eager` bytes over the baseline, or a board chunk is found in the eager scripts.
// The eager scripts are also what a public route (the library, a course, sign in) downloads before its own page
// (public routes, 2026-12-11): measured brotli too (`eagerBr`, what Cloudflare serves), they must hold no canvas and no
// engine. The engine's main entry and the canvas page are dynamic modules, or the check fails.
// The page itself (client/main.html: the splash and the card of a page that broke, written into every page before any script)
// has a limit of its own (`html`, its source gzipped): what must work before the app is there, and nothing more.
// --record writes the measurement as the new baseline (after a reviewed, intended change).
import { execFileSync } from 'node:child_process'
import { existsSync, lstatSync, mkdtempSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { brotliCompressSync, constants as zlib, gzipSync } from 'node:zlib'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const app = join(root, 'web/app')
const baselinePath = join(root, 'scripts/client-bundle-baseline.json')
const args = process.argv.slice(2)
const record = args.includes('--record')
const outAt = args.indexOf('--out')
const out = outAt >= 0 ? resolve(args[outAt + 1]) : mkdtempSync(join(tmpdir(), 'slatebox-client-bundle-'))

if (!existsSync(join(out, 'bundle/programs/web.browser')) || args.includes('--rebuild')) {
  console.log(`meteor build → ${out}`)
  execFileSync('meteor', ['build', out, '--directory'], { cwd: app, stdio: 'inherit' })
}
const browser = join(out, 'bundle/programs/web.browser')
const gz = file => gzipSync(readFileSync(file), { level: 9 }).length
const br = file => brotliCompressSync(readFileSync(file), { params: { [zlib.BROTLI_PARAM_QUALITY]: 11 } }).length
const walk = dir => readdirSync(dir).flatMap(name => {
  const path = join(dir, name)
  return statSync(path).isDirectory() ? walk(path) : [path]
})

const eagerFiles = readdirSync(browser).filter(name => name.endsWith('.js')).map(name => join(browser, name))
const dynamicFiles = existsSync(join(browser, 'dynamic')) ? walk(join(browser, 'dynamic')).filter(path => /\.[cm]?js$/.test(path)) : []
// The engine's entries as the bundle holds them: .cjs from a linked checkout's older builds, .mjs from the packed engine
// the ship installs (4.x: dist/boards.mjs, dist/workshop-rules.mjs). Either counts; a check for .cjs alone found no
// boards in the ship's own image (wave3-1211 bundle gate) though they were there, dynamic.
const engineFile = (path, entry) => [`${entry}.cjs`, `${entry}.mjs`].some(name => relative(browser, path).includes(`node_modules/slateboxjs/dist/${name}`))
const sum = files => files.reduce((total, file) => total + gz(file), 0)
const now = {
  eager: sum(eagerFiles),
  boards: sum(dynamicFiles.filter(path => engineFile(path, 'boards'))),
  rules: sum(dynamicFiles.filter(path => engineFile(path, 'workshop-rules'))),
  timed: sum(dynamicFiles.filter(path => /imports\/(ui\/components\/presentations\/(timed\/|sound\/(score|voices)\.)|api\/common\/presentation-timetable\.)/.test(relative(browser, path)))),
}
// A board's kit or rules in the eager scripts: a plain slate would download them.
const eagerText = eagerFiles.map(file => readFileSync(file, 'utf8')).join('\n')
const leaked = ['launchPlanKit', 'pipelineKit', 'budgetKit', 'registerWorkshopRules(budgetRules'].filter(marker => eagerText.includes(marker))
// The canvas, the start page's question and the engine's main entry load with import() (client/canvas-prefetch.js
// fetches them at start where a slate opens): each must be a dynamic module, so no public page downloads it first.
const dynamicNames = new Set(existsSync(join(browser, 'dynamic')) ? walk(join(browser, 'dynamic')).map(path => relative(join(browser, 'dynamic'), path)) : [])
const mustBeDynamic = ['imports/ui/pages/Canvas.jsx', 'imports/ui/pages/MySlates.jsx', 'imports/ui/components/CanvasToolbar.jsx', 'imports/ui/pages/FirstSlate.jsx', 'imports/ui/components/presentations/timed/TimedPlayer.jsx', 'node_modules/slateboxjs/dist/slateboxjs.mjs']
const eagerPublic = mustBeDynamic.filter(name => !dynamicNames.has(name))
const eagerBr = eagerFiles.reduce((total, file) => total + br(file), 0)
// The dynamic modules' versions (a sha1 per module, 2,358 of them, 47 KB brotli on 2026-12-16) arrive with the first
// import, from the server (web/app/packages/dynamic-import, the app's copy of Meteor's): none may be written into the
// eager scripts again, as Meteor's own package does.
const eagerHashes = (eagerText.match(/"[0-9a-f]{40}"/g) || []).length

// What /draw's first page fetches ahead of Edit (web/app/server/first-load/slate-code.mjs): the server reads the module
// lists out of the app's own script, so a Meteor that writes it another way is caught here, not by a slower Edit.
const { slateCodeOf } = await import('../web/app/server/first-load/slate-code.mjs')
const { DRAW_CHUNKS } = await import('../web/app/imports/api/common/slate-chunks.mjs')
const ahead = await slateCodeOf({ dir: browser, manifest: JSON.parse(readFileSync(join(browser, 'program.json'), 'utf8')).manifest }, DRAW_CHUNKS)
  .then(async ({ count, body }) => ({ count, gzip: gzipSync(body).length, missing: [...mustBeDynamic.filter(name => !/MySlates|TimedPlayer/.test(name)), 'imports/ui/pages/DrawLink.jsx'].filter(name => !body.includes(JSON.stringify(readFileSync(join(browser, 'dynamic', name), 'utf8')))) }), error => ({ count: 0, missing: [error.message] }))

let stamp = null
try { stamp = JSON.parse(readFileSync(join(app, 'node_modules/slateboxjs/dist/BUILD.json'), 'utf8')) } catch { /* An engine built before stamps. */ }
const html = gz(join(app, 'client/main.html'))
const measured = { ...now, eagerBr, html, engine: stamp ? { version: stamp.version, commit: stamp.commit } : null }
// A local engine linked in (file-based iteration: node_modules/slateboxjs -> a checkout) brings its own
// node_modules, and with it a second react-dom that the shipped bundle never has (ship installs the engine
// from its packed tarball, which declares react and react-dom as peers). Say so, so the number is read right.
const engineDir = join(app, 'node_modules/slateboxjs')
const ownReactDom = (() => { try { return lstatSync(engineDir).isSymbolicLink() && existsSync(join(realpathSync(engineDir), 'node_modules/react-dom/package.json')) } catch { return false } })()
if (ownReactDom) {
  console.warn('⚠ slateboxjs is a linked checkout with its own node_modules/react-dom: this build carries a second react-dom (about 45 KB gzip) that the shipped bundle, made from the packed engine, does not.')
}
console.table([{ part: 'the page (client/main.html)', gzip: html }, { part: 'eager', gzip: now.eager, brotli: eagerBr }, { part: 'boards (dynamic)', gzip: now.boards }, { part: 'rules (dynamic)', gzip: now.rules }, { part: 'a timetable\'s player (dynamic)', gzip: now.timed }])

if (record) {
  const allowance = { eagerBr: 8000, ...(existsSync(baselinePath) ? JSON.parse(readFileSync(baselinePath, 'utf8')).allowance : { eager: 10200 }) }
  writeFileSync(baselinePath, JSON.stringify({ measured, allowance, recordedAt: new Date().toISOString() }, null, 2) + '\n')
  console.log(`Recorded ${relative(root, baselinePath)}.`)
  process.exit(leaked.length || eagerPublic.length ? 1 : 0)
}
if (!existsSync(baselinePath)) { console.error('No baseline: run with --record first.'); process.exit(1) }
const { measured: base, allowance } = JSON.parse(readFileSync(baselinePath, 'utf8'))
const problems = []
// What a public route downloads first, brotli, as Cloudflare serves it: a ratchet from the recorded figure (posture plan
// target 450,000 B; 542,317 B when recorded on 2026-12-11; 470,741 B with 2,000 B of room on 2026-12-15, when React
// Router's whole build left for a copy of what the app imports; 411,744 B on 2026-12-16, when the dynamic modules' versions
// left for the first import; 391,263 B on 2026-12-17, when the start page's plans, the LMS pages, the confirm dialog and the
// video guides left), never a quiet regrowth.
if (Number.isFinite(base.eagerBr) && eagerBr > base.eagerBr + (allowance.eagerBr ?? 0)) problems.push(`The eager bundle is ${eagerBr - base.eagerBr} B brotli over the baseline (allowed ${allowance.eagerBr ?? 0}).`)
if (now.eager > base.eager + allowance.eager) problems.push(`The eager bundle is ${now.eager - base.eager} B gzip over the baseline (allowed ${allowance.eager}).`)
if (!now.timed || now.timed > base.timed + allowance.timed) problems.push(`The player of a presentation with a timetable is ${now.timed} B gzip (${base.timed} recorded, allowed +${allowance.timed}).`)
if (html > base.html + allowance.html) problems.push(`client/main.html is ${html - base.html} B gzip over the baseline (allowed ${allowance.html}): every page carries it.`)
if (!now.boards) problems.push('No slateboxjs/boards module among the dynamic imports: the boards would be eager or missing.')
if (!now.rules) problems.push('No slateboxjs/workshops/rules module among the dynamic imports.')
if (leaked.length) problems.push(`Board code in the eager bundle: ${leaked.join(', ')}.`)
if (eagerHashes > 200) problems.push(`The eager bundle carries ${eagerHashes} sha1 strings: the dynamic modules' versions are back in the first download (web/app/packages/dynamic-import serves them on the first import).`)
if (!ahead.count || ahead.missing.length) problems.push(`The canvas's code ahead of Edit on /draw is not whole (${ahead.count} modules; not there: ${ahead.missing.join(', ')}).`)
if (eagerPublic.length) problems.push(`In the eager bundle, so every public page downloads it: ${eagerPublic.join(', ')}.`)
console.log(`eager ${eagerBr} B brotli (what a public route downloads before its page); ${eagerHashes} sha1 strings in it.`)
console.log(`ahead of Edit on /draw: ${ahead.count} modules, ${ahead.gzip} B gzip.`)
console.log(`eager ${now.eager - base.eager >= 0 ? '+' : ''}${now.eager - base.eager} B gzip over the baseline (allowed +${allowance.eager}).`)
if (problems.length) { for (const problem of problems) console.error('✗ ' + problem); process.exit(1) }
console.log('✓ The app\'s eager bundle is within its allowance, and the boards and their rules load on demand.')
