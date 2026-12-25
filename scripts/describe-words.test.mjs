// describe finds a method by the words people use (2026-12-21). An agent asked for "a powerpoint" looks for
// "powerpoint": when describe answers with something else, the agent says Slatebox can't. Before this file, describe
// matched any letter run and listed by alphabet: of the 70 requests below it found 12, and of the phrases docs/conversation.md
// tells people to say, 1 of 26.
//
//   1. each plain request (describe-words.cases.mjs LIVE) finds its method, on the Cloud and the open source registry
//   2. so do the phrases docs/conversation.md promises, and the requests of the pick-rate eval (agent-pick-eval.mjs)
//   3. a question about who can open this slate is told whose step it is (ACCESS), and no other request is; security.set is
//      never the first answer to who can see something, no method is taken out, and ordinary requests keep their first answer
//   4. a WAITING request is tested from the day the first of its methods is in the registry
//   5. a request about a slate's people never finds slates.delete first, and one to delete the slate does; no request is slow to read
//   6. the package's copy of the search is the app's; the words name real methods and reach no tool list
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/describe-words.test.mjs
import './enterprise-resolve.mjs'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import test from 'node:test'
import { coreRegistry, fullRegistry } from './advertised-surface.mjs'
import { ACCESS, LIVE, NOT_ACCESS, NO_WORD_OF_SHARE, ORDINARY, ORDINARY_WITH_DESIGNS, PEOPLE_TAKEN_OFF, SLATE_THROWN_AWAY, WAITING, WHO_CAN_SEE } from './describe-words.cases.mjs'
import { PROMPTS } from './agent-pick-eval.mjs'
import { NOT_BY_AGENTS, OUTSIDE_THE_REGISTRY } from './agent-coverage.table.mjs'

const { buildClientManifest, describeClient, listedManifest, renderExecTool } = await import('../web/app/server/actions/client-render.mjs')
const { FIND_WORDS } = await import('../web/app/server/actions/find-words.mjs')
const { ACCESS_NEXT, askedWords, findMethods } = await import('../web/app/server/actions/describe-find.mjs')
const { inClient } = await import('../web/app/server/actions/studio-gate.mjs')
const local = await import('../packages/slatebox-mcp/src/describe.js')

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const cloud = buildClientManifest(fullRegistry('cloud'))
const core = buildClientManifest(coreRegistry())
// bound, and refused to every agent all the same (scripts/agent-coverage.table.mjs has each one's reason)
const refused = new Set(NOT_BY_AGENTS.flatMap(({ actions }) => actions.split(/\s+/).filter(Boolean)))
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
  assert.deepEqual([...LIVE, ...NOT_ACCESS].filter(([, wanted]) => wanted.some((name) => refused.has(name))), [], 'and one that does not refuse it')
  assert.deepEqual(missed(cloud, LIVE), [])
  assert.deepEqual(missed(core, LIVE), [])
  // and it is near the top, where an agent looks first: all but a few in the first five
  const low = missed(cloud, LIVE, 5)
  for (const line of low) t.diagnostic(`not in the first five: ${line}`)
  assert.ok(low.length <= 3, low.join('\n'))
})

const says = (manifest, input) => (describeClient(manifest, input).next ?? '').includes(ACCESS_NEXT)
const editions = [['cloud', cloud, 1], ['open source', core, 2]]

