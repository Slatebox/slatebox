// A GitHub that answers as git does (protocol v2), made of plain objects, for the tests of /map: packs, trees, deltas
// and whatever a hostile repository would send.
import { createHash } from 'node:crypto'
import { deflateSync } from 'node:zlib'

const KIND = { commit: 1, tree: 2, blob: 3 }
export const oid = (type, data) => createHash('sha1').update(`${type} ${data.length}\0`).update(data).digest('hex')
const head = (type, size) => {
  const out = []
  let first = (type << 4) | (size & 15)
  let rest = Math.floor(size / 16)
  while (rest) {
    out.push(first | 0x80)
    first = rest & 0x7f
    rest = Math.floor(rest / 128)
  }
  out.push(first)
  return Buffer.from(out)
}
/** entry: { type, data } | { base (oid), delta } | { raw } */
export function pack(entries, { count = entries.length } = {}) {
  const top = Buffer.alloc(12)
  top.write('PACK', 'latin1')
  top.writeUInt32BE(2, 4)
  top.writeUInt32BE(count, 8)
  return Buffer.concat([top, ...entries.map((e) => {
    if (e.raw) return e.raw
    if (e.base) return Buffer.concat([head(7, e.delta.length), Buffer.from(e.base, 'hex'), deflateSync(e.delta)])
    return Buffer.concat([head(KIND[e.type], e.says ?? e.data.length), deflateSync(e.data)])
  })])
}
export const pkt = (data) => Buffer.concat([Buffer.from((data.length + 4).toString(16).padStart(4, '0')), Buffer.from(data)])
export const answer = (packed) => {
  const out = [pkt(Buffer.from('packfile\n'))]
  for (let i = 0; i < packed.length; i += 60000) out.push(pkt(Buffer.concat([Buffer.from([1]), packed.subarray(i, i + 60000)])))
  return Buffer.concat([...out, Buffer.from('0000')])
}
export const treeOf = (rows) => Buffer.concat(rows.map(([mode, name, id]) => Buffer.concat([Buffer.from(`${mode} ${name}\0`), Buffer.from(id, 'hex')])))

/** files: { 'src/a.js': 'text' }. → { sha, objects: Map<oid, {type, data}> } */
export function repository(files) {
  const objects = new Map()
  const put = (type, data) => {
    const id = oid(type, data)
    objects.set(id, { type, data })
    return id
  }
  const build = (entries) => {
    const here = new Map()
    for (const [path, text] of entries) {
      const at = path.indexOf('/')
      if (at < 0) here.set(path, put('blob', Buffer.from(text)))
      else {
        const dir = path.slice(0, at)
        if (!Array.isArray(here.get(dir))) here.set(dir, [])
        here.get(dir).push([path.slice(at + 1), text])
      }
    }
    return put('tree', treeOf([...here].map(([name, v]) => (Array.isArray(v) ? ['40000', name, build(v)] : ['100644', name, v]))))
  }
  const root = build(Object.entries(files))
  return { sha: put('commit', Buffer.from(`tree ${root}\n\nx`)), objects }
}

/** repos: { 'owner/name': repository() | { status } | { location } }. → post(at, body, options), with .asked */
export function fakeGitHub(repos) {
  const asked = []
  const post = async (at, body) => {
    asked.push({ repo: at.repo, body: String(body) })
    const repo = repos[at.repo]
    if (!repo) return { status: 401, location: null, body: Buffer.alloc(0), cut: false }
    if (repo.status) return { status: repo.status, retryAfter: repo.retryAfter || 0, location: repo.location || null, body: Buffer.alloc(0), cut: false }
    const ok = (data) => ({ status: 200, location: null, body: data, cut: false })
    if (String(body).includes('command=ls-refs')) return ok(repo.sha ? Buffer.concat([pkt(`${repo.sha} HEAD symref-target:refs/heads/main\n`), Buffer.from('0000')]) : Buffer.from('0000'))
    const wants = [...String(body).matchAll(/want ([0-9a-f]{40})/g)].map((m) => m[1])
    const trees = String(body).includes('deepen 1')
    const list = [...repo.objects].filter(([id, o]) => (trees ? o.type !== 'blob' : wants.includes(id))).map(([, o]) => o)
    return ok(answer(pack(list)))
  }
  post.asked = asked
  return post
}
