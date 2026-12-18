// /map reads strangers' repositories: the address, the one host, every limit, and what a hostile one sends.
import assert from 'node:assert/strict'
import test from 'node:test'
import { EventEmitter } from 'node:events'
import { constants, createDeflate } from 'node:zlib'
import { parseRepo, repoOf, sourceUrl } from '../web/app/imports/api/common/repo-map/address.mjs'
import { GIT_LIMITS, SourceError, applyDelta, gitPost, headOf, listFiles, openRepo, packOf, plainName, readPack, renamedTo } from '../web/app/server/repo-map/git-source.mjs'
import { answer, fakeGitHub, oid, pack, pkt, repository, treeOf } from './lib/fake-git.mjs'

const code = (want) => (error) => error instanceof SourceError && error.code === want

test('an address: what people paste, and nothing that could reach another place', () => {
  for (const ok of ['expressjs/express', 'github.com/expressjs/express', 'https://github.com/expressjs/express', 'https://www.github.com/expressjs/express.git', 'git@github.com:expressjs/express.git', 'https://github.com/expressjs/express/blob/master/lib/router.js#L4', ' expressjs/express/ ']) {
    assert.equal(parseRepo(ok)?.repo, 'expressjs/express', ok)
  }
  for (const bad of ['', 'express', 'https://gitlab.com/a/b', 'https://github.com.evil.test/a/b', 'https://github.com@evil.test/a/b', 'https://u:p@github.com/a/b', 'https://github.com:8443/a/b', 'a/..', 'a/.', '../etc', 'a/b%2f..', 'https://github.com/%2e%2e/b', 'a b/c', 'a/b\u0000', '-a/b', 'a--b-/c', 'a/<script>', 'javascript:alert(1)', 'file:///etc/passwd', 'http://169.254.169.254/latest/meta', 'x'.repeat(40) + '/b', 'a/' + 'b'.repeat(101), null, 7, {}]) {
    assert.equal(parseRepo(bad), null, String(bad))
  }
  assert.equal(repoOf('a', 'b.git'), null)
  assert.equal(sourceUrl('a/b', 'f'.repeat(40), 'x/"><script>.js', 3), `https://github.com/a/b/blob/${'f'.repeat(40)}/x/%22%3E%3Cscript%3E.js#L3`)
})

test('one request: github.com over https, a git address, no redirect followed, the body capped, the time capped', async () => {
  const seen = []
  const fake = ({ status = 200, chunks = [], hang = false, location }) => (options, onResponse) => {
    seen.push(options)
    const req = new EventEmitter()
    req.destroy = () => {}
    req.end = () => {
      if (hang) return
      const res = new EventEmitter()
      Object.assign(res, { statusCode: status, headers: { location }, resume() {}, destroy() { res.gone = true } })
      onResponse(res)
      for (const c of chunks) res.emit('data', c)
      res.emit('end')
    }
    return req
  }
  const at = repoOf('a', 'b')
  const ok = await gitPost(at, 'x', { maxBytes: 10, deadline: Date.now() + 1000, request: fake({ chunks: [Buffer.alloc(4)] }) })
  assert.equal(ok.body.length, 4)
  assert.deepEqual([seen[0].protocol, seen[0].host, seen[0].port, seen[0].method, seen[0].path], ['https:', 'github.com', 443, 'POST', '/a/b.git/git-upload-pack'])
  assert.equal(typeof seen[0].lookup, 'function', 'the address is looked up by the guard that refuses private networks')
  const cut = await gitPost(at, 'x', { maxBytes: 10, deadline: Date.now() + 1000, request: fake({ chunks: [Buffer.alloc(8), Buffer.alloc(8), Buffer.alloc(8)] }) })
  assert.equal(cut.cut, true)
  assert.ok(cut.body.length <= 10)
  const moved = await gitPost(at, 'x', { maxBytes: 10, deadline: Date.now() + 1000, request: fake({ status: 302, location: 'http://169.254.169.254/' }) })
  assert.equal(moved.status, 302)
  assert.equal(seen.length, 3, 'a redirect is answered, never followed here')
  await assert.rejects(gitPost(at, 'x', { maxBytes: 10, deadline: Date.now() + 30, request: fake({ hang: true }) }), code('too_large'))
  const dead = () => { const req = new EventEmitter(); req.destroy = () => {}; req.end = () => req.emit('error', Object.assign(new Error('x'), { code: 'ENOTFOUND' })); return req }
  await assert.rejects(gitPost(at, 'x', { maxBytes: 10, deadline: Date.now() + 1000, request: dead }), code('offline'))
})

