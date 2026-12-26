// Fetches the files Slatebox needs to cut out a photo in the browser, checks each one, and puts it in a folder the
// server serves from (SLATEBOX_CUTOUT_DIR, or settings.design.cutout.dir). docs/cut-out.md says how to use it.
//
//   node scripts/cutout-files.mjs <folder> [--models <folder or https address>] [--check]
//
// --models  where gpu-1024.bin and cpu-512.bin are: a folder (scripts/cutout-model/export.py writes them to one) or an
//           address they are kept at. SLATEBOX_CUTOUT_MODELS says the same.
// --check   fetches nothing: says whether the folder holds every file whole.
// A file that is there and whole is left alone; one that is not what cutout-files.mjs says is never written.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { brotliCompressSync, constants } from 'node:zlib'
import { CUTOUT_FILES, CUTOUT_NOTICES, CUTOUT_PACKAGE } from '../web/app/imports/api/common/design/cutout-files.mjs'

const hash = (bytes, kind = 'sha256', as = 'hex') => createHash(kind).update(bytes).digest(as)
const read = (path) => readFile(path).catch((error) => { if (error.code === 'ENOENT') return null; throw error })

export async function download(url, fetcher = fetch) {
  const answer = await fetcher(url)
  if (!answer.ok) throw new Error(`${url} answered ${answer.status}`)
  return Buffer.from(await answer.arrayBuffer())
}

/** A model file from where the operator keeps them: a folder or an https address. */
async function fromModels(where, name, fetcher) {
  if (!where) throw new Error(`${name} is not in the folder yet. Say where it is kept with --models <folder or address>; scripts/cutout-model/export.py makes it.`)
  if (/^https:\/\//.test(where)) return download(`${where.replace(/\/+$/, '')}/${name}`, fetcher)
  const bytes = await read(join(where, name))
  if (!bytes) throw new Error(`${name} is not in ${where}`)
  return bytes
}

/** → the names written. Everything is checked before it is put in place, so a stopped run leaves no half file. */
export async function fill(folder, { models = '', check = false, manifest = CUTOUT_FILES, pack = CUTOUT_PACKAGE, notices = CUTOUT_NOTICES, fetcher = fetch, log = console.log } = {}) {
  const missing = []
  for (const row of manifest.files) {
    const bytes = await read(join(folder, row.name))
    if (!bytes || bytes.length !== row.bytes || hash(bytes) !== row.sha256) missing.push(row)
  }
  if (check) {
    if (missing.length) throw new Error(`Missing or not whole in ${folder}: ${missing.map((r) => r.name).join(', ')}`)
    log(`All ${manifest.files.length} files are whole.`)
    return []
  }
  await mkdir(folder, { recursive: true })
  const put = async (name, bytes) => {
    await writeFile(join(folder, `${name}.part`), bytes)
    await rename(join(folder, `${name}.part`), join(folder, name))
  }
  const fromPackage = missing.filter((r) => r.from.startsWith('npm '))
  if (fromPackage.length) {
    const tgz = await download(pack.url, fetcher)
    if (hash(tgz, 'sha512', 'base64') !== pack.sha512) throw new Error(`${pack.url} is not the package it should be`)
    const at = await mkdtemp(join(tmpdir(), 'cutout-'))
    try {
      await writeFile(join(at, 'package.tgz'), tgz)
      // Only these files are taken out of it, and nothing in it is run.
      execFileSync('tar', ['-xzf', 'package.tgz', ...fromPackage.map((r) => `package/dist/${r.name}`)], { cwd: at })
      for (const row of fromPackage) await take(row, await readFile(join(at, 'package/dist', row.name)))
    } finally {
      await rm(at, { recursive: true, force: true })
    }
  }
  for (const row of missing) if (!fromPackage.includes(row)) await take(row, await fromModels(models, row.name, fetcher))
  async function take(row, bytes) {
    if (bytes.length !== row.bytes || hash(bytes) !== row.sha256) throw new Error(`${row.name} is not the file it should be (${bytes.length} bytes, ${hash(bytes)})`)
    await put(row.name, bytes)
    log(`${row.name}  ${(bytes.length / 1e6).toFixed(1)} MB`)
  }
  // Packed copies for browsers that take them: about a sixth of the runtime's size. The models hardly pack.
  for (const { name } of manifest.files.filter((r) => /\.(wasm|mjs)$/.test(r.name))) {
    if (!missing.some((r) => r.name === name) && await read(join(folder, `${name}.br`))) continue
    const bytes = await readFile(join(folder, name))
    await put(`${name}.br`, brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: 10, [constants.BROTLI_PARAM_SIZE_HINT]: bytes.length, [constants.BROTLI_PARAM_LGWIN]: 24 } }))
  }
  for (const notice of notices) {
    const have = await read(join(folder, notice.name))
    if (have && hash(have) === notice.sha256) continue
    const bytes = await download(notice.url, fetcher)
    if (hash(bytes) !== notice.sha256) throw new Error(`${notice.name} is not the license it should be`)
    await put(notice.name, bytes)
  }
  return missing.map((r) => r.name)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  const models = args.includes('--models') ? args[args.indexOf('--models') + 1] : process.env.SLATEBOX_CUTOUT_MODELS || ''
  const folder = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--models')
  if (!folder) {
    console.error('Say which folder: node scripts/cutout-files.mjs <folder> [--models <folder or address>] [--check]')
    process.exit(2)
  }
  try {
    const got = await fill(resolve(folder), { models, check: args.includes('--check') })
    if (!args.includes('--check')) console.log(`${got.length ? `Fetched ${got.length} files.` : 'Everything was there.'} Set SLATEBOX_CUTOUT_DIR=${resolve(folder)}`)
  } catch (error) {
    console.error(error.message)
    process.exit(1)
  }
}
