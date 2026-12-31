// Brings finished design templates from a drawing bench into the app, and writes the list of them.
//
//   node scripts/design-ready-land.mjs land <bench folder> <what ...>   what: lib, art/church, news/hillside
//   node --import ./scripts/one-engine.mjs scripts/design-ready-land.mjs index [file]
//
// On the bench a file reads the app through `await import(`${process.env.APP}/…`)`, so it can be drawn against any checkout.
// Here the same file has ordinary imports. A template's cases (`<name>.cases.mjs`) come with it: scripts/fixtures, never the server.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, posix } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const APP = join(dirname(fileURLToPath(import.meta.url)), '../web/app'), READY = 'server/design/ready', CASES = '../../scripts/fixtures/design-ready'

/** A bench file's source with ordinary imports, for the place it gets in the app (`at`, from the app's root). */
export function landed(source, at) {
  const to = (path) => { const rel = posix.relative(posix.dirname(at), path); return rel.startsWith('.') ? rel : `./${rel}` }
  const out = [], names = (list) => (list.startsWith('{') ? list.replace(/\s*:\s*/g, ' as ') : `* as ${list}`)
  const lines = source.split('\n').flatMap((line) => {
    if (/^const APP = process\.env\.APP\s*$/.test(line)) return []
    if (!/^(?:const )?.*await import\(/.test(line) || !line.startsWith('const ')) return [line]
    const found = [...line.matchAll(/(\{[^}]*\}|\w+) = await import\((?:`\$\{(?:APP|process\.env\.APP)\}\/([^`]+)`|'([^']+)')\)(?:\.catch\(.*\))?/g)]
    if (!found.length) throw new Error(`${at}: an import nobody here can read: ${line.slice(0, 120)}`)
    out.push(...found.map(([, list, path, bare]) => `import ${names(list)} from '${path ? to(path) : bare}'`))
    return []
  })
  if (lines.some((line) => /process\.env|await import\(/.test(line))) throw new Error(`${at}: still reads the bench`)
  if (at.startsWith(CASES)) for (const [i, line] of lines.entries()) lines[i] = line.replace(/'\.\.\/\.\.\/art\/(words3|stand-in)\.mjs'/, "'../art/$1.mjs'")
  // the imports after the last one there is, or after the comment at the top
  const last = lines.findLastIndex((line) => /^import /.test(line)), top = lines.findIndex((line) => !/^\/\//.test(line))
  lines.splice(last >= 0 ? last + 1 : Math.max(0, top), 0, ...out)
  return lines.join('\n')
}

// a scene says in words what it shows; only one that says whose day it is waits for a word of theirs (choose.mjs scenesFor)
const SAYS_WHOSE = /\b(?:tree|star and candles|menorah|kinara|marigolds|crescent|paper lanterns|church|steeple|cross|mosque|temple)\b/
/** What the list says of a template: all that choosing needs, and nothing that draws. */
export const factsOf = (one) => ({
  id: one.id, family: one.family, name: one.name, is: one.is, good: one.good, not: one.not, kinds: one.kinds, tags: one.tags ?? [], takes: one.takes ?? {}, needs: one.needs ?? [], sizes: one.sizes, ways: one.ways ?? ['ltr'],
  themes: Object.keys(one.themes), pairs: Object.keys(one.pairs), scenes: Object.fromEntries(Object.entries(one.scenes ?? {}).map(([name, { on, shows, theme }]) => [name, { on: [on ?? []].flat(), shows: Array.isArray(shows) ? shows : SAYS_WHOSE.test(shows ?? '') ? [shows] : [], ...(theme && { theme }) }])), spots: one.spots ?? [], ...(one.version && { version: one.version }),
})
const idsIn = (root) => (existsSync(root) ? readdirSync(root).sort().flatMap((family) => readdirSync(join(root, family)).filter((file) => /^[a-z0-9-]+\.mjs$/.test(file)).sort().map((file) => `${family}/${file.slice(0, -4)}`)) : [])
export async function indexSource() {
  const ids = idsIn(join(APP, READY, 'templates')), rows = []
  for (const id of ids) rows.push(`  { ...${JSON.stringify(factsOf((await import(pathToFileURL(join(APP, READY, 'templates', `${id}.mjs`)).href)).default))}, load: () => import('./templates/${id}.mjs') },`)
  return `// Written by scripts/design-ready-land.mjs index: what choosing a template needs to know of each. The template itself is loaded\n// when a page is made with it.\nexport const TEMPLATES = Object.freeze([\n${rows.join('\n')}\n])\n`
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [what, bench, ...wanted] = process.argv.slice(2)
  const put = (from, at) => { mkdirSync(dirname(join(APP, at)), { recursive: true }); writeFileSync(join(APP, at), landed(readFileSync(from, 'utf8'), at)); console.log(at) }
  if (what === 'land') for (const one of wanted) {
    if (one === 'lib') for (const file of ['flow', 'theme', 'families', 'fill', 'check']) put(join(bench, 'lib', `${file}.mjs`), `${READY}/lib/${file}.mjs`)
    else if (/^art\/(?:words3|stand-in)$/.test(one)) { const at = `${CASES}/${one}.mjs`; mkdirSync(dirname(join(APP, at)), { recursive: true }); writeFileSync(join(APP, at), readFileSync(join(bench, `${one}.mjs`), 'utf8').replaceAll("'./bold.mjs'", "'../../../../web/app/server/design/ready/art/bold.mjs'")) }
    else if (one.startsWith('art/')) put(join(bench, `${one}.mjs`), `${READY}/${one}.mjs`)
    else { put(join(bench, 'templates', `${one}.mjs`), `${READY}/templates/${one}.mjs`); if (existsSync(join(bench, 'templates', `${one}.cases.mjs`))) put(join(bench, 'templates', `${one}.cases.mjs`), `${CASES}/${one}.cases.mjs`) }
    // (words and a stand-in photo that only the cases use)
  }
  else if (what === 'index') { writeFileSync(bench ?? join(APP, READY, 'index.mjs'), await indexSource()); console.log('index written') }
  else console.log('land <bench folder> <what ...> | index [file]')
}
