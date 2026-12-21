// The roster readers follow a list to its real end (server/roster/oneroster-client.mjs, clever.mjs, classlink.mjs,
// oneroster-csv.mjs): whatever page size the server gives, by its total, its Link header or an empty page. A list whose
// end is never reached is counted in skipped, and one that is no list at all fails the read. A sync that skipped a list
// removes nobody (scripts/roster-safety.test.mjs).
import test from 'node:test'
import assert from 'node:assert/strict'
import { createOneRosterClient } from '../web/app/server/roster/oneroster-client.mjs'
import { createCleverClient } from '../web/app/server/roster/clever.mjs'
import { createClassLinkProxy } from '../web/app/server/roster/classlink.mjs'
import { parseCsv, readOneRosterZip } from '../web/app/server/roster/oneroster-csv.mjs'
import { ENROLLMENTS, MANIFEST, sampleZip } from './fixtures/roster/oneroster-sample.mjs'

const answer = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } })
const BASE = 'https://sis.example.org/ims/oneroster/rostering/v1p2'
/**
 * A OneRoster server with 250 enrollments. size: the most it gives a page; total: whether it says how many there are;
 * page(n, u): another answer for the nth page of enrollments, or nothing for the ordinary one.
 */
function server({ size = 100, total = true, link = false, count = 250, page = () => null } = {}) {
  const asked = []
  const rows = Array.from({ length: count }, (_, i) => ({ sourcedId: `e${i}`, role: 'student', class: { sourcedId: 'k' }, user: { sourcedId: 'u' } }))
  const fetch = async (url) => {
    const u = new URL(url)
    if (u.pathname.endsWith('/token')) return answer({ access_token: 't' })
    const name = u.pathname.split('/').pop()
    const all = name === 'enrollments' ? rows : name === 'users' ? [{ sourcedId: 'u', role: 'student', givenName: 'Maya' }] : []
    const offset = Number(u.searchParams.get('offset') || 0)
    if (name === 'enrollments') {
      asked.push(offset)
      const other = page(asked.length, u)
      if (other) return other
    }
    const some = all.slice(offset, offset + Math.min(size, Number(u.searchParams.get('limit') || 100)))
    const next = new URL(url)
    next.searchParams.set('offset', String(offset + some.length))
    return answer({ [name]: some }, 200, { ...(total && { 'x-total-count': String(all.length) }), ...(link && { link: offset + some.length < all.length ? `<${next}>; rel="next", <${BASE}/x>; rel="last"` : `<${BASE}/x>; rel="first"` }) })
  }
  return { asked, rows, client: createOneRosterClient({ baseUrl: BASE, clientId: 'id', clientSecret: 's', fetch, sleep: async () => {} }) }
}
const read = async (options) => {
  const made = server(options)
  const roster = await made.client.read()
  return { ...made, count: roster.enrollments.length, skipped: roster.skipped }
}

test('OneRoster: every page is read, whatever size the server gives, with and without a total or a Link header', async () => {
  for (const size of [100, 50, 7, 1, 1000]) {
    for (const how of [{ total: true }, { total: false }, { total: false, link: true }, { total: true, link: true }]) {
      const out = await read({ size, ...how })
      assert.deepEqual([out.count, out.skipped], [250, 0], JSON.stringify({ size, ...how }))
    }
  }
  // a list that ends exactly on a page, and an empty one
  assert.deepEqual([(await read({ count: 200, total: false })).count, (await read({ count: 0 })).skipped, (await read({ count: 0, total: false })).skipped], [200, 0, 0])
})

test('OneRoster: a list whose end is never reached does not count as whole', async () => {
  const cases = {
    'an empty page before the total': { page: (n) => n === 2 && answer({ enrollments: [] }, 200, { 'x-total-count': '250' }) },
    'the same page again': { total: false, page: (n) => n > 1 && answer({ enrollments: Array.from({ length: 100 }, (_, i) => ({ sourcedId: `e${i}` })) }) },
    'a server that ignores offset': { total: true, page: () => answer({ enrollments: Array.from({ length: 100 }, (_, i) => ({ sourcedId: `e${i}` })) }, 200, { 'x-total-count': '250' }) },
    'no such list': { page: () => answer({}, 404) },
    'no such page': { total: false, page: (n) => n === 3 && answer({}, 404) },
    'a next page on another server': { total: false, page: (n) => n === 1 && answer({ enrollments: [{ sourcedId: 'e0' }] }, 200, { link: '<https://elsewhere.example/ims/oneroster/rostering/v1p2/enrollments?offset=1>; rel="next"' }) },
  }
  for (const [name, options] of Object.entries(cases)) assert.equal((await read(options)).skipped, 1, name)
  // the token never goes to that other server
  const seen = []
  const client = createOneRosterClient({ baseUrl: BASE, clientId: 'id', clientSecret: 's', fetch: async (url) => {
    seen.push(new URL(url).host)
    return url.includes('/token') ? answer({ access_token: 't' }) : answer({ enrollments: [{ sourcedId: 'e0' }] }, 200, { link: '<https://elsewhere.example/ims/oneroster/rostering/v1p2/enrollments?offset=1>; rel="next"' })
  } })
  await client.all('enrollments')
  assert.deepEqual([...new Set(seen)], ['sis.example.org'])
})

