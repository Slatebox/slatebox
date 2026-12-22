// Source guards for the server's access fixes. The behaviour itself is proven against a running
// app by server-access.live.test.mjs; these keep the shape from drifting back.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const app = fileURLToPath(new URL('../web/app/', import.meta.url))
const read = (path) => readFileSync(join(app, path), 'utf8')
const walk = (dir) => readdirSync(join(app, dir)).flatMap((name) => {
  const path = join(dir, name)
  return statSync(join(app, path)).isDirectory() ? walk(path) : /\.(m?js|jsx)$/.test(name) ? [path] : []
})
const server = walk('server')
const client = [...walk('imports'), ...walk('client')]

test('dead methods, routes and their files stay removed (nothing called them)', () => {
  for (const file of ['server/methods/svgImports.js', 'server/methods/tts.js', 'server/methods/youtube.js', 'server/methods/tags.js',
    'server/methods/humanticApi.js', 'imports/ui/components/profile/AiContext.jsx',
    'imports/ui/components/SimulateUrlAction.jsx']) {
    assert.equal(existsSync(join(app, file)), false, file)
  }
  const constants = read('imports/api/common/constants.js')
  for (const name of ['slates.archive', 'slates.echo', 'slates.getNonPublic', 'slates.scaleAndTranslate', 'slates.convertTextToPaths',
    'layouts.aiCalculate', 'themes.getPrivate', 'svgImports.aws', 'tts.textToSpeechUrl', 'youtube.urlToAudio', 'utils.createImage',
    'utils.clearBase64Cache', 'utils.getBase64CacheStats', 'stripe.deleteCustomer', 'googleDocs.createFolder', 'images.svgToPaths',
    // Retired 2026-11-24: the browser held a Google token in a cookie and sent it back. Google is the
    // enterprise integration now (google.*: the token sealed in the vault, never in a browser).
    'googleDocs.createAuthUrl', 'googleDocs.getToken', 'googleDocs.export',
    'images.searchGoogleImages', 'users.impersonate', 'users.getUserName', 'users.getTokenByEmailForTesting', 'humanticApi.fetch', 'tags.remove']) {
    assert.ok(!constants.includes(`'${name}'`), 'constant ' + name)
    for (const file of server) assert.ok(!read(file).includes(`'${name}'`), name + ' in ' + file)
  }
  assert.ok(!read('server/publications.js').includes('publications.collaborators,'), 'the unused collaborators publication')
  // No Google token in a browser cookie, and no page asks Google for one outside the integration.
  for (const file of client) assert.ok(!/slatebox_googleDocsToken|googleDocsCookieToken|react-oauth-popup|oauth2\/v1\/tokeninfo/.test(read(file)), file)
})

test('no guest shares a known password, and sign-up options cannot choose a team or plan', () => {
  for (const file of [...server, ...client]) assert.ok(!/anonUserPwd|'ANONYMOUS'/.test(read(file)), file)
  const accounts = read('server/common/accounts.js')
  assert.match(accounts, /attempt\.type === 'password' && attempt\.user\?\.isAnonymous/)
  assert.match(accounts, /const fields = trusted\.get\(\) \|\| \{\}/)
  assert.doesNotMatch(accounts, /suggested\.(orgId|planType|isAnonymous|isDemo)/)
  assert.match(read('server/startup.js'), /Accounts\.onCreateUser\(onCreateUser\)/)
})

test('a team claim counts only in the team the person is in', () => {
  const auth = read('imports/api/common/AuthManager.js')
  // the team's rows only; a person with no team holds no team claim (uberMensch is read on its own)
  assert.match(auth, /query = \{ userId, orgId: user\.orgId \}/)
  assert.match(auth, /if \(!user\?\.orgId\) return decideClaims\(\{ claims, isServerAdmin, mustBeInAll \}\)/)
  const orgs = read('server/methods/organizations.js')
  assert.doesNotMatch(orgs, /createdByUserId: opts\.createdByUserId|_id: opts\.createdByUserId/)
  const users = read('server/methods/users.js')
  assert.match(users, /claimIds\.includes\(CONSTANTS\.claims\.uberMensch\._id\)/)
  assert.doesNotMatch(users, /upd\.orgId = opts\.orgId/)
})

