// Says which line of ours each line of a server's stack is. The server runs without its source maps
// (web/app/scripts/server-source-maps.mjs), so its log names lines of the built files: `app/app.js:350504:15`.
//   kubectl logs <pod> | node scripts/translate-stack.mjs <the maps kept for that release>
//   node scripts/translate-stack.mjs <maps> saved.log
// Everything else in the log is passed on as it is. The maps must be the very release's: another's give wrong lines.
import { createReadStream, existsSync, readFileSync } from 'node:fs'
import { SourceMap } from 'node:module'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { pathToFileURL } from 'node:url'
import { gunzipSync } from 'node:zlib'

const PLACE = /(?:[^\s()'"]*\/)?\b((?:app|packages)\/[\w.@-]+\.js):(\d+):(\d+)/g

/** maps(file) → that built file's SourceMap or null. Returns line => the same line with our own files in it. */
export function translator(maps) {
  return (line) => line.replace(PLACE, (words, file, row, column) => {
    const entry = maps(file)?.findEntry(Number(row) - 1, Number(column) - 1)
    if (!entry?.originalSource) return words
    return `${entry.originalSource.replace(/^meteor:\/\/[^/]*app\//, '')}:${entry.originalLine + 1}:${entry.originalColumn + 1}`
  })
}

const kept = (folder, file) => ['.map', '.map.gz'].map((end) => join(folder, file + end)).find((path) => existsSync(path))

/** The maps in a folder, zipped or not, each read once and only when a line asks for it. */
export function mapsIn(folder) {
  const read = new Map()
  return (file) => {
    if (!read.has(file)) {
      const path = kept(folder, file)
      const bytes = path && readFileSync(path)
      read.set(file, path ? new SourceMap(JSON.parse(String(path.endsWith('.gz') ? gunzipSync(bytes) : bytes).replace(/^\)\]\}'/, ''))) : null)
    }
    return read.get(file)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [folder, log] = process.argv.slice(2)
  if (!folder || !kept(folder, 'app/app.js')) {
    console.error('usage: node scripts/translate-stack.mjs <folder with app/app.js.map or app/app.js.map.gz> [log file]')
    process.exit(2)
  }
  const translate = translator(mapsIn(folder))
  for await (const line of createInterface({ input: log ? createReadStream(log) : process.stdin })) console.log(translate(line))
}
