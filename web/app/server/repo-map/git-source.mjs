// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// A public GitHub repository read the way `git clone` reads it, and nothing more than a map needs: the newest commit, its
// whole list of files (trees only, no contents), then the contents of the few files asked for by name.
//
// Why not the REST API or the tarball: the API answers 60 calls an hour to an address with no account, and the tarball
// carries the whole repository (measured 2026-12-18: supabase 711 MB, 66 s; torvalds/linux refused with 429). Git's own
// protocol (v2, `filter blob:none`, `deepen 1`) uses no API quota and gives linux's 97,000 paths in 3 MB and 1.5 s.
//
// Nothing here trusts the answer: one fixed host, the names already checked (repo-map/address.mjs), a redirect followed
// only to another repository of the same host (a renamed one), every body capped as it arrives, every object inflated
// with a ceiling, total bytes and time capped. Nothing is written to disk and no code of the repository is ever run.
import https from 'node:https'
import { createHash } from 'node:crypto'
import { inflateSync } from 'node:zlib'
import { publicLookup } from '../common/safe-fetch.mjs'
import { repoOf } from '../../imports/api/common/repo-map/address.mjs'

export const GIT_HOST = 'github.com'
export const GIT_LIMITS = Object.freeze({
  totalMs: 25000, // every request of one read together
  refsBytes: 64 * 1024,
  treeBytes: 24 * 1024 * 1024, // the trees' pack (linux: 3.2 MB)
  paths: 150000, // files listed
  folders: 100000, // folders walked
  entries: 1500000, // lines of folder lists read, again for each name a folder has
  depth: 40, // folders inside folders
  pathChars: 400,
  blobBytes: 40 * 1024 * 1024, // the contents' packs, all together, as they arrive
  objectBytes: 1024 * 1024, // one file, inflated: a larger one is left out
  inflatedBytes: 180 * 1024 * 1024, // everything inflated, all together
  batch: 1200, // files asked for in one request
  parallel: 2,
  objects: 200000, // in one answer (linux: 6,000 folders)
})

/** A repository that cannot be read: `code` is one of not_found, closed, empty, too_large, busy, offline, failed. */
export class SourceError extends Error {
  constructor(code, message = code, { retryAfter = 0, refused = false } = {}) {
    super(message)
    // busy: the seconds GitHub asked for, when it said
    this.retryAfter = retryAfter
    // GitHub's front doors turned the connection away, twice: the same wish, said without words
    this.refused = refused
    this.name = 'SourceError'
    this.code = code
  }
}

// ─── The wire: pkt-lines and the side band ───────────────────────────────────────────────────────
const pkt = (line) => `${(Buffer.byteLength(line) + 4).toString(16).padStart(4, '0')}${line}`
const FLUSH = '0000'
const DELIM = '0001'
const AGENT = 'agent=git/slatebox-map'

/** Every pkt-line of a body, until it ends or stops making sense: Buffers, or null for flush and delimiter. */
export function* pktLines(body) {
  let at = 0
  while (at + 4 <= body.length) {
    const size = parseInt(body.toString('latin1', at, at + 4), 16)
    if (!Number.isInteger(size)) return
    if (size < 4) {
      at += 4
      yield null
      continue
    }
    if (at + size > body.length) return
    yield body.subarray(at + 4, at + size)
    at += size
  }
}

/** The pack in a fetch answer (side band 1 after "packfile"), as far as it arrived; a server's fatal line throws. */
export function packOf(body) {
  const parts = []
  let inPack = false
  for (const line of pktLines(body)) {
    if (!line) continue
    if (!inPack) {
      const text = line.toString('latin1', 0, 64)
      if (text.startsWith('ERR ')) throw new SourceError('failed', 'GitHub refused the read.')
      inPack = text.trim() === 'packfile'
    } else if (line[0] === 1) parts.push(line.subarray(1))
    else if (line[0] === 3) throw new SourceError('failed', 'GitHub stopped the read.')
  }
  return Buffer.concat(parts)
}

