// One file from the internet for the image build, checked and tried again: a build of a quarter of an hour must not end
// because a host answered 503 once.
//   node fetch.mjs <address> <sha256> <file>
// Tried again after 2, 10, 30 and 60 seconds when the host cannot be reached, answers 408, 429 or 5xx, or sends a file
// that breaks off. Any other answer, and a whole file with another checksum, ends the build at once.
import { createHash } from 'node:crypto'
import { realpathSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

export const WAITS = [2, 10, 30, 60]
const again = (status) => status === 408 || status === 429 || status >= 500

export async function fetchChecked(address, sha256, { get = fetch, wait = (s) => new Promise((done) => setTimeout(done, s * 1000)), log = console.error } = {}) {
  if (!/^[0-9a-f]{64}$/.test(sha256 ?? '')) throw new Error(`${address} needs its sha256`)
  for (let turn = 0; ; turn += 1) {
    let why
    try {
      const response = await get(address, { redirect: 'follow', signal: AbortSignal.timeout(180_000) })
      if (response.ok) {
        const body = Buffer.from(await response.arrayBuffer())
        const got = createHash('sha256').update(body).digest('hex')
        if (got === sha256) return body
        throw Object.assign(new Error(`${address} has the sha256 ${got}, not ${sha256}`), { final: true })
      }
      why = `answered ${response.status}`
      if (!again(response.status)) throw Object.assign(new Error(`${address} ${why}`), { final: true })
    } catch (error) {
      if (error.final) throw error
      why = error.cause?.code || error.message
    }
    if (turn >= WAITS.length) throw new Error(`${address} could not be fetched in ${WAITS.length + 1} tries (${why})`)
    log(`${address}: ${why}. Once more in ${WAITS[turn]} seconds.`)
    await wait(WAITS[turn])
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  const [address, sha256, file] = process.argv.slice(2)
  await writeFile(file, await fetchChecked(address, sha256))
}
