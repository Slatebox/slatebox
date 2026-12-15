// The browser's copy of React Router (MIT, Remix Software Inc.): only the parts the app uses, made from the installed
// package (first-load bytes, 2026-12-15).
//
// Why: Meteor does not tree-shake. Re-exporting React Router's production build put all of it in every page's first load
// (about 214 KB minified, 56 KB brotli: data routers, server rendering, React Server Components, cookies and sessions),
// though the app imports ten names. This file is those ten names and what they reach, bundled by esbuild from the
// package's own production ESM build (dist/production/index.mjs), React and React DOM left as imports. Nothing is
// rewritten: `import.meta.hot` (a syntax error in a Meteor client bundle) becomes `undefined`, which is what the
// package's CommonJS production build has in its place.
//
//   node scripts/router-vendor.mjs          checks web/app/imports/ui/router.vendor.mjs is up to date
//   node scripts/router-vendor.mjs --write  remakes it (after a React Router upgrade, or when the app imports a new name)
//
// --write runs esbuild ESBUILD_VERSION through npx (no dependency of the app). The check needs no esbuild: it compares
// the copy's recorded inputs (React Router's version, a hash of its production ESM files, the names) with what is
// installed and imported now. scripts/router-browser-build.test.mjs runs the check and renders routes with the copy.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const ESBUILD_VERSION = '0.25.12'
const root = fileURLToPath(new URL('..', import.meta.url))
const app = join(root, 'web/app')
const dist = join(app, 'node_modules/react-router/dist/production')
export const TARGET = join(app, 'imports/ui/router.vendor.mjs')

/** Every name the app and enterprise/ import from the router (named imports only), sorted. */
export function importedNames() {
  const files = execFileSync('git', ['grep', '--untracked', '-l', '-E', "from '[./]*(imports/ui/|ui/|/imports/ui/)?router'", '--', 'web/app', 'enterprise'], { cwd: root, encoding: 'utf8' })
    .split('\n').filter((file) => file && !/(^|\/)router(\.browser|\.vendor)?\.m?js$/.test(file))
  const names = new Set()
  for (const file of files) {
    const source = readFileSync(join(root, file), 'utf8')
    for (const [, list] of source.matchAll(/import\s*\{([^}]*)\}\s*from\s*'[./]*(?:imports\/ui\/|ui\/|\/imports\/ui\/)?router'/g)) {
      for (const part of list.split(',')) { const name = part.trim().split(/\s+as\s+/)[0]; if (name) names.add(name) }
    }
  }
  return [...names].sort()
}

/** What the copy is made from: React Router's version and a hash of its production ESM files, and the names. */
export function inputs(names = importedNames()) {
  const version = JSON.parse(readFileSync(join(app, 'node_modules/react-router/package.json'), 'utf8')).version
  const hash = createHash('sha256')
  for (const name of readdirSync(dist).filter((file) => file.endsWith('.mjs')).sort()) hash.update(name).update(readFileSync(join(dist, name)))
  return `react-router ${version} sha256:${hash.digest('hex').slice(0, 16)} names:${names.join(',')}`
}

const STAMP = /^\/\/ inputs: (.*)$/m

/** The recorded inputs of the copy on disk, or null. */
export const recorded = () => { try { return readFileSync(TARGET, 'utf8').match(STAMP)?.[1] ?? null } catch { return null } }

function build(names) {
  const dir = mkdtempSync(join(tmpdir(), 'router-vendor-'))
  try {
    const entry = join(dir, 'entry.mjs')
    writeFileSync(entry, `export { ${names.join(', ')} } from ${JSON.stringify(join(dist, 'index.mjs'))}\n`)
    const out = join(dir, 'out.mjs')
    execFileSync('npx', ['--yes', `esbuild@${ESBUILD_VERSION}`, entry, '--bundle', '--format=esm', '--platform=browser',
      '--external:react', '--external:react-dom', '--define:process.env.NODE_ENV="production"', '--define:import.meta.hot=undefined',
      '--legal-comments=none', '--log-level=warning', `--outfile=${out}`], { cwd: app, stdio: ['ignore', 'inherit', 'inherit'] })
    // esbuild names each input file in a comment, relative to web/app through any link (node_modules may be one): keep
    // them short and the same on every machine
    return readFileSync(out, 'utf8').replace(/^\/\/ \S*?node_modules\/react-router\//gm, '// node_modules/react-router/')
      .replaceAll(dist + '/', 'react-router/dist/production/').replaceAll(dir + '/', '')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

export function write() {
  const names = importedNames()
  const body = build(names)
  if (/import\.meta/.test(body)) throw new Error('the copy still holds import.meta: look at React Router\'s build again')
  const version = JSON.parse(readFileSync(join(app, 'node_modules/react-router/package.json'), 'utf8')).version
  writeFileSync(TARGET, [
    `// React Router ${version} (MIT, Copyright (c) Remix Software Inc. and contributors, LICENSE.md in the package),`,
    '// only what the app imports: made by scripts/router-vendor.mjs (that script says why). Do not edit by hand:',
    '// remake it with node scripts/router-vendor.mjs --write.',
    `// inputs: ${inputs(names)}`,
    '/* eslint-disable */',
    body,
  ].join('\n'))
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--write')) {
    write()
    console.log(`wrote ${TARGET}`)
  } else {
    const want = inputs()
    const have = recorded()
    if (have !== want) {
      console.error(`web/app/imports/ui/router.vendor.mjs is out of date:\n  made from ${have}\n  installed ${want}\nRemake it: node scripts/router-vendor.mjs --write`)
      process.exit(1)
    }
    console.log('web/app/imports/ui/router.vendor.mjs is up to date.')
  }
}