test('a connection turned away is tried again, at most once and never past the deadline; an answer never is', async () => {
  const at = repoOf('a', 'b')
  let asked = 0
  const turnedAway = (times, code) => (_, answer) => {
    const req = new EventEmitter()
    req.destroy = () => {}
    req.end = () => {
      asked += 1
      if (asked <= times) return req.emit('error', Object.assign(new Error('x'), { code }))
      const res = new EventEmitter()
      Object.assign(res, { statusCode: 200, headers: {}, resume() {}, destroy() {} })
      answer(res)
      res.emit('data', Buffer.alloc(3))
      return res.emit('end')
    }
    return req
  }
  const ask = (request, more) => { asked = 0; return gitPost(at, 'x', { maxBytes: 10, deadline: Date.now() + 1000, waits: [1], request, ...more }) }
  assert.equal((await ask(turnedAway(1, 'ECONNREFUSED'))).body.length, 3)
  assert.equal(asked, 2)
  await assert.rejects(ask(turnedAway(9, 'ECONNRESET')), (e) => e.code === 'offline' && e.refused === true)
  assert.equal(asked, 2)
  await assert.rejects(ask(turnedAway(9, 'ENOTFOUND')), code('offline'))
  assert.equal(asked, 1, 'a name that is not found is not asked for again')
  await assert.rejects(ask(turnedAway(9, 'ECONNREFUSED'), { deadline: Date.now() + 100, waits: [5000] }), code('offline'))
  assert.equal(asked, 1)
})

test('a redirect is followed only to another repository of github.com', async () => {
  assert.equal(renamedTo('https://github.com/new/name.git/git-upload-pack')?.repo, 'new/name')
  for (const bad of ['http://github.com/new/name.git/git-upload-pack', 'https://evil.test/new/name.git/git-upload-pack', 'https://github.com:444/a/b.git/git-upload-pack', 'https://github.com/login', 'https://x@github.com/a/b.git/git-upload-pack', '//evil.test/a/b/git-upload-pack', '']) assert.equal(renamedTo(bad), null, bad)
  const real = repository({ 'a.js': '1' })
  const post = fakeGitHub({ 'old/name': { status: 301, location: 'https://github.com/new/name.git/git-upload-pack' }, 'new/name': real, 'x/away': { status: 302, location: 'https://evil.test/a/b.git/git-upload-pack' }, 'x/loop': { status: 301, location: 'https://github.com/x/loop.git/git-upload-pack' } })
  assert.deepEqual(await headOf({ owner: 'old', name: 'name' }, { post }), { owner: 'new', name: 'name', repo: 'new/name', sha: real.sha, branch: 'main' })
  await assert.rejects(headOf({ owner: 'x', name: 'away' }, { post }), code('not_found'))
  await assert.rejects(headOf({ owner: 'x', name: 'loop' }, { post }), code('not_found'))
  assert.ok(post.asked.filter((a) => a.repo === 'x/loop').length <= 3)
})

test('private or missing, empty, busy, broken: each said as what it is', async () => {
  const post = fakeGitHub({ 'a/busy': { status: 429 }, 'a/stop': { status: 403 }, 'a/broken': { status: 500 }, 'a/empty': { sha: null, objects: new Map() } })
  await assert.rejects(headOf({ owner: 'a', name: 'gone' }, { post }), code('not_found'))
  await assert.rejects(headOf({ owner: 'a', name: 'busy' }, { post }), code('busy'))
  await assert.rejects(headOf({ owner: 'a', name: 'stop' }, { post }), code('closed'), 'closed by GitHub, not a reason for everyone to wait')
  const slow = fakeGitHub({ 'a/b': { status: 403, retryAfter: 90 } })
  await assert.rejects(headOf({ owner: 'a', name: 'b' }, { post: slow }), (e) => e.code === 'busy' && e.retryAfter === 90)
  await assert.rejects(headOf({ owner: 'a', name: 'broken' }, { post }), code('failed'))
  await assert.rejects(headOf({ owner: 'a', name: 'empty' }, { post }), code('empty'))
  await assert.rejects(headOf({ owner: '..', name: 'x' }, { post }), code('not_found'))
})