const TYPES = { 1: 'commit', 2: 'tree', 3: 'blob', 4: 'tag' }
const oidOf = (type, data) => createHash('sha1').update(`${type} ${data.length}\0`).update(data).digest('hex')

/** What a delta makes of its base (copy and insert), or null when it does not add up or is too large. */
export function applyDelta(base, delta, maxBytes) {
  let at = 0
  const varint = () => {
    let n = 0
    let shift = 0
    for (;;) {
      if (at >= delta.length || shift > 35) return -1
      const b = delta[at++]
      n += (b & 0x7f) * 2 ** shift
      shift += 7
      if (!(b & 0x80)) return n
    }
  }
  const from = varint()
  const size = varint()
  if (from !== base.length || size < 0 || size > maxBytes) return null
  const out = Buffer.allocUnsafe(size)
  let put = 0
  while (at < delta.length) {
    const op = delta[at++]
    if (op & 0x80) {
      let offset = 0
      let length = 0
      for (let i = 0; i < 4; i++) if (op & (1 << i)) offset += delta[at++] * 2 ** (8 * i)
      for (let i = 0; i < 3; i++) if (op & (0x10 << i)) length += delta[at++] * 2 ** (8 * i)
      if (!length) length = 0x10000
      if (!(offset + length <= base.length) || !(put + length <= size)) return null
      base.copy(out, put, offset, offset + length)
      put += length
    } else {
      if (!op || at + op > delta.length || put + op > size) return null
      delta.copy(out, put, at, at + op)
      at += op
      put += op
    }
  }
  return put === size ? out : null
}

/**
 * Every object of a pack that can be read: Map<oid, { type, data }>. A pack cut short gives what came before the cut.
 * An object that says it is larger than maxObject, or inflates to another size than it says, ends the read there (where
 * the next one starts is only known by inflating this one); `budget.left` is the inflated bytes still allowed.
 */
export function readPack(pack, { maxObject = GIT_LIMITS.objectBytes, budget = { left: GIT_LIMITS.inflatedBytes }, deadline = Infinity, maxObjects = GIT_LIMITS.objects } = {}) {
  const objects = new Map()
  if (pack.length < 12 || pack.toString('latin1', 0, 4) !== 'PACK' || pack.readUInt32BE(4) !== 2) return objects
  const count = Math.min(pack.readUInt32BE(8), maxObjects)
  const byOffset = new Map()
  const waiting = []
  let at = 12
  for (let i = 0; i < count && at < pack.length; i++) {
    if (Date.now() > deadline) break
    const start = at
    let b = pack[at++]
    const type = (b >> 4) & 7
    let size = b & 15
    let shift = 4
    while (b & 0x80 && at < pack.length) {
      b = pack[at++]
      size += (b & 0x7f) * 2 ** shift
      shift += 7
    }
    let base = null
    if (type === 6) {
      b = pack[at++]
      let back = b & 0x7f
      while (b & 0x80 && at < pack.length) {
        b = pack[at++]
        back = (back + 1) * 128 + (b & 0x7f)
      }
      base = start - back
    } else if (type === 7) {
      base = pack.toString('hex', at, at + 20)
      at += 20
    } else if (!TYPES[type]) break
    // a large object is inflated only to find where it ends, and never past eight times the most a file may be
    if (size > maxObject * 8 || size > budget.left) break
    let got
    try {
      // (chunkSize: without it zlib keeps 16 KB for each object however small it is, and a repository of sixty thousand
      // one-file folders, a 1.5 MB pack, took 1.8 GB)
      got = inflateSync(pack.subarray(at), { info: true, maxOutputLength: Math.max(64, size), chunkSize: Math.max(64, Math.min(size + 1, 1024 * 1024)) })
    } catch {
      break
    }
    if (got.buffer.length !== size) break
    at += got.engine.bytesWritten
    budget.left -= size
    if (base !== null) {
      waiting.push({ start, base, delta: got.buffer })
      continue
    }
    const data = got.buffer
    byOffset.set(start, { type: TYPES[type], data })
    if (data.length <= maxObject) objects.set(oidOf(TYPES[type], data), byOffset.get(start))
  }
  // deltas, until a pass solves none (a delta of a delta waits for its base); each pass solves one level
  for (let pass = 0, left = waiting; left.length && pass < 60; pass++) {
    const next = []
    for (const d of left) {
      const from = typeof d.base === 'number' ? byOffset.get(d.base) : objects.get(d.base)
      if (!from) {
        next.push(d)
        continue
      }
      const data = applyDelta(from.data, d.delta, Math.min(maxObject, budget.left))
      if (!data) continue
      budget.left -= data.length
      byOffset.set(d.start, { type: from.type, data })
      objects.set(oidOf(from.type, data), byOffset.get(d.start))
    }
    if (next.length === left.length) break
    left = next
  }
  return objects
}

