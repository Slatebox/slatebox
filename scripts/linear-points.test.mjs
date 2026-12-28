// Every request Slatebox sends Linear, counted by Linear's published rule (linear.app/developers/rate-limiting): 0.1
// point a property, 1 an object, a list times its page size; a request over 10,000 points is always refused. The cycle
// board asked for 11,533 until December 2026. A page grown too large, or a new request that is, turns this red; the
// stand-in the other Linear tests use refuses such a request too, as Linear does.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/linear-points.test.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import L2 from '../enterprise/recipes/linear-cycle-board/index.mjs'
import { CYCLE_ISSUES, NOW, ORG, TEAMS, uuid } from '../enterprise/recipes/_linear/fixtures/acme.mjs'
import { VIEWER_QUERY } from '../enterprise/server/linear/linear.mjs'
import { RECIPE_BUDGETS } from '../enterprise/server/recipes/budgets.mjs'
import { createVendor } from '../enterprise/server/recipes/vendors/linear/index.mjs'
import { LINEAR_RECIPE_LIMITS, QUERIES, createLinearRecipeSession } from '../enterprise/server/recipes/vendors/linear/session.mjs'
import { fakeLinear } from './fakes/linear-api.mjs'
import { LINEAR_MAX_POINTS, pointsOf } from './fakes/linear-points.mjs'
import { createRecipeWorld } from './fakes/recipe-world.mjs'

