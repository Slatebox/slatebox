// The files a browser needs to cut out a photo, served from this server and nowhere else: /cutout/files.json says what
// there is and /cutout/files/<name> hands one over. They are too large for git, so an operator puts them in a folder
// (scripts/cutout-files.mjs fetches and checks them; SLATEBOX_CUTOUT_DIR or settings.design.cutout.dir names it), and
// without that folder the page says this server is not set up for it. Only the names in cutout-files.mjs are served,
// never a path from the request. Pure Node: no Meteor (mounted by meteor.js).
import { constants, createReadStream } from 'node:fs'
import { access, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { acceptsBrotli } from '../../imports/api/common/precompressed-static.mjs'
import { CUTOUT_FILES } from '../../imports/api/common/design/cutout-files.mjs'

const TYPES = { mjs: 'text/javascript; charset=utf-8', wasm: 'application/wasm', bin: 'application/octet-stream' }
const YEAR = 'public, max-age=31536000, immutable'

/**
 * on: () => whether cutting out is turned on; folder: () => where the files are.
 * → { list(req, res), file(req, res) }: Express handlers.
 */
export function createCutoutFiles({ on, folder, manifest = CUTOUT_FILES, log = console }) {
  // → { size } of a file this server can read, else { size: null, why }. Only asked of the file system: nothing is read.
  const look = async (path) => {
    let info
    try { info = await stat(path) } catch (error) { return { size: null, why: ['EACCES', 'EPERM'].includes(error?.code) ? 'not readable by this server' : 'missing' } }
    if (!info.isFile()) return { size: null, why: 'not a file' }
    try { await access(path, constants.R_OK) } catch { return { size: null, why: 'not readable by this server' } }
    return { size: info.size }
  }
  const sizeOf = async (path) => (await look(path)).size

  async function list(req, res) {
    res.setHeader('Cache-Control', 'no-cache')
    if (!on()) return res.status(404).json({ ready: false, error: 'not_available' })
    const brotli = acceptsBrotli(req.headers?.['accept-encoding'])
    const where = folder()
    const why = {}
    const files = await Promise.all(manifest.files.map(async (row) => {
      const seen = where ? await look(join(where, row.name)) : { size: null, why: 'missing' }
      if (seen.size !== row.bytes) why[row.name] = seen.why ?? `not whole (${seen.size} of ${row.bytes} bytes)`
      const small = brotli && seen.size === row.bytes ? await sizeOf(join(where, `${row.name}.br`)) : null
      return { name: row.name, bytes: row.bytes, sha256: row.sha256, travels: small || row.bytes, here: seen.size === row.bytes }
    }))
    const missing = files.filter((f) => !f.here).map((f) => f.name)
    if (where && missing.length) log.warn(`[cut out] not usable in ${where}: ${missing.map((name) => `${name} (${why[name]})`).join(', ')}`)
    return res.status(200).json({ version: manifest.version, ready: missing.length === 0, sets: manifest.sets, files })
  }

  async function file(req, res) {
    const row = manifest.files.find((f) => f.name === req.params?.name)
    const where = folder()
    if (!on() || !where || !row) return res.status(404).end()
    const path = join(where, row.name)
    if (await sizeOf(path) !== row.bytes) return res.status(404).end()
    const small = acceptsBrotli(req.headers?.['accept-encoding']) ? await sizeOf(`${path}.br`) : null
    const etag = `"${row.sha256.slice(0, 24)}${small ? '-br' : ''}"`
    res.setHeader('Vary', 'Accept-Encoding')
    res.setHeader('ETag', etag)
    // An address that names the version never changes; one that does not is asked about again.
    res.setHeader('Cache-Control', String(req.query?.v ?? '') === row.sha256.slice(0, 12) ? YEAR : 'no-cache')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    if (req.headers?.['if-none-match'] === etag) return res.status(304).end()
    res.setHeader('Content-Type', TYPES[row.name.split('.').pop()] ?? TYPES.bin)
    // (no-transform would stop a proxy packing it again; the length lets the page show how far it is)
    if (small) res.setHeader('Content-Encoding', 'br')
    res.setHeader('Content-Length', String(small || row.bytes))
    res.status(200)
    if (req.method === 'HEAD') return res.end()
    const stream = createReadStream(small ? `${path}.br` : path)
    stream.on('error', (error) => { log.error(`[cut out] ${row.name}${small ? '.br' : ''}: ${error?.code || error?.name}`); res.destroy() })
    // someone who closes the page half way leaves no file open
    res.on('close', () => stream.destroy())
    return stream.pipe(res)
  }

  return { list, file }
}
