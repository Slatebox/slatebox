#!/usr/bin/env node
// Which slateboxjs this checkout tests against (MIT, dev support). Prints where root
// node_modules/slateboxjs and web/app/node_modules/slateboxjs really point and each build's stamp
// (dist/BUILD.json: commit, dirty). Exit 1 when the app's engine is missing, when the two are different
// builds, or when the app's engine was built from a dirty tree; `npm run engine:link -- <engineDir>`
// points both at one build. Suites still run one engine with a split (scripts/one-engine.mjs resolves
// every slateboxjs import from web/app), so a split here is a warning about root-only tools.
//   npm run doctor
import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

/** One link → { link, real, build } (real null when it is missing or dangling). */
export function engineAt(link) {
  let real = null
  try {
    real = realpathSync(link)
  } catch {}
  let build = null
  if (real && existsSync(join(real, 'dist/BUILD.json'))) {
    try {
      build = JSON.parse(readFileSync(join(real, 'dist/BUILD.json'), 'utf8'))
    } catch {}
  }
  return { link, real, build }
}

/** → { lines, problems } for the two engine links of a checkout. */
export function diagnose(base = root) {
  const app = engineAt(join(base, 'web/app/node_modules/slateboxjs'))
  const top = engineAt(join(base, 'node_modules/slateboxjs'))
  const stamp = ({ real, build }) => (!real ? 'MISSING' : build ? `${build.version} ${String(build.commit).slice(0, 8)}${build.dirty ? ' DIRTY' : ''} (${build.branch || 'no branch'}, ${build.builtAt || '?'})` : 'no dist/BUILD.json')
  const lines = [`web/app (bundled, used by tests): ${app.real || app.link}\n  ${stamp(app)}`, `root:                            ${top.real || top.link}\n  ${stamp(top)}`]
  const problems = []
  if (!app.real) problems.push('the app has no slateboxjs: run `npm run engine:link -- <engineDir>`')
  else if (app.build?.dirty) problems.push('the app\'s engine was built from a dirty tree: rebuild it from a clean commit')
  if (app.real && top.real && app.real !== top.real && app.build?.commit !== top.build?.commit)
    problems.push('two slateboxjs builds: run `npm run engine:link -- <engineDir>` so root tools see the same engine')
  return { lines, problems, app, top }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { lines, problems } = diagnose()
  console.log(lines.join('\n'))
  for (const problem of problems) console.log(`! ${problem}`)
  if (!problems.length) console.log('one engine: ok')
  process.exitCode = problems.length ? 1 : 0
}