// Room under Linear's 10,000 for a field or two, and for a rule we read slightly wrong.
const OUR_MAX_POINTS = 9000
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const HUNDRED_A_PAGE = QUERIES.activeCycle.replace(/issues\(first: \d+/, 'issues(first: 100')

test('the count is Linear\'s rule: 0.1 a property, 1 an object, a list times its page size, 50 when it names none', () => {
  assert.equal(pointsOf('query A { viewer { id name } }'), 2) // 1.2, rounded up
  assert.equal(pointsOf('query B { teams(first: 10) { nodes { id } } }'), 11) // 10 x 1.1
  assert.equal(pointsOf('query C { teams { nodes { id } } }'), 55)
  assert.equal(pointsOf('query D($n: Int!) { teams(first: $n, filter: { a: { first: 9 }, b: "}(" }) { nodes { id } } }', { n: 20 }), 22)
  assert.equal(pointsOf('query E { teams(first: 10) { nodes { id issues(first: 10) { nodes { id } } } } }'), 121) // 10 x (1.1 + 11)
})

for (const [name, query] of Object.entries({ ...QUERIES, viewer: VIEWER_QUERY })) {
  test(`${name} is under ${OUR_MAX_POINTS} points`, () => {
    const points = pointsOf(query)
    assert.ok(points > 0 && points < OUR_MAX_POINTS, `${points} points`)
  })
}

test('those are all the requests there are: nothing else in the app sends Linear one', () => {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const files = execFileSync('git', ['grep', '-lE', 'api\\.linear\\.app/graphql|LINEAR_GRAPHQL', '--', 'enterprise', 'web/app/server', 'web/app/imports', 'packages'], { cwd: root, encoding: 'utf8' })
    .split('\n').filter((f) => /\.(m?js|jsx|ts|tsx|cjs)$/.test(f) && !/\/generated\//.test(f)).sort()
  assert.deepEqual(files, ['enterprise/server/linear/linear.mjs', 'enterprise/server/recipes/vendors/linear/session.mjs'])
  // in the session every request goes through gql(), and names one of QUERIES (issuesQuery answers with one)
  const session = read('enterprise/server/recipes/vendors/linear/session.mjs')
  assert.equal(session.match(/fetch\(endpoint/g).length, 1)
  const asked = [...session.matchAll(/await gql\('\w+', ([^\n]*)/g)].map((m) => m[1])
  assert.ok(asked.length >= 10, `${asked.length} requests found`)
  for (const what of asked) assert.match(what, /^(?:QUERIES\.|initiatives \? QUERIES\.\w+ : QUERIES\.|query, variables\))/)
  const connect = read('enterprise/server/linear/linear.mjs')
  assert.equal(connect.match(/endpoints\.graphql/g).length, 1)
  assert.match(connect, /JSON\.stringify\(\{ query: VIEWER_QUERY \}\)/)
})

test('a cycle asked for 100 issues at a time is over the limit, and the stand-in refuses it as Linear does', async () => {
  assert.equal(pointsOf(HUNDRED_A_PAGE), 11533)
  assert.ok(11533 > LINEAR_MAX_POINTS)
  const answer = await fakeLinear().fetch('https://api.linear.app/graphql', { headers: {}, body: JSON.stringify({ query: HUNDRED_A_PAGE, variables: { team: TEAMS.ENG.id } }) })
  assert.equal(answer.status, 400)
})

test('a cycle of 600 issues is still read whole, with every blocker', async () => {
  const cycleIssues = Array.from({ length: 601 }, (_, n) => ({ ...structuredClone(CYCLE_ISSUES[n % CYCLE_ISSUES.length]), id: uuid(20000 + n), identifier: `ENG-${2000 + n}` }))
  const read600 = async (list) => {
    const fake = fakeLinear({ cycleIssues: list })
    const got = await createLinearRecipeSession({ userId: 'u1', tokenFor: async () => 'tok', fetch: fake.fetch }).activeCycle(TEAMS.ENG.id)
    return { ...got, calls: fake.calls.length }
  }
  const whole = await read600(cycleIssues.slice(0, 600))
  assert.deepEqual(whole.cycle.issues.map((i) => i.identifier), cycleIssues.slice(0, 600).map((i) => i.identifier))
  assert.equal(whole.cycle.issues.filter((i) => i.blockedBy.length).length, cycleIssues.slice(0, 600).filter((i) => i.inverseRelations.nodes.some((r) => r.type === 'blocks')).length)
  assert.equal(whole.complete, true)
  assert.equal(whole.calls, LINEAR_RECIPE_LIMITS.cyclePages)
  // five teams of that size are what the recipe says it may ask, and within its run's budget
  const most = L2.manifest.configSchema.properties.teams.maxItems * whole.calls
  assert.equal(L2.manifest.cost.vendorCallsPerRun[1], most)
  assert.ok(most <= RECIPE_BUDGETS[L2.manifest.cost.class].vendorCalls)
  const more = await read600(cycleIssues)
  assert.equal(more.cycle.issues.length, 600)
  assert.equal(more.complete, false, 'and the 601st is said to be missing, as before')
})

test('when Linear refuses a request, the run says so in words, not only that it failed', async () => {
  const runWith = async (message) => {
    const fetch = async () => ({ status: 400, ok: false, text: async () => JSON.stringify({ errors: [{ message, extensions: { code: 'INPUT_ERROR' } }] }) })
    const vendor = createVendor({ accountOf: async () => ({ status: 'active', organizationId: ORG }), tokenFor: async () => 'tok', fetch, deliveries: { claim: async () => true }, later: (fn) => fn() })
    const w = createRecipeWorld({ recipes: [L2], realVendors: { linear: vendor }, now: NOW })
    const ana = w.person('ana')
    const { recipe } = await w.service.create(ana, w.projects.addDrive({ ownerId: 'ana', name: 'Engineering' }), { recipeId: 'linear-cycle-board', config: { teams: [TEAMS.ENG.id] } })
    await w.service.activate(ana, recipe.instanceId)
    const [first] = await w.drain()
    assert.equal(first.state, 'failed')
    return JSON.stringify(first.run)
  }
  const size = await runWith('Query too complex')
  assert.match(size, /Slatebox asked Linear for too much at once, and Linear refused\. That is a fault in Slatebox, not in your settings\./)
  assert.doesNotMatch(size, /The run failed\./)
  assert.match(await runWith('Entity not found: Team'), /A team this recipe reads may be gone, or closed to you now: look at its settings\./)
})
