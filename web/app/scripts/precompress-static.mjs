// Build step (web/Dockerfile, self-host/Dockerfile): writes <file>.br next to every hashed JS and CSS file of the browser
// builds, at brotli's best quality (11). The server's raw handler (server/precompressed-static.js) answers a browser that
// takes brotli with that file. Without it Meteor compresses each response on the fly at quality 4: the main bundle is
// about 22% larger on the wire (1.81 MB vs 1.41 MB on TEST, 2026-12-06), which is most of a cold first load on a phone.
// Quality 11 is too slow to run per request (about 7 s for the main bundle) and right for a build.
// It also writes the canvas's code for /draw (server/first-load/slate-code.mjs), packed: finding its modules takes
// about 3 s in which a server answers nobody else.
//   node scripts/precompress-static.mjs <bundle>/programs
import { readdirSync, readFileSync, existsSync, writeFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { brotliCompress, constants } from 'node:zlib'
import { DRAW_CHUNKS } from '../imports/api/common/slate-chunks.mjs'
import versions from '../packages/dynamic-import/versions-manifest.js'
import { packedCodeOf, packedPath } from '../server/first-load/slate-code.mjs'

const compress = promisify(brotliCompress)

/**
 * The files to precompress in one browser build: its hashed JS and CSS (the URLs cached for a year), and 3D's worker and
 * mesh kernel, public files named by their content too (/solid/, scripts/solid-files.mjs).
 */
export function filesToCompress(programJson) {
  return (programJson?.manifest || []).filter((item) => item.where === 'client' && item.path
    && ((item.cacheable && (item.type === 'js' || item.type === 'css') && /^\/[0-9a-f]{40}\.(js|css)(\?|$)/.test(item.url || ''))
      || (item.type === 'asset' && /^\/solid\/[a-z]+\.[0-9a-f]{10}\.(js|wasm)$/.test(item.url || ''))))
}

export async function brotliBest(raw) {
  return compress(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_TEXT,
    [constants.BROTLI_PARAM_SIZE_HINT]: raw.length } })
}

const browserBuilds = (programsDir) => readdirSync(programsDir).filter((name) => name.startsWith('web.') && existsSync(join(programsDir, name, 'program.json')))

/** Precompresses every browser build under `programsDir`; returns one line per file written. */
export async function precompressPrograms(programsDir) {
  const jobs = []
  for (const arch of browserBuilds(programsDir)) {
    const program = JSON.parse(readFileSync(join(programsDir, arch, 'program.json'), 'utf8'))
    for (const item of filesToCompress(program)) {
      const path = join(programsDir, arch, item.path)
      jobs.push((async () => {
        const raw = readFileSync(path)
        const br = await brotliBest(raw)
        // Only where it pays: a tiny file can come out no smaller.
        if (br.length >= raw.length) return null
        writeFileSync(path + '.br', br)
        return { arch, path: item.path, raw: raw.length, br: br.length }
      })())
    }
  }
  return (await Promise.all(jobs)).filter(Boolean)
}

/** Writes every browser build's canvas code for /draw, packed as the server serves it; returns one line per build. */
export async function packDrawCode(programsDir, chunks = DRAW_CHUNKS) {
  const written = []
  for (const arch of browserBuilds(programsDir)) {
    const dir = join(programsDir, arch)
    const { manifest } = JSON.parse(readFileSync(join(dir, 'program.json'), 'utf8'))
    const build = { dir, manifest, key: versions.versionsOf(manifest).key }
    const { count, br, gzip } = await packedCodeOf(build, chunks) // eslint-disable-line no-await-in-loop -- one build at a time: each takes all of a processor
    if (!count) throw new Error(`no modules found for /draw in ${arch}`)
    writeFileSync(packedPath(build, 'br'), br)
    writeFileSync(packedPath(build, 'gzip'), gzip)
    written.push({ arch, count, br: br.length, gzip: gzip.length })
  }
  return written
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dir = process.argv[2]
  if (!dir || !existsSync(dir) || !statSync(dir).isDirectory()) {
    console.error('usage: node precompress-static.mjs <bundle>/programs')
    process.exit(2)
  }
  const started = Date.now()
  const written = await precompressPrograms(dir)
  if (!written.some((file) => file.arch === 'web.browser' && file.path.endsWith('.js'))) {
    console.error('precompress-static: no web.browser JS was compressed (manifest changed?)')
    process.exit(1)
  }
  for (const f of written) console.log(`precompress-static: ${f.arch}/${f.path} ${f.raw} -> ${f.br} B br q11`)
  for (const f of await packDrawCode(dir)) console.log(`precompress-static: ${f.arch} /draw's canvas code, ${f.count} modules, ${f.br} B br, ${f.gzip} B gzip`)
  console.log(`precompress-static: ${written.length} files in ${Math.round((Date.now() - started) / 1000)} s`)
}
