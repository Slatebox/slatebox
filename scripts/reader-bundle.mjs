// A program the server runs apart from its own thread, in a process (web/app/server/apart/child.mjs) or a worker thread
// (web/app/server/common/page-pool.mjs), as one committed file: its entry and everything it imports, bundled by esbuild.
// It is given its program whole and cannot import from Meteor's bundle.
//
// readerBundle({ entry, target, script, header, wrap, instead }) → { sources, stamp, recorded, write, check }
//   header   the lines above the stamp; wrap(code) → what the file holds below it (the code itself when left out)
//   instead  { package: file }: a package the program does not hold, and the file that stands for it
// write() runs esbuild ESBUILD_VERSION through npx (no dependency of the app), or the binary SLATEBOX_ESBUILD names, of
// that version. The check needs no esbuild: it compares the hash of every source file with the files now.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const ESBUILD_VERSION = '0.25.12'
const root = fileURLToPath(new URL('..', import.meta.url))
export const app = join(root, 'web/app')
export { root }

export function readerBundle({ entry: ENTRY, target: TARGET, script, header, wrap = (code) => code, instead = {} }) {
  /** Every source file the entry reaches by its relative and root-path (/imports/, /server/) imports, sorted. */
  function sources(entry = ENTRY) {
    const seen = new Set()
    const walk = (file) => {
      if (seen.has(file)) return
      seen.add(file)
      for (const [, spec] of readFileSync(file, 'utf8').matchAll(/(?:from|import)\s+'((?:\.|\/(?:imports|server)\/)[^']+)'/g)) walk(spec.startsWith('/') ? join(app, spec) : resolve(file, '..', spec))
    }
    walk(entry)
    for (const file of Object.values(instead)) walk(file)
    return [...seen].sort()
  }
  function stamp() {
    const hash = createHash('sha256')
    for (const file of sources()) hash.update(relative(app, file)).update('\0').update(readFileSync(file)).update('\0')
    return hash.digest('hex').slice(0, 24)
  }
  const recorded = () => {
    try { return readFileSync(TARGET, 'utf8').match(/^\/\/ sources: ([0-9a-f]+)$/m)?.[1] ?? null } catch { return null }
  }
  function write() {
    const dir = mkdtempSync(join(tmpdir(), 'reader-bundle-'))
    try {
      const out = join(dir, 'worker.cjs')
      const paths = join(dir, 'tsconfig.json')
      writeFileSync(paths, JSON.stringify({ compilerOptions: { baseUrl: app, paths: { '/imports/*': ['imports/*'], '/server/*': ['server/*'], ...Object.fromEntries(Object.entries(instead).map(([name, file]) => [name, [file]])) } } }))
      const [command, ...first] = process.env.SLATEBOX_ESBUILD ? [process.env.SLATEBOX_ESBUILD] : ['npx', '--yes', `esbuild@${ESBUILD_VERSION}`]
      if (!first.length && execFileSync(command, ['--version'], { encoding: 'utf8' }).trim() !== ESBUILD_VERSION) throw new Error(`SLATEBOX_ESBUILD is not esbuild ${ESBUILD_VERSION}`)
      execFileSync(command, [...first, ENTRY, '--bundle', '--format=cjs', '--platform=node', '--target=node20', '--minify-syntax', '--minify-whitespace', '--legal-comments=none', '--log-level=warning', `--tsconfig=${paths}`, `--outfile=${out}`], { cwd: app, stdio: ['ignore', 'inherit', 'inherit'] })
      writeFileSync(TARGET, [...header, `// sources: ${stamp()}`, wrap(readFileSync(out, 'utf8'))].join('\n'))
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }
  /** Run as a script: remakes it with --write, then says whether it is up to date. */
  function check(url) {
    if (!process.argv[1] || resolve(process.argv[1]) !== fileURLToPath(url)) return
    if (process.argv.includes('--write')) write()
    const ok = recorded() === stamp()
    const name = relative(root, TARGET)
    console.log(ok ? `${name} is up to date` : `${name} is out of date: run node ${script} --write`)
    if (!ok) process.exitCode = 1
  }
  return { sources, stamp, recorded, write, check }
}