// ─── Trees ───────────────────────────────────────────────────────────────────────────────────────
// A name that is not one plain folder or file name is never joined into a path.
const CONTROL = /[\u0000-\u001f\u007f\u0080-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069\ufffd]/
export const plainName = (name) => Boolean(name) && name !== '.' && name !== '..' && !name.includes('/') && !name.includes('\\') && !CONTROL.test(name)

/** Every file of a commit: { paths: Map<path, oid>, truncated }. Links, submodules and odd names are left out. */
export function listFiles(objects, rootTree, limits = GIT_LIMITS) {
  const paths = new Map()
  let truncated = false
  let folders = 0
  let entries = 0
  const walk = (oid, dir, depth) => {
    if (++folders > limits.folders) {
      truncated = true
      return
    }
    const tree = objects.get(oid)
    if (tree?.type !== 'tree') {
      truncated = true
      return
    }
    const data = tree.data
    let at = 0
    while (at < data.length) {
      // (a large folder of things that are no files, under many names)
      if (++entries > limits.entries) {
        truncated = true
        return
      }
      const space = data.indexOf(32, at)
      const end = space < 0 ? -1 : data.indexOf(0, space)
      if (end < 0 || end + 21 > data.length) return
      const mode = data.toString('latin1', at, space)
      const name = data.toString('utf8', space + 1, end)
      const child = data.toString('hex', end + 1, end + 21)
      at = end + 21
      if (!plainName(name)) continue
      const path = dir ? `${dir}/${name}` : name
      if (path.length > limits.pathChars) continue
      if (mode === '40000') {
        // the same folder under many names (a tree bomb) ends at the count of paths, a deep one at the depth
        // (one whose folders hold no file at all ends at the count of folders)
        if (depth >= limits.depth || paths.size >= limits.paths || folders > limits.folders) truncated = true
        else walk(child, path, depth + 1)
      } else if (mode.startsWith('100')) {
        if (paths.size >= limits.paths) {
          truncated = true
          return
        }
        paths.set(path, child)
      }
    }
  }
  walk(rootTree, '', 0)
  return { paths, truncated }
}

