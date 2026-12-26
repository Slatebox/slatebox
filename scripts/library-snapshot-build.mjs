// The snapshot of the Slatebox library a self-hosted image carries (self-host/rootfs/opt/slatebox/library-snapshot/):
// what "Get more from the Slatebox library" lists and copies when getting more is off or Slatebox Cloud can't be
// reached (server/library/cloud-source.mjs). Run inside the image build (self-host/Dockerfile, library-snapshot) and before a release:
//
//   node scripts/library-snapshot-build.mjs [--out <dir>] [--last <dir>] [--origin https://app.slatebox.com] [--offline] [--release]
//
// It holds:
//   index.json            { format, builtAt, origin, items: [catalog entries] }  (no content, never an answer)
//   packages/<id>.slatebox.json   one library package per item (server/library/package.mjs)
//   cloud-did.json        Slatebox Cloud's DID document (did:web:slatebox.com), to check Cloud's signatures offline
//
// Every built-in item (smart components, slates, presentations, the courses and infographics production seeds) is packaged here from
// this checkout, with no network: the same seeders the app runs at start, over in-memory stores. Then, unless --offline,
// Cloud's published community items are fetched from its public catalog (library.catalog, library.package) and its
// did.json from slatebox.com. Whatever can't be fetched is kept from the last snapshot (--last, or the one already in --out), so a build without
// network still carries the last good copy. With --release nothing is kept: when Cloud's catalog, a package or its did.json
// can't be fetched after several tries, the run fails, and with it the image. The snapshot is never seeded into an install's library on its own.
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { existsSync, realpathSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const here = path.dirname(fileURLToPath(import.meta.url))
const repo = path.resolve(here, '..')
export const SNAPSHOT_DIR = path.join(repo, 'self-host/rootfs/opt/slatebox/library-snapshot')
export const SNAPSHOT_FORMAT = 'slatebox-library-snapshot'
const CLOUD = 'https://app.slatebox.com'
const CLOUD_DID = 'https://slatebox.com/.well-known/did.json'

/** Every built-in library item as a package, built here from the seeders: → { entries, packages }. */
export async function builtinPackages({ origin = CLOUD, now = () => Date.parse('2026-01-01T00:00:00Z') } = {}) {
  const appRequire = createRequire(path.join(repo, 'web/app/package.json'))
  const { applyPlanToJSON } = appRequire('slateboxjs/operations')
  const { libraryCollection } = await import('./library-test-stores.mjs')
  const { createLibraryCore } = await import('../web/app/server/library/core.mjs')
  const { seedBuiltins } = await import('../web/app/server/library/builtins.mjs')
  const { seedShowcase } = await import('../web/app/server/library/showcase.mjs')
  const { seedSecurityTemplates } = await import('../web/app/server/library/security-pack.mjs')
  const { seedLibrarySlates } = await import('../web/app/server/library/slate-pack.mjs')
  const { retireReplacedTemplates } = await import('../web/app/server/library/migrate.mjs')
  const { seedCoursePack } = await import('../web/app/server/learn/course-pack.mjs')
  const { seedInfographicShowcase } = await import('../web/app/server/library/infographic-showcase.mjs')
  const { createCourseSource, COMPILE_VERSION } = await import('../web/app/server/learn/course-import.mjs')
  const { SEEDED_LIBRARY_COURSES } = await import('../web/app/imports/api/common/learn/library-courses/index.mjs')
  const stores = { items: libraryCollection(), versions: libraryCollection(), events: libraryCollection() }
  const secrets = libraryCollection()
  let n = 0
  const newId = () => `snap${String(++n).padStart(6, '0')}`
  const seeded = { ...stores, newId, now }
  await seedBuiltins(seeded)
  await seedShowcase(seeded)
  await seedSecurityTemplates({ ...seeded, apply: applyPlanToJSON })
  await retireReplacedTemplates(seeded)
  await seedLibrarySlates({ ...seeded, apply: applyPlanToJSON })
  // the courses production seeds (a held one stays out, as it does on Cloud)
  await seedCoursePack({ ...seeded, secrets, courses: SEEDED_LIBRARY_COURSES })
  // the infographics production seeds (a held one stays out, as it does on Cloud)
  await seedInfographicShowcase({ ...seeded, apply: applyPlanToJSON, env: 'production', origin })
  const hooks = { courseEntry: createCourseSource({ secrets }), compilerVersion: COMPILE_VERSION }
  const core = createLibraryCore({
    ...stores, slates: libraryCollection(), saveCore: null, isLibraryReviewer: async () => false, loadUser: async () => null,
    generateShareId: async () => 'x', newId, now, appOrigin: () => origin, packages: () => hooks, infographics: () => true,
  })
  const entries = []
  const packages = {}
  let cursor
  do {
    const page = await core.catalog({ kind: 'visitor' }, cursor ? { cursor } : {})
    for (const entry of page.items) {
      packages[entry.id] = await core.package({ kind: 'visitor' }, { itemId: entry.id })
      entries.push(entry)
    }
    cursor = page.next
  } while (cursor)
  return { entries, packages }
}

const WAITS = [2, 10, 30]
const pause = (seconds) => new Promise((done) => setTimeout(done, seconds * 1000))
/** Tried again when nobody answers, or the answer is 408, 429 or 5xx (then the error says `unfetched`). */
async function fetchJson(url, { wait = pause, ...options } = {}) {
  for (let turn = 0; ; turn += 1) {
    try {
      return await fetchOnce(url, options)
    } catch (error) {
      const answered = error.final || (error.status && error.status !== 408 && error.status !== 429 && error.status < 500)
      if (answered || turn >= WAITS.length) throw Object.assign(error, { unfetched: !answered })
      await wait(WAITS[turn])
    }
  }
}

async function fetchOnce(url, { maxBytes = 8 * 1024 * 1024, get = fetch } = {}) {
  const response = await get(url, { headers: { 'user-agent': 'Slatebox', accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(20000) })
  if (response.status !== 200) throw Object.assign(new Error(`${url} answered ${response.status}`), { status: response.status })
  const text = await response.text()
  if (Buffer.byteLength(text) > maxBytes) throw Object.assign(new Error(`${url} is too large`), { final: true })
  return JSON.parse(text)
}

async function readOld(dir) {
  try {
    return JSON.parse(await readFile(path.join(dir, 'index.json'), 'utf8'))
  } catch {
    return null
  }
}

/** Reads a snapshot back from its folder: every item its index names, and every one Cloud lists (`listed`), has a package that verifies. Throws, naming those that don't. → how many */
export async function wholeSnapshot(dir, listed = []) {
  const { verifyPackage } = await import('../web/app/server/library/package.mjs')
  const { items } = JSON.parse(await readFile(path.join(dir, 'index.json'), 'utf8'))
  const ids = new Set(items.map(({ id }) => id))
  const broken = listed.filter((id) => !ids.has(id))
  for (const id of ids) {
    const right = await readFile(path.join(dir, 'packages', `${id}.slatebox.json`), 'utf8').then(verifyPackage).then(({ pkg }) => pkg.source.itemId === id).catch(() => false)
    if (!right) broken.push(id)
  }
  if (!ids.size || broken.length) throw new Error(`The snapshot is not whole: ${ids.size} items, missing or damaged: ${broken.join(', ') || 'all'}`)
  return ids.size
}

/** Build the snapshot into `out`. → { items, builtin, community, kept, cloudDid } */
export async function buildSnapshot({ out = SNAPSHOT_DIR, last = out, origin = CLOUD, offline = false, release = false, log = () => {}, get = fetch, wait = pause } = {}) {
  if (release && offline) throw new Error('A release needs a snapshot fetched for it: not --offline.')
  const { verifyPackage } = await import('../web/app/server/library/package.mjs')
  const old = await readOld(last)
  const { entries, packages } = await builtinPackages({ origin })
  const builtinIds = new Set(entries.map((entry) => entry.id))
  const community = []
  const communityPackages = {}
  let fetched = false
  // what Cloud lists of people's own items, but for those left out for a reason of their own
  const listed = []
  if (!offline) {
    try {
      let cursor
      let seen = 0
      do {
        const page = await fetchJson(`${origin}/api/v1/library/catalog${cursor ? `?cursor=${cursor}` : ''}`, { get, wait })
        for (const entry of page.items || []) {
          seen += 1
          if (builtinIds.has(entry.id) || entry.origin === 'builtin') continue
          try {
            const pkg = await fetchJson(`${origin}/api/v1/library/package/${encodeURIComponent(entry.id)}`, { get, wait })
            await verifyPackage(pkg)
            communityPackages[entry.id] = pkg
            community.push(entry)
            listed.push(entry.id)
          } catch (error) {
            // (an item taken back meanwhile, or one that doesn't verify, holds up no release; a server that fails does)
            if (release && error.unfetched) throw error
            log(`skipped ${entry.id}: ${error.message}`)
          }
        }
        cursor = page.next
      } while (cursor)
      // Slatebox's own items are always on the list: an empty one is a fault, not a library with nothing in it
      if (!seen) throw new Error(`${origin} lists no library item at all`)
      fetched = true
    } catch (error) {
      if (release) throw error
      log(`Slatebox Cloud's catalog could not be read (${error.message}): the community items already in the snapshot are kept.`)
    }
  }
  // without Cloud this time, the community items the last snapshot held stay
  let kept = 0
  if (!fetched && old?.items) {
    for (const entry of old.items) {
      if (builtinIds.has(entry.id) || entry.origin === 'builtin') continue
      try {
        communityPackages[entry.id] = JSON.parse(await readFile(path.join(last, 'packages', `${entry.id}.slatebox.json`), 'utf8'))
        community.push(entry)
        kept += 1
      } catch { /* a package that is gone is left out */ }
    }
  }
  let cloudDid = null
  if (!offline) {
    try { cloudDid = await fetchJson(CLOUD_DID, { maxBytes: 64 * 1024, get, wait }) } catch (error) { if (release) throw error; log(`did.json could not be read (${error.message})`) }
  }
  if (!cloudDid && existsSync(path.join(last, 'cloud-did.json'))) cloudDid = JSON.parse(await readFile(path.join(last, 'cloud-did.json'), 'utf8'))
  await rm(path.join(out, 'packages'), { recursive: true, force: true })
  await mkdir(path.join(out, 'packages'), { recursive: true })
  const all = { ...packages, ...communityPackages }
  for (const [id, pkg] of Object.entries(all)) await writeFile(path.join(out, 'packages', `${id}.slatebox.json`), JSON.stringify(pkg) + '\n')
  const items = [...entries, ...community]
  // builtAt changes only when what the snapshot holds changes, so a rebuild with nothing new leaves the files as they were.
  // A release's always says when it was made: the image is refused when that is not its own build day (selfhost-image.yml).
  const sameAsBefore = !release && old && JSON.stringify(old.items) === JSON.stringify(items)
  const index = { format: SNAPSHOT_FORMAT, version: 1, builtAt: sameAsBefore ? old.builtAt : new Date().toISOString(), origin, items }
  await writeFile(path.join(out, 'index.json'), JSON.stringify(index, null, 2) + '\n')
  if (cloudDid) await writeFile(path.join(out, 'cloud-did.json'), JSON.stringify(cloudDid, null, 2) + '\n')
  await wholeSnapshot(out, listed)
  return { items: items.length, builtin: entries.length, community: community.length, kept, cloudDid: Boolean(cloudDid) }
}

// (realpath: started through a linked folder it would end with 0 and have done nothing)
if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  const args = process.argv.slice(2)
  const value = (name) => { const at = args.indexOf(name); return at >= 0 ? args[at + 1] : undefined }
  const result = await buildSnapshot({
    out: value('--out') ? path.resolve(value('--out')) : SNAPSHOT_DIR,
    ...(value('--last') ? { last: path.resolve(value('--last')) } : {}),
    origin: (value('--origin') || CLOUD).replace(/\/+$/, ''),
    offline: args.includes('--offline'),
    release: args.includes('--release'),
    log: (line) => console.error(`[library-snapshot] ${line}`),
  })
  console.log(`[library-snapshot] ${result.items} items (${result.builtin} built in, ${result.community} from the community${result.kept ? `, ${result.kept} kept from the last snapshot` : ''})${result.cloudDid ? ', with Cloud\'s did.json' : ''}`)
}