test('browser writes to shared collections need the writer\'s own row', () => {
  const rules = read('server/permissions.js')
  assert.doesNotMatch(rules, /Meteor\.userId\(\) === userId/)
  assert.doesNotMatch(rules, /IconPacks\.allow|Audit\.allow/)
  // Restated (P05a at the rebase): no browser writes the slates collection at all.
  assert.doesNotMatch(rules, /Slates\.allow/)
})

test('publications that take a slate check that the subscriber may read it', () => {
  const pubs = read('server/publications.js')
  for (const name of ['messages', 'comments', 'transcripts']) {
    const start = pubs.indexOf(`CONSTANTS.publications.${name},`)
    assert.ok(start > 0, name)
    assert.match(pubs.slice(start, start + 1400), name === 'comments' ? /await canReadComments\(this\.userId, slate, byLink\)/ : /canReadTalk\(/, name)
  }
  const forGuest = pubs.slice(pubs.indexOf('CONSTANTS.publications.orgUsersForGuest'))
  assert.doesNotMatch(forGuest.slice(0, 600), /opts\.orgId|emails: 1/)
})

test('server code never tests the promise of an async method or read', () => {
  for (const file of server) {
    const source = read(file)
    assert.doesNotMatch(source, /(if \(|= |!)Meteor\.call\(/, file)
    assert.doesNotMatch(source, /Meteor\.userAsync\(\)\.[a-zA-Z]/, file)
    assert.doesNotMatch(source, /\.fetchAsync\(\)\s*\.(map|filter|forEach)\(/, file)
  }
})

test('the upload route and image cache never take the process down', () => {
  const routes = read('server/sbImages.js')
  assert.match(routes, /process\.on\('unhandledRejection'/)
  assert.match(routes, /limits: \{ fileSize: MAX_UPLOAD_BYTES, files: 1/)
  assert.match(routes, /if \(!user\) return res\.status\(401\)/)
  assert.doesNotMatch(routes, /req\.query\.skipTimestamp|originalname\.split/)
})

// The upload route's errors, with the multer and express the app runs and the route's own limits:
// what the browser sent wrong is a 4xx, never a 500 (multer 2 added codes that do not start LIMIT_).
test('upload errors: every multer error is the request\'s fault (413 for size, 400 otherwise); SVG errors keep theirs', async () => {
  const { createRequire } = await import('node:module')
  const { once } = await import('node:events')
  const appRequire = createRequire(join(app, 'package.json'))
  const multer = appRequire('multer')
  const express = appRequire('express')
  const { uploadErrorResponse } = await import('../web/app/server/common/upload-errors.mjs')
  const { SvgRenderError } = await import('../web/app/server/common/render-svg.mjs')
  assert.match(read('server/sbImages.js'), /const answer = uploadErrorResponse\(error\)\n\s*if \(answer\) return res\.status\(answer\.status\)/)
  for (const code of ['LIMIT_PART_COUNT', 'LIMIT_FILE_COUNT', 'LIMIT_FIELD_KEY', 'LIMIT_FIELD_VALUE', 'LIMIT_FIELD_COUNT', 'LIMIT_UNEXPECTED_FILE',
    'MISSING_FIELD_NAME', 'LIMIT_FIELD_NESTING', 'LIMIT_FIELD_ARRAY_INDEX', 'INVALID_FIELD_NAME', 'STREAM_DESTROYED']) {
    assert.equal(uploadErrorResponse(new multer.MulterError(code))?.status, 400, code)
  }
  assert.equal(uploadErrorResponse(new multer.MulterError('LIMIT_FILE_SIZE'))?.status, 413)
  assert.deepEqual(['busy', 'failed', 'too-large', 'unreadable'].map((code) => uploadErrorResponse(new SvgRenderError(code, 'x'))?.status), [503, 503, 413, 415])
  assert.equal(uploadErrorResponse(new Error('disk full')), null, 'the server\'s own failures stay a logged 500')
  assert.equal(uploadErrorResponse(Object.assign(new Error('x'), { code: 'LIMIT_FILE_SIZE' })), null, 'only multer\'s own errors are the request\'s')

  // Real requests through the route's limits (smaller size limit, same shape)
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 1024, files: 1, fields: 10 } }).single('file')
  const server = express().post('/up', async (req, res) => {
    try {
      await new Promise((resolve, reject) => upload(req, res, (error) => (error ? reject(error) : resolve())))
      res.status(200).send(String(req.file?.size))
    } catch (error) {
      const answer = uploadErrorResponse(error)
      res.status(answer ? answer.status : 500).send(answer ? answer.text : 'The upload failed.')
    }
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    const send = async (parts) => {
      const form = new FormData()
      for (const [name, value, file] of parts) form.append(name, file ? new Blob([value]) : value, file ? 'a.png' : undefined)
      const res = await fetch(`http://127.0.0.1:${server.address().port}/up`, { method: 'POST', body: form })
      return [res.status, await res.text()]
    }
    assert.deepEqual(await send([['file', 'x'.repeat(10), true]]), [200, '10'])
    assert.deepEqual(await send([['file', 'x'.repeat(2048), true]]), [413, 'The file is larger than 20 MB.'])
    assert.deepEqual(await send([['file', 'a', true], ['file', 'b', true]]), [400, 'Send one file.'])
    assert.deepEqual(await send([['picture', 'a', true]]), [400, 'Send one file.'])
  } finally {
    server.close()
  }
})

const { unsafeKeyPath, unsafeModifierPath, guardHandlers, skipsArgumentGuard } = await import('../web/app/server/common/document-keys.mjs')

test('keys a browser refuses, and Mongo operators, are found at any depth', () => {
  assert.equal(unsafeKeyPath({ shareId: 'abc', nodes: [{ options: { text: 'a.b $x' } }] }), null)
  assert.equal(unsafeKeyPath({ shareId: { $regex: '^a' } }), 'shareId.$regex')
  assert.equal(unsafeKeyPath([{ name: 'x', $gt: 1 }]), '[0].$gt')
  assert.equal(unsafeKeyPath({ gather: { items: [{ 'a.b': 1 }] } }), 'gather.items[0].a.b')
  assert.equal(unsafeKeyPath({ k: { 'x\0': 1 } }), 'k.x\0')
  let deep = {}
  for (let i = 0; i < 100; i++) deep = { d: deep }
  assert.match(unsafeKeyPath(deep), /nested too deeply/)
  assert.equal(unsafeKeyPath({ when: new Date(), bytes: new Uint8Array(4) }), null)
  // A modifier's own operators and dotted paths are its syntax; its values are checked.
  assert.equal(unsafeModifierPath({ $set: { 'options.isPublic': true, 'profile.aiSettings': { a: 1 } } }), null)
  assert.equal(unsafeModifierPath({ $set: { text: { $gt: 1 } } }), '$set.text.$gt')
  assert.equal(unsafeModifierPath({ $set: { 'a.$where': 1 } }), '$set.a.$where')
  assert.equal(unsafeModifierPath({ text: 'replacement' }), null)
  assert.equal(unsafeModifierPath({ 'a.b': 1 }), 'a.b')
})

test('they are found whatever the names beside them are, in a value as it was read and as a server copies it', () => {
  const copied = (value) => {
    if (Array.isArray(value)) return value.map(copied)
    if (!value || typeof value !== 'object') return value
    const out = {}
    for (const key of Object.keys(value)) out[key] = copied(value[key])
    return out
  }
  for (const name of ['constructor', 'toString', 'hasOwnProperty', 'valueOf'])
    for (const as of [(value) => value, copied]) {
      const sent = (rest) => as(JSON.parse(`{"${name}":{"x":1}${rest}}`))
      assert.equal(unsafeKeyPath({ shareId: sent(',"$ne":null') }), 'shareId.$ne', name)
      assert.equal(unsafeKeyPath([sent(',"a":{"b.c":1}')]), '[0].a.b.c', name)
      assert.match(unsafeKeyPath(as(JSON.parse(`{"a":{"${name}":{"$ne":null}}}`))), /^a\..*\$ne$/, name)
      assert.equal(unsafeModifierPath({ $set: sent(',"a":{"$ne":null}') }), '$set.a.$ne', name)
      assert.equal(unsafeKeyPath(sent(',"a":1')), null, name)
    }
})

test('every method and publication handler refuses such arguments before it runs', () => {
  let ran = 0
  const handlers = { 'slates.get': function get(opts) { ran++; return this.who + opts.shareId }, '/slates/update': () => 'mutator', __dynamicImport: () => 'tree' }
  guardHandlers(handlers, { skip: skipsArgumentGuard, refuse: (name, path) => new Error(`refused ${name} ${path}`) })
  assert.equal(handlers['slates.get'].call({ who: 'me:' }, { shareId: 'abc' }), 'me:abc')
  assert.throws(() => handlers['slates.get'].call({}, { shareId: { $ne: null } }), /refused slates\.get \[0\]\.shareId\.\$ne/)
  assert.equal(ran, 1)
  assert.equal(handlers['/slates/update']({ $set: {} }), 'mutator')
  assert.equal(handlers.__dynamicImport({ 'Canvas.jsx': 1 }), 'tree')
  const once = handlers['slates.get']
  guardHandlers(handlers, { skip: skipsArgumentGuard, refuse: () => new Error('x') })
  assert.equal(handlers['slates.get'], once, 'a handler is wrapped once')
})

test('names are checked at every level, whatever an object is made of', () => {
  assert.equal(unsafeKeyPath(JSON.parse('{"a":[{"__proto__":{"x":1}}]}')), 'a[0].__proto__')
  assert.equal(unsafeModifierPath(JSON.parse('{"$set":{"a":{"__proto__":{"x":1}}}}')), '$set.a.__proto__')
  assert.equal(unsafeModifierPath({ $set: { 'a.__proto__.b': 1 } }), '$set.a.__proto__.b')
  // objects made in other ways
  const made = (from, own = {}) => Object.assign(Object.create(from), own)
  assert.equal(unsafeKeyPath({ shareId: made({}, { $ne: null }) }), 'shareId.$ne')
  assert.equal(unsafeKeyPath({ shareId: made({ $ne: null }) }), 'shareId.$ne')
  assert.equal(unsafeKeyPath([made([], { 'a.b': 1 })]), '[0].a.b')
  assert.equal(unsafeKeyPath({ shareId: made(new Date(), { $ne: null }) }), 'shareId.$ne')
  assert.equal(unsafeKeyPath({ shareId: made(new Uint8Array(2), { $ne: null }) }), 'shareId.$ne')
  assert.equal(unsafeModifierPath({ $set: { a: made({ $ne: null }) } }), '$set.a.$ne')
  // names people may type
  for (const name of ['constructor', 'prototype', 'toString', 'hasOwnProperty', 'valueOf']) {
    assert.equal(unsafeKeyPath({ a: [{ [name]: { x: 1 } }] }), null, name)
    assert.equal(unsafeKeyPath({ a: [{ [name]: { x: 1 }, $ne: null }] }), 'a[0].$ne', name)
    assert.equal(unsafeKeyPath({ a: { [name]: { $ne: null } } }), `a.${name}.$ne`, name)
    assert.equal(unsafeModifierPath({ $set: { [`options.${name}`]: { [name]: 1 } } }), null, name)
  }
})

// Meteor's own copy of a call's arguments and its own ids and decimals: the packages the app is built with, by their
// pinned versions.
const meteorPackages = join(homedir(), '.meteor/packages')
const noMeteor = !existsSync(join(meteorPackages, 'ejson')) && 'Meteor is not installed here'
function meteorTypes() {
  const versions = readFileSync(new URL('../web/app/.meteor/versions', import.meta.url), 'utf8')
  const dir = (name) => join(meteorPackages, name, new RegExp(`^${name}@(.+)$`, 'm').exec(versions)[1])
  const run = (files, given, gives) => {
    const source = files.map((file) => readFileSync(file, 'utf8').replace(/^import [^;]*;$/gm, '').replace(/^export (default \w+|\{[^}]*\});$/gm, '').replace(/^export /gm, '')).join('\n')
    return new Function(...Object.keys(given), `${source}\nreturn ${gives}`)(...Object.values(given))
  }
  const Base64 = { newBinary: (size) => new Uint8Array(size), encode: (bytes) => Buffer.from(bytes).toString('base64'), decode: (text) => new Uint8Array(Buffer.from(text, 'base64')) }
  const EJSON = run(['utils.js', 'stringify.js', 'ejson.js'].map((file) => join(dir('ejson'), 'os', file)), { Base64, Meteor: { _noYieldsAllowed: (f) => f() } }, 'EJSON')
  const { ObjectID } = run([join(dir('mongo-id'), 'os/id.js')], { EJSON, Random: {} }, 'MongoID')
  const npm = (name, of) => createRequire(join(dir(name), 'npm/node_modules/'))(of)
  const Decimal = run([join(dir('mongo-decimal'), 'os/decimal.js')], { EJSON, Decimal: npm('mongo-decimal', 'decimal.js').Decimal }, 'Decimal')
  return { EJSON, ObjectID, Decimal, mongodb: npm('npm-mongo', 'mongodb') }
}

test('arguments are checked as Meteor reads and copies them', { skip: noMeteor }, () => {
  const { EJSON } = meteorTypes()
  let got
  const handlers = { call(...args) { got = args } }
  guardHandlers(handlers, { refuse: () => new Error('refused') })
  const arrives = (read, text) => {
    got = null
    try { handlers.call(...read(text)) } catch {}
    return got !== null
  }
  // as a method reads them, and as a subscription or a server's own call copies them
  for (const read of [EJSON.parse, (text) => EJSON.clone(EJSON.parse(text)), (text) => EJSON.clone(EJSON.clone(EJSON.parse(text)))]) {
    for (const name of ['__proto__', 'constructor', 'prototype', 'toString', 'hasOwnProperty', 'valueOf', 'length', 'toJSONValue', 'typeName'])
      for (const value of ['{}', '[]', '{"x":1}', '{"$date":1}', '{"$binary":"AAAA"}'])
        for (const text of [`[{"a":{"${name}":${value},"$ne":null}}]`, `[[{"${name}":${value},"b":{"$ne":null}}]]`, `[{"${name}":{"b":${value},"$ne":null}}]`, `[{"$escape":{"${name}":${value},"$ne":null}}]`])
          assert.equal(arrives(read, text), false, text)
    assert.throws(() => handlers.call(...read('[{"a":{"$ne":null}}]')), /refused/)
    // ordinary arguments arrive whole
    const id = 'a'.repeat(24)
    handlers.call(...read(`[{"when":{"$date":5},"id":{"$type":"oid","$value":"${id}"},"cost":{"$type":"Decimal","$value":"1.5"},"bytes":{"$binary":"AQID"},"list":[{"constructor":"a","prototype":1}],"none":null}]`))
    const [{ when, id: oid, cost, bytes, list, none }] = got
    assert.deepEqual([when.getTime(), oid.valueOf(), cost.toString(), [...bytes], list, none], [5, id, '1.5', [1, 2, 3], [{ constructor: 'a', prototype: 1 }], null])
  }
})

test('dates, bytes, ids and decimals pass, as the types they are', { skip: noMeteor }, () => {
  const { ObjectID, Decimal, mongodb } = meteorTypes()
  const values = {
    when: new Date(), bytes: new Uint8Array([1, 2]), buffer: Buffer.from('a.$b'), id: new ObjectID('b'.repeat(24)), cost: Decimal('1.5'),
    row: new mongodb.ObjectId(), price: mongodb.Decimal128.fromString('1.5'), long: mongodb.Long.fromNumber(3), file: new mongodb.Binary(Buffer.from('a.$b')),
  }
  assert.equal(unsafeKeyPath([values]), null)
  assert.equal(unsafeModifierPath({ $set: { 'a.b': values }, $push: { list: values } }), null)
})

test('a refused argument is logged by method name and kind of key, never by the key a person typed', () => {
  const logged = []
  const handlers = { 'organizationSettings.save': () => 'saved' }
  guardHandlers(handlers, { refuse: () => new Error('refused'), log: (...parts) => logged.push(parts.join(' ')) })
  assert.throws(() => handlers['organizationSettings.save']({ name: 'x', 'k.Tuesday plan for Ada': 1 }))
  assert.throws(() => handlers['organizationSettings.save']({ name: 'x', gather: [{ '$Ada secret': 1 }] }))
  assert.throws(() => handlers['organizationSettings.save']({ name: 'x', ['Ada\0note']: 1 }))
  assert.equal(logged.length, 3)
  for (const line of logged) {
    assert.match(line, /^organizationSettings\.save /)
    assert.doesNotMatch(line, /Ada|Tuesday|secret|note/, 'the log carries a key: ' + line)
  }
})

test('nobody signs in, signs up or saves an account with the password every early guest shared', async () => {
  const { isSharedGuestPassword, attemptedPassword } = await import('../web/app/server/common/shared-guest-password.mjs')
  const shared = createHash('sha256').update('ANONYMOUS').digest('hex')
  assert.equal(isSharedGuestPassword('ANONYMOUS'), true)
  assert.equal(isSharedGuestPassword({ digest: shared, algorithm: 'sha-256' }), true)
  assert.equal(isSharedGuestPassword({ digest: shared.toUpperCase(), algorithm: 'sha-256' }), true)
  assert.equal(isSharedGuestPassword('anonymous1'), false)
  assert.equal(isSharedGuestPassword({ digest: createHash('sha256').update('Probe-pass-1').digest('hex'), algorithm: 'sha-256' }), false)
  assert.equal(isSharedGuestPassword(undefined), false)
  // The password of a sign-in, a sign-up and a reset, as accounts-password hands them to validateLoginAttempt.
  assert.deepEqual(attemptedPassword({ methodName: 'login', methodArguments: [{ user: { email: 'a@b.c' }, password: 'p1' }] }), 'p1')
  assert.deepEqual(attemptedPassword({ methodName: 'createUser', methodArguments: [{ email: 'a@b.c', password: 'p2' }] }), 'p2')
  assert.deepEqual(attemptedPassword({ methodName: 'resetPassword', methodArguments: ['token', 'p3'] }), 'p3')
  assert.equal(attemptedPassword({ methodName: 'login', methodArguments: [{ resume: 'token' }] }), undefined)
  const accounts = read('server/common/accounts.js')
  assert.match(accounts, /attempt\.type === 'password' && isSharedGuestPassword\(attemptedPassword\(attempt\)\)/)
  assert.match(accounts, /isSharedGuestPassword\(suggested\.password\)/)
  assert.match(read('server/methods/users.js'), /isSharedGuestPassword\(opts\.password\)/)
})

test('the argument guard is installed first, and the deny rules cover every browser-written collection', () => {
  const main = read('server/main.js')
  assert.ok(main.indexOf("import './argument-guard'") < main.indexOf("import './methods/"), 'argument guard after methods')
  const guard = read('server/argument-guard.js')
  assert.match(guard, /Meteor\.server\.method_handlers/)
  assert.match(guard, /Meteor\.server\.publish_handlers/)
  const rules = read('server/permissions.js')
  const allowed = [...rules.matchAll(/^([A-Za-z.]+)\.allow\(/gm)].map((m) => m[1])
  const denied = rules.slice(rules.indexOf('const unsafeWrites'), rules.indexOf('const unsafeWrites') + 600)
  for (const name of allowed) assert.ok(denied.includes(name), name + ' has an allow rule but no unsafe-key deny rule')
})

test('the signed hooks and the relay credential are separate, and a one-off AI request never reuses a credit', () => {
  assert.match(read('server/methods/auth.js'), /hookSignatureIsValid/)
  const ai = read('server/methods/openai.js')
  assert.match(ai, /if \(opts\.processImmediately\) opts = \{ \.\.\.opts, aid: undefined \}/)
  const prompt = ai.slice(ai.indexOf('methods.openai.fetchOriginalPrompt]'))
  assert.match(prompt.slice(0, 300), /check\(shareId, String\)[\s\S]*canReadComments\(user\._id, /)
  const welcome = ai.slice(ai.indexOf('methods.openai.welcome]'))
  assert.match(welcome.slice(0, 900), /checkConversationTarget\(user, \{ shareId, aid: slateAid \}\)/)
})

test('sharp reads caller bytes only after they are known to be raster; SVG is drawn in a child process', () => {
  for (const file of server) {
    const source = read(file)
    if (!/from 'sharp'/.test(source) || file.endsWith('render-svg.mjs')) continue
    assert.match(source, /isRasterImage\(/, file + ' hands caller bytes to sharp without a raster check')
  }
  assert.doesNotMatch(read('server/common/upload-kinds.mjs'), /from 'sharp'/)
  assert.match(read('server/methods/images.js'), /renderSvgToPng\(/)
})

test('metering, wallet and key methods need a signed-in person; budget methods need the uberMensch claim', () => {
  const meter = read('server/metering/meteor.js')
  const wallet = read('server/methods/wallet.js')
  const body = (source, name) => {
    const at = source.indexOf(name)
    assert.ok(at > 0, name)
    return source.slice(at, at + 700)
  }
  for (const name of ["'keys.list'", "'keys.save'", "'keys.remove'", "'meter.summary'"]) {
    assert.match(body(meter, name), /Meteor\.userAsync\(\)/, name)
  }
  assert.match(body(meter, "'keys.save'"), /keyOwnerFor\(user, input\.owner, true\)/)
  assert.match(meter, /if \(!user \|\| user\.isAnonymous\) throw new Meteor\.Error\('sign-in'/)
  // Restated (AI control S2): the uberMensch check is the one helper, permissions.js isInstanceAdmin.
  assert.match(meter, /import \{ isInstanceAdmin \} from '\.\.\/permissions'/)
  assert.match(meter, /function isUberMensch\(userId\) \{\n  return isInstanceAdmin\(userId\)/)
  assert.match(read('server/permissions.js'), /Permissions\.findOneAsync\(\{ userId, claimId: CONSTANTS\.claims\.uberMensch\._id \}/)
  for (const name of ["'meter.adminSummary'", "'meter.setBudget'"]) {
    assert.match(body(meter, name), /if \(!await isUberMensch\(/, name)
  }
  for (const name of ['wallet.createTopUp', 'wallet.refund', 'wallet.charges']) {
    assert.match(body(wallet, `[CONSTANTS.methods.${name}]`), /walletFor\(wallet, (true|false)\)/, name)
  }
  assert.match(wallet, /throw new Meteor\.Error\('sign-in', 'Sign in to use a balance\.'\)/)
  assert.match(wallet, /throw new Meteor\.Error\('team-admin'/)
  const daily = read('server/methods/daily.js')
  assert.doesNotMatch(daily, /generateAccessToken|daily\.createRoom/)
  assert.match(daily, /grant\.canStart/)
  const constants = read('imports/api/common/constants.js')
  for (const name of ['meter.summary', 'meter.adminSummary', 'meter.setBudget', 'wallet.createTopUp', 'wallet.confirmTopUp', 'wallet.refund',
    'wallet.charges', 'keys.save', 'keys.remove', 'keys.list', 'images.search', 'daily.join', 'daily.leave']) {
    assert.ok(constants.includes(`'${name}'`), name)
  }
})

test('uploads and server-made images go through one file store: the bucket when one is set, else the database', () => {
  // Two files read aws.cloudUrl without storing uploads: the instance descriptor reports whether a
  // bucket is set, and video posters keep their own database copy (/sbimages/) without one.
  const readsBucketOnly = new Set(['server/instance/describe.mjs', 'server/media/meteor.js', 'server/media/media-lookup.mjs'])
  for (const file of server) {
    if (file === 'server/common/fileStore.js' || file === 'server/common/s3Utils.js') continue
    assert.doesNotMatch(read(file), /from '(\.\.\/|\.\/)(common\/)?s3Utils'/, file + ' writes to S3 directly')
    if (!readsBucketOnly.has(file)) assert.doesNotMatch(read(file).replace(/^\s*\/\/.*$/gm, ''), /settings\.aws\??\.cloudUrl/, file + ' assumes files are in the bucket')
  }
  const store = read('server/common/fileStore.js')
  assert.match(store, /GridFSBucket/)
  assert.match(store, /Meteor\.settings\.aws\?\.imageBucket/)
  assert.match(read('server/sbImages.js'), /app\.get\(STORED_FILE_ROUTE/)
})