// ─── The requests ────────────────────────────────────────────────────────────────────────────────
// a connection turned away or dropped before any answer is tried again, once and within the same deadline: GitHub's front
// doors do that now and then, and nothing has been read yet. Twice in a row may be GitHub saying that it is too much (refused).
const AGAIN = Object.freeze([600])
// GitHub counts new connections, so one reading keeps to two and uses them again
const AGENT_OF = new https.Agent({ keepAlive: true, maxSockets: 2, maxFreeSockets: 2, timeout: 15000 })
/** One POST to a repository's git address. → { status, location, body, cut } (cut: the body was longer than maxBytes) */
export async function gitPost(at, body, { waits = AGAIN, ...how }) {
  for (let n = 0; ; n++) {
    try {
      return await postOnce(at, body, how)
    } catch (error) {
      if (!error?.again || Date.now() + (waits[n] || 0) >= how.deadline) throw error
      if (n >= waits.length) throw new SourceError('offline', error.message, { refused: true })
      await new Promise((resolve) => { setTimeout(resolve, waits[n]) })
    }
  }
}
function postOnce({ owner, name }, body, { maxBytes, deadline, lookup = publicLookup(), request = https.request, agent = AGENT_OF }) {
  return new Promise((resolve, reject) => {
    const left = deadline - Date.now()
    if (left <= 0) return reject(new SourceError('too_large', 'Out of time.'))
    let timer = null
    let answered = false
    const done = (fn, value) => {
      clearTimeout(timer)
      fn(value)
    }
    const req = request({
      protocol: 'https:', host: GIT_HOST, port: 443, method: 'POST', path: `/${owner}/${name}.git/git-upload-pack`, lookup, agent,
      headers: {
        'user-agent': 'git/2.0 (slatebox-map)', 'git-protocol': 'version=2', 'content-type': 'application/x-git-upload-pack-request',
        accept: 'application/x-git-upload-pack-result', 'content-length': Buffer.byteLength(body),
      },
    }, (res) => {
      answered = true
      if (res.statusCode !== 200) {
        res.resume()
        const wait = Number(res.headers['retry-after'])
        return done(resolve, { status: res.statusCode, retryAfter: wait > 0 ? Math.min(wait, 86400) : 0, limited: res.headers['x-ratelimit-remaining'] === '0', location: res.headers.location || null, body: Buffer.alloc(0), cut: false })
      }
      const chunks = []
      let size = 0
      let cut = false
      const finish = () => done(resolve, { status: 200, location: null, body: Buffer.concat(chunks), cut })
      res.on('data', (chunk) => {
        if (cut) return
        size += chunk.length
        if (size > maxBytes) {
          cut = true
          finish()
          return res.destroy()
        }
        chunks.push(chunk)
      })
      res.on('end', finish)
      res.on('error', () => { if (!cut) done(reject, new SourceError('failed')) })
    })
    timer = setTimeout(() => {
      done(reject, new SourceError('too_large', 'Out of time.'))
      req.destroy()
    }, left)
    req.on('error', (error) => {
      const said = new SourceError(/ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ENETUNREACH|EHOSTUNREACH|ETIMEDOUT/.test(error?.code || '') ? 'offline' : 'failed', error?.message)
      said.again = !answered && /^(?:ECONNREFUSED|ECONNRESET|EPIPE)$/.test(error?.code || '')
      done(reject, said)
    })
    req.end(body)
  })
}

const refuse = ({ status, retryAfter = 0, limited = false }) => {
  // a repository that is private, deleted or never was: GitHub asks for a sign-in either way
  if (status === 401 || status === 404) return new SourceError('not_found')
  if (status === 429 || (status === 403 && (retryAfter || limited))) return new SourceError('busy', `GitHub answered ${status}.`, { retryAfter })
  // a repository GitHub has closed (a legal request, a breach of its terms)
  if (status === 403 || status === 451) return new SourceError('closed')
  return new SourceError('failed', `GitHub answered ${status}.`)
}

/**
 * The newest commit of a repository's default branch. → { owner, name, repo, sha, branch }
 * A renamed repository answers with its new name, read from the redirect (github.com only).
 */
export async function headOf(target, { deadline = Date.now() + 8000, post = gitPost, limits = GIT_LIMITS } = {}) {
  const ask = `${pkt('command=ls-refs\n')}${pkt(`${AGENT}\n`)}${DELIM}${pkt('symrefs\n')}${pkt('ref-prefix HEAD\n')}${FLUSH}`
  let at = repoOf(target.owner, target.name)
  if (!at) throw new SourceError('not_found')
  for (let hop = 0; hop < 3; hop++) {
    const res = await post(at, ask, { maxBytes: limits.refsBytes, deadline })
    if ([301, 302, 307, 308].includes(res.status)) {
      at = renamedTo(res.location)
      if (!at) throw new SourceError('not_found')
      continue
    }
    if (res.status !== 200) throw refuse(res)
    for (const line of pktLines(res.body)) {
      const m = line && line.toString('utf8').match(/^([0-9a-f]{40}) HEAD(?: symref-target:refs\/heads\/([^\s]{1,200}))?/)
      if (m) return { ...at, sha: m[1], branch: m[2] || null }
    }
    throw new SourceError('empty')
  }
  throw new SourceError('not_found')
}

