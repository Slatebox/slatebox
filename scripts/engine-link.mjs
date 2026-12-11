#!/usr/bin/env node
// Points this checkout's two slateboxjs links at one engine build (MIT, dev support):
//   npm run engine:link -- <engineDir>
// <engineDir> is an engine checkout or package with dist/ (and dist/BUILD.json). Replaces only
// node_modules/slateboxjs and web/app/node_modules/slateboxjs, and only when that node_modules
// directory belongs to this checkout: a node_modules linked from another worktree is left alone
// (changing it would change that worktree's engine too). Then prints scripts/doctor.mjs's report.
import { existsSync, lstatSync, mkdirSync, realpathSync, renameSync, symlinkSync, unlinkSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { diagnose } from './doctor.mjs'

/** → { linked: [link], refused: [node_modules dir], report: diagnose() } */
export function linkEngine({ root, engineDir }) {
  if (!engineDir || !existsSync(join(engineDir, 'package.json')) || !existsSync(join(engineDir, 'dist')))
    throw new Error('not an engine: give a slateboxjs checkout or package with dist/')
  const engine = realpathSync(engineDir)
  const home = realpathSync(root)
  const inside = (dir) => {
    const rel = relative(home, dir)
    return rel === '' || (!rel.startsWith('..') && !rel.startsWith(sep))
  }
  const linked = []
  const refused = []
  for (const modules of [join(root, 'node_modules'), join(root, 'web/app/node_modules')]) {
    if (existsSync(modules) && !inside(realpathSync(modules))) {
      refused.push(modules)
      continue
    }
    mkdirSync(modules, { recursive: true })
    const link = join(modules, 'slateboxjs')
    let present = null
    try {
      present = lstatSync(link)
    } catch {}
    if (present?.isSymbolicLink()) unlinkSync(link)
    else if (present) renameSync(link, `${link}.before-engine-link-${Date.now()}`) // a real install: kept aside, not deleted
    symlinkSync(engine, link, 'dir')
    linked.push(link)
  }
  return { linked, refused, report: diagnose(root) }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..')
  if (!process.argv[2]) {
    console.error('usage: npm run engine:link -- <engineDir>   (a slateboxjs checkout or package with dist/)')
    process.exit(2)
  }
  const { linked, refused, report } = linkEngine({ root, engineDir: resolve(process.argv[2]) })
  for (const link of linked) console.log(`${relative(root, link)} -> ${realpathSync(link)}`)
  for (const dir of refused) console.error(`! ${relative(root, dir)} is another checkout's (${realpathSync(dir)}): left alone`)
  console.log(report.lines.join('\n'))
  for (const problem of report.problems) console.log(`! ${problem}`)
  process.exitCode = refused.length || report.problems.length ? 1 : 0
}
