// describe finds a method by the words people use (2026-12-21). An agent asked for "a powerpoint" looks for
// "powerpoint": when describe answers with something else, the agent says Slatebox can't. Before this file, describe
// matched any letter run and listed by alphabet: of the 70 requests below it found 12, and of the phrases docs/conversation.md
// tells people to say, 1 of 26.
//
//   1. each plain request (describe-words.cases.mjs LIVE) finds its method, on the Cloud and the open source registry
//   2. so do the phrases docs/conversation.md promises, and the requests of the pick-rate eval (agent-pick-eval.mjs)
//   3. a WAITING request is tested from the day the first of its methods is in the registry
//   4. the package's copy of the search is the app's; the words name real methods and reach no tool list
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/describe-words.test.mjs
import './enterprise-resolve.mjs'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { coreRegistry, fullRegistry } from './advertised-surface.mjs'
import { LIVE, WAITING } from './describe-words.cases.mjs'
import { PROMPTS } from './agent-pick-eval.mjs'

const { buildClientManifest, describeClient, renderExecTool } = await import('../web/app/server/actions/client-render.mjs')
const { FIND_WORDS } = await import('../web/app/server/actions/find-words.mjs')
const { askedWords, findMethods } = await import('../web/app/server/actions/describe-find.mjs')
const { defineAction } = await import('../web/app/server/actions/registry.mjs')
const local = await import('../packages/slatebox-mcp/src/describe.js')

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const cloud = buildClientManifest(fullRegistry('cloud'))
const core = buildClientManifest(coreRegistry())
const names = (manifest) => new Set(manifest.methods.map((method) => method.name))
// what an agent reads: the methods shown whole, not the names in `more`
const found = (manifest, q) => describeClient(manifest, { q }).methods.map((method) => method.name)

/** The cases describe misses: ['words' found: ...]; only: the cases one of whose methods is here. */
export function missed(manifest, cases, within = 12) {
  const here = names(manifest)
  return cases.filter(([, wanted]) => wanted.some((name) => here.has(name))).flatMap(([q, wanted]) => {
    const got = found(manifest, q).slice(0, within)
    return got.some((name) => wanted.includes(name)) ? [] : [`"${q}" wants ${wanted.join(' or ')}; found ${got.slice(0, 4).join(', ') || 'nothing'}`]
  })
}

test('plain requests find their method, on Cloud and on the open source app', (t) => {
  assert.ok(LIVE.length >= 60, String(LIVE.length))
  assert.equal(new Set(LIVE.map(([q]) => q)).size, LIVE.length, 'no request twice')
  const unknown = LIVE.flatMap(([q, wanted]) => wanted.filter((name) => !names(cloud).has(name)).map((name) => `${q}: ${name}`))
  assert.deepEqual(unknown, [], 'every wanted method is one an agent can call')
  assert.deepEqual(missed(cloud, LIVE), [])
  assert.deepEqual(missed(core, LIVE), [])
  // and it is near the top, where an agent looks first: all but a few in the first five
  const low = missed(cloud, LIVE, 5)
  for (const line of low) t.diagnostic(`not in the first five: ${line}`)
  assert.ok(low.length <= 3, low.join('\n'))
})

// The phrases of the docs' "What to say" table, each with the tools its row names: the docs and describe can't disagree.
function docsPhrases(manifest) {
  const byTool = new Map(manifest.methods.map((method) => [method.tool.name, method.name]))
  return read('docs/conversation.md').split('\n').map((line) => line.split('|')).filter((cells) => cells.length === 5 && cells[1].includes('"')).flatMap((cells) => {
    const wanted = [...cells[3].matchAll(/`([a-z_]+)`/g)].map((m) => byTool.get(m[1])).filter(Boolean)
    return [...cells[1].matchAll(/"([^"]+)"/g)].map((m) => [m[1], wanted])
  })
}

test('the phrases docs/conversation.md tells people to say find the tools it names', () => {
  const phrases = docsPhrases(cloud)
  assert.ok(phrases.length >= 20, String(phrases.length))
  assert.deepEqual(phrases.filter(([, wanted]) => !wanted.length), [], 'every phrase names a tool that exists')
  assert.deepEqual(missed(cloud, phrases), [])
})

