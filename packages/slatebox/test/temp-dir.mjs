// A folder for one test file, gone when its process ends. Tests used to leave theirs behind: more than 300,000 on one
// machine by 2026-12-21.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const made = []

process.on('exit', () => {
  for (const dir of made) {
    try { rmSync(dir, { recursive: true, force: true }) } catch { /* a folder in use stays */ }
  }
})

export function tempDir(prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  made.push(dir)
  return dir
}
