// A folder of its own for a test page's bundle, gone again with the page: some hundred of them once filled a disk.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/** → { work: the folder made, remove() }. It also goes when the process ends without remove(), as after a page that never opened. */
export function workFolder(prefix) {
  const work = mkdtempSync(join(tmpdir(), prefix))
  const remove = () => {
    process.off('exit', remove)
    rmSync(work, { recursive: true, force: true })
  }
  process.once('exit', remove)
  return { work, remove }
}

/** What a page's close() does: the folder goes also where the browser died, or its server cannot be closed. */
export async function closeAll({ browser, server, remove }) {
  try { await browser.close() } finally {
    try { server.closeAllConnections(); server.close() } finally { remove() }
  }
}