/** The repository a redirect names, or null: GitHub's own host and a git address only. */
export function renamedTo(location) {
  let url
  try {
    url = new URL(String(location || ''), `https://${GIT_HOST}`)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' || url.host !== GIT_HOST || url.username || url.password) return null
  const m = url.pathname.match(/^\/([^/]+)\/([^/]+?)(?:\.git)?\/git-upload-pack$/)
  return m ? repoOf(m[1], m[2]) : null
}

const fetchAsk = (wants, extra = []) =>
  `${pkt('command=fetch')}${pkt(AGENT)}${DELIM}${['no-progress', 'ofs-delta', ...extra, ...wants.map((w) => `want ${w}`), 'done'].map((l) => pkt(`${l}\n`)).join('')}${FLUSH}`

/**
 * A repository's files at a commit. → { paths: Map<path, oid>, truncated, read(paths) }
 * read: the contents of these paths, in the order given until a limit is met. → { files: Map<path, text>, unread: [path] }
 */
export async function openRepo(at, { deadline = Date.now() + GIT_LIMITS.totalMs, post = gitPost, limits = GIT_LIMITS } = {}) {
  if (!/^[0-9a-f]{40}$/.test(at.sha)) throw new SourceError('failed')
  const budget = { left: limits.inflatedBytes }
  const res = await post(at, fetchAsk([at.sha], ['deepen 1', 'filter blob:none']), { maxBytes: limits.treeBytes, deadline })
  if (res.status !== 200) throw refuse(res)
  // (a folder of tens of thousands of files is one tree object of a few megabytes)
  const objects = readPack(packOf(res.body), { budget, deadline, maxObject: limits.treeBytes })
  const commit = objects.get(at.sha)
  const root = commit?.type === 'commit' ? commit.data.toString('latin1', 0, 64).match(/^tree ([0-9a-f]{40})/)?.[1] : null
  if (!root) throw new SourceError(res.cut ? 'too_large' : 'failed')
  const { paths, truncated } = listFiles(objects, root, limits)
  if (!paths.size) throw new SourceError('empty')

  async function read(wanted) {
    const files = new Map()
    const byOid = new Map()
    for (const p of wanted) {
      const oid = paths.get(p)
      if (oid) (byOid.get(oid) || byOid.set(oid, []).get(oid)).push(p)
    }
    const oids = [...byOid.keys()]
    const batches = []
    for (let i = 0; i < oids.length; i += limits.batch) batches.push(oids.slice(i, i + limits.batch))
    let left = limits.blobBytes
    const share = Math.ceil(limits.blobBytes / Math.max(1, Math.min(limits.parallel, batches.length)))
    const lane = async () => {
      while (batches.length && left > 0 && Date.now() < deadline) {
        const batch = batches.shift()
        // a batch that runs out of time is files not read (the map says how many). One that GitHub refuses ends the
        // reading: a map of half a repository would be kept and shown for weeks
        const answer = await post(at, fetchAsk(batch, ['filter blob:none']), { maxBytes: Math.min(left, share), deadline }).catch((error) => {
          if (error?.code === 'too_large') return null
          throw error
        })
        if (!answer) continue
        if (answer.status !== 200) throw refuse(answer)
        left -= answer.body.length
        let pack
        try {
          pack = packOf(answer.body)
        } catch {
          continue
        }
        for (const [oid, object] of readPack(pack, { budget, deadline, maxObject: limits.objectBytes })) {
          if (object.type !== 'blob' || !byOid.has(oid) || object.data.includes(0)) continue
          const text = object.data.toString('utf8')
          for (const p of byOid.get(oid)) files.set(p, text)
        }
      }
    }
    await Promise.all(Array.from({ length: limits.parallel }, lane))
    return { files, unread: wanted.filter((p) => !files.has(p)) }
  }
  return { paths, truncated, read }
}