test('a repository is read: its list of files, then the files asked for', async () => {
  const real = repository({ 'README.md': '# Hi', 'src/a.js': 'import "./b.js"', 'src/b.js': 'export {}', 'logo.png': 'a\0b' })
  const post = fakeGitHub({ 'a/b': real })
  const repo = await openRepo({ ...repoOf('a', 'b'), sha: real.sha }, { post })
  assert.deepEqual([...repo.paths.keys()].sort(), ['README.md', 'logo.png', 'src/a.js', 'src/b.js'])
  const got = await repo.read(['src/a.js', 'logo.png', 'nope.js', '../../etc/passwd'])
  assert.equal(got.files.get('src/a.js'), 'import "./b.js"')
  assert.deepEqual(got.unread, ['logo.png', 'nope.js', '../../etc/passwd'], 'a binary file and a path that is not in the tree are not read')
  await assert.rejects(openRepo({ ...repoOf('a', 'b'), sha: 'x; rm' }, { post }), code('failed'))
})

test('a pack that lies about sizes, or inflates without end, stops at its limits', () => {
  const bomb = Buffer.alloc(4 * 1024 * 1024)
  // says it is small: the inflater stops at what it says
  assert.equal(readPack(pack([{ type: 'blob', data: bomb, says: 100 }])).size, 0)
  // says what it is, past the most a file may be: dropped
  assert.equal(readPack(pack([{ type: 'blob', data: bomb }]), { maxObject: 1024 * 1024 }).size, 0)
  assert.equal(readPack(pack([{ type: 'blob', data: bomb }]), { maxObject: 1024 }).size, 0)
  // many of them: all together they stay inside the budget
  const budget = { left: 5 * 1024 * 1024 }
  const many = readPack(pack(Array.from({ length: 8 }, (_, i) => ({ type: 'blob', data: Buffer.alloc(1024 * 1024, i) }))), { maxObject: 2 * 1024 * 1024, budget })
  assert.equal(many.size, 5)
  assert.ok(budget.left >= 0)
  // claims four billion objects, is cut short, or is no pack at all
  assert.equal(readPack(pack([{ type: 'blob', data: Buffer.from('a') }], { count: 0xffffffff })).size, 1)
  const whole = pack([{ type: 'blob', data: Buffer.from('a') }, { type: 'blob', data: Buffer.from('bbbbbbbbbbbbbbbb') }])
  assert.equal(readPack(whole.subarray(0, whole.length - 6)).size, 1)
  for (const junk of [Buffer.alloc(0), Buffer.from('PACK'), Buffer.alloc(64, 255)]) assert.equal(readPack(junk).size, 0)
  assert.equal(readPack(whole, { deadline: Date.now() - 1 }).size, 0, 'out of time')
})

test('what inflates to more than it says is stopped while it inflates, not after', async () => {
  // 600 MB in half a megabyte, made a piece at a time so the test itself never holds it
  const squeeze = createDeflate({ level: constants.Z_BEST_SPEED })
  const squeezed = []
  squeeze.on('data', (d) => squeezed.push(d))
  const piece = Buffer.alloc(1024 * 1024)
  for (let i = 0; i < 600; i++) if (!squeeze.write(piece)) await new Promise((done) => { squeeze.once('drain', done) })
  await new Promise((done) => { squeeze.end(done) })
  const head = Buffer.alloc(13)
  head.write('PACK', 0, 'latin1')
  head.writeUInt32BE(2, 4)
  head.writeUInt32BE(1, 8)
  head[12] = (3 << 4) | 10 // a file of ten bytes
  const before = process.resourceUsage().maxRSS
  assert.equal(readPack(Buffer.concat([head, ...squeezed])).size, 0)
  assert.ok(process.resourceUsage().maxRSS - before < 150 * 1024, 'held what it inflated')
})

test('a delta stays inside its base and its size', () => {
  const base = Buffer.from('hello world')
  const good = Buffer.from([11, 5, 0x90, 5])
  assert.equal(applyDelta(base, good, 100).toString(), 'hello')
  assert.equal(applyDelta(base, Buffer.from([11, 5, 0x91, 200, 5]), 100), null, 'past the end of its base')
  assert.equal(applyDelta(base, Buffer.from([10, 5, 0x90, 5]), 100), null, 'another base')
  assert.equal(applyDelta(base, Buffer.from([11, 0xff, 0xff, 0xff, 0x7f, 0x90, 5]), 1000), null, 'larger than a file may be')
  assert.equal(applyDelta(base, good, 4), null, 'one byte more than a file may be')
  assert.equal(applyDelta(base, Buffer.from([11, 5, 0]), 100), null)
  assert.equal(applyDelta(base, Buffer.from([11, 9, 0x90, 5]), 100), null, 'fewer bytes than it says')
  const id = oid('blob', base)
  const solved = readPack(pack([{ type: 'blob', data: base }, { base: id, delta: good }]))
  assert.equal(solved.get(oid('blob', Buffer.from('hello'))).data.toString(), 'hello')
  assert.equal(readPack(pack([{ base: 'f'.repeat(40), delta: good }])).size, 0, 'a delta of nothing')
})

