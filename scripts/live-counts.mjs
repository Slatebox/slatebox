// What a live run tested (run-live.mjs): the reporter writes one line per test, and nothingTested reads them.
import { realpathSync } from 'node:fs'
import { resolve } from 'node:path'

const real = (path) => { try { return realpathSync(path) } catch { return resolve(path) } }

/**
 * A node:test reporter: a JSON line for each test that ended. A file without tests is reported by its own name: not a test.
 * A test that passed with tests inside it counts by those (they are reported before it).
 */
export default async function* counts(source) {
  const inside = new Map() // file -> how many ended at each depth since the last one above them
  for await (const { type, data } of source) {
    if (type !== 'test:pass' && type !== 'test:fail') continue
    if (!data.file || real(data.name) === real(data.file)) continue
    const depth = data.nesting ?? 0, ended = inside.get(data.file) ?? []
    const holdsTests = ended[depth + 1] > 0
    ended[depth + 1] = 0
    ended[depth] = (ended[depth] ?? 0) + 1
    inside.set(data.file, ended)
    const skipped = data.skip !== undefined && data.skip !== false
    if (data.details?.type === 'suite' || (holdsTests && type === 'test:pass' && !skipped)) continue
    yield `${JSON.stringify({ file: real(data.file), name: data.name, skipped, why: typeof data.skip === 'string' ? data.skip : '' })}\n`
  }
}

/** Of the named files: `problems`, those that tested nothing, and `notes`, the tests skipped in the others. */
export function nothingTested(files, lines) {
  const rows = lines.split('\n').filter(Boolean).map((line) => JSON.parse(line))
  const problems = [], notes = []
  for (const file of files) {
    const own = rows.filter((row) => row.file === real(file)), skipped = own.filter((row) => row.skipped)
    const why = [...new Set(skipped.map((row) => row.why || 'no reason given'))].join('; ')
    if (!own.length) problems.push(`${file}: nothing was tested: 0 tests ran`)
    else if (skipped.length === own.length) problems.push(`${file}: nothing was tested: ${skipped.length} skipped, reason: ${why}`)
    else for (const row of skipped) notes.push(`${file}: skipped: ${row.name} (${row.why || 'no reason given'})`)
  }
  return { problems, notes }
}
