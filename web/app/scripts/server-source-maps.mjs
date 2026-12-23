// Build step (web/Dockerfile, self-host/Dockerfile): takes the source maps out of the server's bundle, and keeps them in a
// folder of their own. With them a server holds the maps from its start and unpacks the largest the first time anything
// reads an error's stack, which Node does for every connection that ends in an error: 834 MB of heap at rest, against 290
// without (2.70.9 and the build after it, 2026-12-23). A stack then names lines of the built files, `app/app.js:123:45`;
// scripts/translate-stack.mjs says which line of ours that is, from the maps kept.
//   node scripts/server-source-maps.mjs <bundle>/programs/server --keep <folder>
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const EMBEDDED = Buffer.from('//# sourceMappingURL=data:application/json')
const NEWLINE = 10
const BLANK = new Set([9, 32])

/** A file's bytes without the maps embedded in it: each a comment on a line of its own. The line stays, so every line number does. */
export function withoutEmbedded(bytes) {
  const kept = []
  let from = 0
  for (let at = bytes.indexOf(EMBEDDED); at >= 0; at = bytes.indexOf(EMBEDDED, at + EMBEDDED.length)) {
    let start = at
    while (start > 0 && BLANK.has(bytes[start - 1])) start -= 1
    if (start > 0 && bytes[start - 1] !== NEWLINE) continue // words inside a line of code: left alone
    const newline = bytes.indexOf(NEWLINE, at)
    kept.push(bytes.subarray(from, at))
    from = newline < 0 ? bytes.length : newline
  }
  return from ? Buffer.concat([...kept, bytes.subarray(from)]) : bytes
}

// Meteor's boot.js has the library source-map-support rewrite every stack. Told of no map, the library looks for one itself.
const INSTALL = /^([ \t]*)sourcemap_support\.install\(\{/gm

/** Meteor's boot.js with that switched off. Throws where it is not the boot.js this was written for (a new Meteor). */
export function plainStacks(source) {
  const found = source.match(INSTALL)?.length ?? 0
  if (found !== 1) throw new Error(`boot.js installs source-map-support ${found} times, not once: has Meteor changed? See scripts/server-source-maps.mjs.`)
  return source.replace(INSTALL, '$1if (false) sourcemap_support.install({')
}

/** Does it to one built server, and returns how many maps were kept and how many bytes the server's files lost. */
export function takeOutSourceMaps(serverDir, keepDir) {
  const programPath = join(serverDir, 'program.json')
  const program = JSON.parse(readFileSync(programPath, 'utf8'))
  const mapped = program.load.filter((file) => file.sourceMap)
  if (!mapped.some((file) => file.path === 'app/app.js')) throw new Error(`${programPath} names no source map for app/app.js`)
  const boot = plainStacks(readFileSync(join(serverDir, 'boot.js'), 'utf8'))
  let bytes = 0
  for (const file of mapped) {
    const map = join(serverDir, file.sourceMap)
    const kept = join(keepDir, `${file.path}.map`)
    mkdirSync(dirname(kept), { recursive: true })
    copyFileSync(map, kept)
    delete file.sourceMap
    delete file.sourceMapRoot
  }
  for (const file of program.load) {
    const path = join(serverDir, file.path)
    const before = readFileSync(path)
    const after = withoutEmbedded(before)
    if (after === before) continue
    bytes += before.length - after.length
    rmSync(path) // Meteor's files are read-only
    writeFileSync(path, after)
  }
  for (const [name, words] of [['boot.js', boot], ['program.json', JSON.stringify(program, null, 2)]]) {
    rmSync(join(serverDir, name))
    writeFileSync(join(serverDir, name), words)
  }
  // last, so that a step that failed can be run again
  for (const file of mapped) rmSync(join(serverDir, `${file.path}.map`), { force: true })
  return { maps: mapped.length, bytes }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [serverDir, flag, keepDir] = process.argv.slice(2)
  if (!serverDir || flag !== '--keep' || !keepDir || !existsSync(serverDir)) {
    console.error('usage: node scripts/server-source-maps.mjs <bundle>/programs/server --keep <folder>')
    process.exit(2)
  }
  const { maps, bytes } = takeOutSourceMaps(serverDir, keepDir)
  console.log(`server source maps: ${maps} kept in ${keepDir}, ${(bytes / 1048576).toFixed(1)} MB taken out of the server's files`)
}