test('the error line of a fetch, and a stopped one', () => {
  assert.throws(() => packOf(pkt(Buffer.from('ERR access denied'))), code('failed'))
  assert.throws(() => packOf(Buffer.concat([pkt(Buffer.from('packfile\n')), pkt(Buffer.from([3, 65]))])), code('failed'))
  const data = pack([{ type: 'blob', data: Buffer.from('a') }])
  assert.deepEqual(packOf(answer(data)), data)
})

test('names that are no plain file name never join a path; links and submodules are left out', () => {
  for (const bad of ['', '.', '..', 'a/b', 'a\\b', 'a\u0000b', 'a\nb', 'a\u202eb', 'a\u2066b', '\ufffd']) assert.equal(plainName(bad), false, JSON.stringify(bad))
  const blob = oid('blob', Buffer.from('x'))
  const inner = treeOf([['100644', 'ok.js', blob]])
  const tree = treeOf([['100644', '..', blob], ['100644', 'a/../../etc/passwd', blob], ['120000', 'link', blob], ['160000', 'module', blob], ['40000', '..', oid('tree', inner)], ['40000', 'src', oid('tree', inner)], ['100755', 'run.sh', blob]])
  const objects = new Map([[oid('tree', tree), { type: 'tree', data: tree }], [oid('tree', inner), { type: 'tree', data: inner }]])
  assert.deepEqual([...listFiles(objects, oid('tree', tree)).paths.keys()], ['src/ok.js', 'run.sh'])
})

test('a tree bomb, a folder inside itself and a very deep tree end at the limits', () => {
  // ten names for the same folder, ten levels: 10^10 files in a few hundred bytes
  const objects = new Map()
  const blob = oid('blob', Buffer.from('x'))
  let at = treeOf(Array.from({ length: 10 }, (_, i) => ['100644', `f${i}`, blob]))
  objects.set(oid('tree', at), { type: 'tree', data: at })
  for (let level = 0; level < 10; level++) {
    const next = treeOf(Array.from({ length: 10 }, (_, i) => ['40000', `d${i}`, oid('tree', at)]))
    objects.set(oid('tree', next), { type: 'tree', data: next })
    at = next
  }
  const t = Date.now()
  const got = listFiles(objects, oid('tree', at), { ...GIT_LIMITS, paths: 5000 })
  assert.ok(got.paths.size <= 5000 && got.truncated)
  assert.ok(Date.now() - t < 2000)
  // one folder of many files
  const wide = treeOf(Array.from({ length: 20 }, (_, i) => ['100644', `f${i}`, blob]))
  const some = listFiles(new Map([[oid('tree', wide), { type: 'tree', data: wide }]]), oid('tree', wide), { ...GIT_LIMITS, paths: 5 })
  assert.equal(some.paths.size, 5)
  assert.equal(some.truncated, true)
  // and with no file in any of them, so the count of files never ends it
  at = Buffer.alloc(0)
  objects.set(oid('tree', at), { type: 'tree', data: at })
  for (let level = 0; level < 8; level++) {
    const next = treeOf(Array.from({ length: 10 }, (_, i) => ['40000', `d${i}`, oid('tree', at)]))
    objects.set(oid('tree', next), { type: 'tree', data: next })
    at = next
  }
  const t2 = Date.now()
  const hollow = listFiles(objects, oid('tree', at))
  assert.ok(hollow.truncated && !hollow.paths.size)
  assert.ok(Date.now() - t2 < 3000)
  let deep = treeOf([['100644', 'f', blob]])
  for (let i = 0; i < 200; i++) {
    objects.set(oid('tree', deep), { type: 'tree', data: deep })
    deep = treeOf([['40000', 'd', oid('tree', deep)]])
  }
  objects.set(oid('tree', deep), { type: 'tree', data: deep })
  const far = listFiles(objects, oid('tree', deep))
  assert.equal(far.paths.size, 0)
  assert.equal(far.truncated, true)
})