test('the pick-rate eval\'s requests find the methods that make them', () => {
  const draw = ['slates.create', 'slates.applyOperations', 'slates.importMermaid']
  const wanted = {
    diagram: draw, flowchart: draw, 'mind map': draw, whiteboard: draw, plan: draw,
    brainstorm: [...draw, 'ideas.start'], retro: [...draw, 'components.list', 'library.list'],
    presentation: ['presentations.create'], mermaid: ['slates.importMermaid'], collaborate: ['slates.create', 'slates.applyOperations', 'slates.issueInvite', 'invites.email'],
  }
  const cases = PROMPTS.map((prompt) => [prompt.text.slice(0, 200), wanted[prompt.intent]])
  assert.ok(cases.every(([, methods]) => methods), 'every intent has its methods')
  assert.deepEqual(missed(cloud, cases), [])
  assert.deepEqual(missed(core, cases), [])
})

test('words for what is being built wait, and are tested once its first method is here', (t) => {
  const here = names(cloud)
  const built = WAITING.filter(([, wanted]) => wanted.some((name) => here.has(name)))
  t.diagnostic(`${WAITING.length - built.length} requests wait for a method (3D, designs, pictures, get it made)`)
  assert.deepEqual(missed(cloud, built), [], 'the action that landed needs `words` (defineAction)')
  // the wait ends by itself: a registry with a poster method but no words for it fails, and passes with them
  const action = (words) => defineAction({
    id: 'designs.start', title: 'Start a design', description: 'Start a design on a slate.', toolset: 'exports', heldTool: true, kind: 'read', scope: 'slates:read', principals: ['person', 'agent'],
    mounts: { ddp: false, http: { method: 'GET', path: '/designs/start' } }, ...(words && { words }),
    input: { type: 'object', properties: {}, additionalProperties: false }, output: { type: 'object', properties: {} }, handler: async () => ({}),
  })
  const withAction = (words) => ({ ...core, methods: [...core.methods, { ...core.methods[0], name: 'designs.start', title: action(words).title, summary: action(words).description, words: action(words).words, tool: {} }] })
  const poster = WAITING.filter(([q]) => q === 'poster')
  assert.equal(poster.length, 1)
  assert.equal(missed(withAction(null), poster).length, 1)
  assert.deepEqual(missed(withAction('poster flyer social post'), poster), [])
})

test('the search: whole words, best first, half-typed words, and never silence', () => {
  assert.deepEqual(askedWords('Make me a slide deck, please'), ['slid', 'deck'])
  assert.deepEqual(askedWords('make a slate'), ['mak', 'a', 'slat'], 'only small words: they are all there is')
  assert.deepEqual(askedWords('brand colo' + 'urs'), askedWords('brand colors'), 'however it is spelled')
  const methods = [
    { name: 'account.get', title: 'Account', summary: 'Sprinto and a plan.' },
    { name: 'things.share', title: 'Share', summary: 'Shares it.', words: 'poster' },
    { name: 'things.print', title: 'Print', summary: 'On paper.' },
  ]
  const by = (q) => findMethods(methods, q).map((method) => method.name)
  assert.deepEqual(by('print it'), ['things.print'], 'not Sprinto')
  assert.deepEqual(by('sharing'), ['things.share'])
  assert.deepEqual(by('posters'), ['things.share'])
  assert.deepEqual(by('Print'), ['things.print'], 'its own title first')
  assert.deepEqual(by('sprin'), ['account.get'], 'a half-typed word')
  assert.deepEqual(by('zebra'), [])
  for (const input of [{ q: 'zebra qwertyuiop' }, { area: 'comments', q: 'zebra' }]) {
    const answer = describeClient(core, input)
    assert.deepEqual(answer.methods, [])
    assert.match(answer.next, /No method has those words\. Try other words, or describe\(\{\}\)/)
    assert.deepEqual(local.describeClient(core, input), answer)
  }
})

test('one search on every surface: the package\'s copy is the app\'s, byte for byte', () => {
  assert.equal(read('packages/slatebox-mcp/src/describe-find.js'), read('web/app/server/actions/describe-find.mjs'))
  for (const [q] of LIVE.slice(0, 20)) assert.deepEqual(local.describeClient(cloud, { q }), describeClient(cloud, { q }), q)
})

test('the words name real methods, and no tool list or instruction carries them', () => {
  for (const [id, words] of Object.entries(FIND_WORDS)) {
    assert.ok(names(cloud).has(id), `${id} is not a method an agent can call: drop its words`)
    assert.ok(typeof words === 'string' && words.length <= 400, id)
  }
  assert.equal(Object.keys(FIND_WORDS).length, cloud.methods.filter((method) => method.words).length)
  const without = { ...cloud, methods: cloud.methods.map(({ words, ...method }) => method) }
  assert.equal(JSON.stringify(renderExecTool(cloud)), JSON.stringify(renderExecTool(without)))
  assert.equal(Object.hasOwn(describeClient(cloud, { methods: ['slates.create'] }).methods[0], 'words'), false)
})