test('who can open this slate: the ordinary answer, and whose step it is', () => {
  assert.ok(ACCESS.length >= 60 && new Set(ACCESS).size === ACCESS.length, String(ACCESS.length))
  for (const [edition, manifest] of editions) for (const q of ACCESS) {
    const answer = describeClient(manifest, { q })
    assert.ok(answer.next?.endsWith(ACCESS_NEXT), `${edition}: ${q}: ${answer.next}`)
    assert.deepEqual(local.describeClient(manifest, { q }), answer, q)
  }
  // the order is the ordinary one: a word no method has, put at the end, makes most of these no request of access
  // (nothing is said), and the same methods come in the same order
  const order = (q) => findMethods(cloud.methods, q).map(({ name }) => name)
  const plain = ACCESS.filter((q) => !says(cloud, { q: `${q} zzqx` }))
  assert.ok(plain.length >= 40, String(plain.length))
  for (const q of plain) assert.deepEqual(order(q), order(`${q} zzqx`), q)
  // nothing is taken out: asked who can open a threat model, describe still finds the methods that read and draw one
  for (const q of ['make my threat model private', 'who can open this threat model slate', 'make this threat model public']) {
    assert.deepEqual(order(q).filter((name) => /^security\.(?:draw|get)$/.test(name)).sort(), ['security.draw', 'security.get'], q)
  }
  // what no method does, one person's access and a public slate made private included
  assert.match(ACCESS_NEXT, /a person changes this in the slate's Share dialog/)
  assert.match(ACCESS_NEXT, /No method makes a slate public, takes a public one back to private, lists who has access, or changes or removes one person/)
  assert.match(ACCESS_NEXT, /slates\.revokeInvite turns it off, and people added by name keep their access/)
  // and what is done another way: a slate in a shared project opens for the project's people
  assert.match(ACCESS_NEXT, /A slate in a shared project also opens for the project's people: projects\.access lists them and projects\.share changes them\.$/)
  for (const name of ['slates.issueInvite', 'slates.revokeInvite', 'projects.access', 'projects.share']) assert.ok(names(core).has(name) && !refused.has(name), name)
  // the sentence is true while these gaps are open: whoever closes one takes its words out of the sentence, and gives the new method its words
  for (const name of ['configureLink', 'get', 'configureMember']) assert.ok(OUTSIDE_THE_REGISTRY.some(({ kind, methods }) => kind === 'gap' && methods.split(/\s+/).includes(`slateAccess.${name}`)), `an agent can do slateAccess.${name} now: change ACCESS_NEXT`)
})

test('nothing else is told about the Share dialog, and an area\'s own search never is', () => {
  assert.ok(NO_WORD_OF_SHARE.length >= 60, String(NO_WORD_OF_SHARE.length))
  for (const [edition, manifest] of editions) for (const q of [...NOT_ACCESS, ...LIVE, ...ORDINARY].map(([q]) => q).concat(NO_WORD_OF_SHARE, WHO_CAN_SEE, PROMPTS.map(({ text }) => text.slice(0, 200)))) assert.equal(says(manifest, { q }), false, `${edition}: ${q}`)
  for (const area of ['courses', 'slates', 'security', 'invites']) for (const q of ['make it public', 'who can see this']) {
    assert.equal(says(cloud, { area, q }), false, `${area}: ${q}`)
    assert.deepEqual(local.describeClient(cloud, { area, q }), describeClient(cloud, { area, q }))
  }
  assert.equal(found(cloud, 'make my course public')[0], 'courses.publish')
  assert.deepEqual(missed(cloud, NOT_ACCESS, 5), [])
})

test('security.set is never the first answer to who can see or open something, and has no word for it', () => {
  for (const [edition, manifest] of editions) for (const q of [...WHO_CAN_SEE, ...ACCESS]) assert.notEqual(found(manifest, q)[0], 'security.set', `${edition}: ${q}`)
  // the rule holds whatever the method's words are, and the words promise nothing of the kind
  const worded = { ...cloud, methods: cloud.methods.map((method) => (method.name === 'security.set' ? { ...method, words: 'public private who can see open lock access visibility customer payment data' } : method)) }
  for (const q of [...WHO_CAN_SEE, ...ACCESS]) assert.notEqual(found(worded, q)[0], 'security.set', q)
  assert.doesNotMatch(FIND_WORDS['security.set'], /\b(?:public|private|who|see|open|lock|access|visib\w*|share|personal|sensitive|data)\b/)
  // and it still answers what it is for
  assert.equal(found(cloud, 'mark the customer data as encrypted')[0], 'security.set')
})

test('deleting the slate is never the first answer to a request about its people', () => {
  for (const [edition, manifest] of editions) {
    for (const q of [...PEOPLE_TAKEN_OFF, ...ACCESS, ...WHO_CAN_SEE]) {
      assert.ok(!['slates.delete', 'trash.purge', 'trash.purgeAll'].includes(found(manifest, q)[0]), `${edition}: ${q}`)
    }
    for (const q of SLATE_THROWN_AWAY) assert.equal(found(manifest, q)[0], 'slates.delete', `${edition}: ${q}`)
  }
  // it stays in the answer, second: nothing is taken out
  assert.equal(found(cloud, 'remove everyone from this board')[1], 'slates.delete')
  assert.deepEqual(findMethods(cloud.methods.filter(({ name }) => name === 'slates.delete'), 'remove everyone from this board').map(({ name }) => name), ['slates.delete'])
})

test('no request is slow to read, the first one a server is asked included', (t) => {
  const file = new URL('../web/app/server/actions/describe-find.mjs', import.meta.url).href
  // processor time, so a busy machine changes little; a new process each time, since the first request also prepares the patterns
  const script = `const { aboutThisSlatesAccess: read } = await import(${JSON.stringify(file)})
    const parts = ['who can see ', 'everyone my the other ', 'this slate ', 'the my our ', 'is it public private ', 'only a a a a ', 'a@', 'a@b.c ', '. ', 'let sam and ', 'remove the his her ', 'draw ', 'so that ', '" ']
    const took = (q) => { const from = process.cpuUsage(); read(q.slice(0, 200)); const { user, system } = process.cpuUsage(from); return (user + system) / 1000 }
    const first = took(parts[0].repeat(40))
    for (let i = 0; i < 4; i++) read('who can see this')
    let worst = 0
    for (const a of parts) for (const b of parts) for (const c of parts) { const q = (a + b + c).repeat(60); worst = Math.max(worst, Math.min(took(q), took(q), took(q))) }
    console.log(JSON.stringify({ first, worst }))`
  const runs = Array.from({ length: 5 }, () => JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8' })))
  const least = (key) => Math.min(...runs.map((run) => run[key]))
  t.diagnostic(`first ${least('first').toFixed(1)} ms, later at most ${least('worst').toFixed(1)} ms`)
  assert.ok(least('first') < 45, `the first request took ${least('first')} ms`)
  assert.ok(least('worst') < 20, `a request took ${least('worst')} ms`)
})

test('ordinary requests keep the first answer they had on 9b35291a2', () => {
  assert.ok(ORDINARY.length >= 60 && new Set(ORDINARY.map(([q]) => q)).size === ORDINARY.length, String(ORDINARY.length))
  for (const [edition, manifest, at] of editions) {
    const first = (listed) => ORDINARY.map(([q]) => [q, found(listed, q)[0]])
    // a server where the design studio is off lists none of its methods (listedManifest), and answers as it always has
    const off = listedManifest(manifest, (id) => inClient(id, () => false))
    assert.ok(off.methods.length < manifest.methods.length, edition)
    assert.deepEqual(first(off), ORDINARY.map((row) => [row[0], row[at] ?? row[1]]), `${edition}, designs off`)
    const here = ORDINARY_WITH_DESIGNS[edition]
    assert.deepEqual(first(manifest), ORDINARY.map((row) => [row[0], here[row[0]] ?? row[at] ?? row[1]]), edition)
  }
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
  // the wait ends by itself: a registry with the method but no words for it fails, and passes with them (an id and a
  // word nobody will build, so landing designs.start leaves this as it is)
  const id = 'designs.zzfixture'
  const withAction = (words) => ({ ...core, methods: [...core.methods, { ...core.methods[0], name: id, title: 'Start one', summary: 'Starts one on a slate.', words, tool: {} }] })
  const asked = [['zzposter', [id]]]
  assert.equal(missed(core, asked).length, 0, 'it waits')
  assert.equal(missed(withAction(null), asked).length, 1)
  assert.deepEqual(missed(withAction('zzposter flyer social post'), asked), [])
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
  // an action's own words (defineAction) or its line in FIND_WORDS, never both: one would be silently ignored
  for (const action of fullRegistry('cloud').list()) {
    assert.ok(!(action.words && Object.hasOwn(FIND_WORDS, action.id)), `${action.id} has words in both places: keep the action's own`)
    const method = cloud.methods.find(({ name }) => name === action.id)
    if (method) assert.equal(method.words ?? null, action.words ?? FIND_WORDS[action.id] ?? null, action.id)
  }
  assert.deepEqual(Object.keys(FIND_WORDS).filter((name) => refused.has(name)), [], 'words lead an agent to what it may do')
  const without = { ...cloud, methods: cloud.methods.map(({ words, ...method }) => method) }
  assert.equal(JSON.stringify(renderExecTool(cloud)), JSON.stringify(renderExecTool(without)))
  assert.equal(Object.hasOwn(describeClient(cloud, { methods: ['slates.create'] }).methods[0], 'words'), false)
})