test('OneRoster: a page that fails, or an answer with no list in it, fails the read', async () => {
  for (const page of [(n) => n === 3 && answer({}, 500), () => answer({}), () => answer({ enrollments: null }), () => answer({ error: 'maintenance' }), () => new Response('<html>', { status: 200 })]) {
    await assert.rejects(read({ page }), (error) => error.code === 'roster_unreachable')
  }
})

test('Clever: a next page that cannot be followed ends the list early; an answer with no list fails the read', async () => {
  const clever = (users) => createCleverClient({ token: 't', fetch: async (url) => {
    const path = url.replace('https://api.clever.com', '')
    if (path.startsWith('/v3.1/users')) return answer(users(path))
    return answer({ data: path.startsWith('/v3.1/districts') ? [{ data: { id: 'd' } }] : [] })
  } }).read()
  const person = (id) => ({ data: { id, name: { first: 'Maya' }, roles: { student: {} } } })
  const next = (uri) => [{ rel: 'self', uri: '/v3.1/users' }, { rel: 'next', uri }]
  const two = (uri) => clever((path) => (path.includes('starting_after') ? { data: [person('b')] } : { data: [person('a')], links: next(uri) }))
  for (const uri of ['/v3.1/users?limit=1000&starting_after=a', 'https://api.clever.com/v3.1/users?limit=1000&starting_after=a']) {
    const out = await two(uri)
    assert.deepEqual([out.users.length, out.skipped], [2, 0], uri)
  }
  for (const uri of ['/v4/users?starting_after=a', 'https://elsewhere.example/v3.1/users', null, '/v3.1/users?limit=1000']) assert.equal((await two(uri)).skipped, 1, String(uri))
  for (const body of [{}, { data: null }, { data: { users: [] } }]) await assert.rejects(clever(() => body), (error) => error.code === 'clever_unreachable')
})

test('ClassLink: a list of districts in a shape we do not know is a failure, never an empty list', async () => {
  const districts = (body) => createClassLinkProxy({ apiKey: 'k', fetch: async () => answer(body) }).districts()
  assert.deepEqual(await districts([]), [])
  assert.deepEqual(await districts({ applications: [] }), [])
  assert.equal((await districts([{ tenant_id: 1, application_id: 2 }])).length, 1)
  for (const body of [{}, { data: [] }, { applications: null }, null, 'ok']) await assert.rejects(districts(body), (error) => error.code === 'classlink_unreachable')
})

test('an uploaded file that did not come whole: a list its manifest names is missing, or a line is cut short', () => {
  assert.equal(readOneRosterZip(sampleZip()).roster.skipped, 0)
  assert.equal(readOneRosterZip(sampleZip({ version: '1.2' })).roster.skipped, 0)
  assert.equal(readOneRosterZip(sampleZip({ overrides: { 'academicSessions.csv': null } })).roster.skipped, 1)
  assert.equal(readOneRosterZip(sampleZip({ overrides: { 'academicSessions.csv': null, 'manifest.csv': MANIFEST('1.1').replace('file.academicSessions,bulk', 'file.academicSessions,absent') } })).roster.skipped, 0)
  assert.equal(readOneRosterZip(sampleZip({ overrides: { 'enrollments.csv': ENROLLMENTS.slice(0, ENROLLMENTS.indexOf('e6') + 9) } })).roster.skipped, 1)
  assert.equal(readOneRosterZip(sampleZip({ overrides: { 'enrollments.csv': ENROLLMENTS.trimEnd() } })).roster.skipped, 0, 'a whole last line without a line break')
  assert.throws(() => parseCsv('a,b\n1,"cut o'), /cut off/)
})
