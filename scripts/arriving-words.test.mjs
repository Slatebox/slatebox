// The words a person arrives at a slate with (/canvas/<slate>?prompt=…, a partner's /ai/…) never touch a slate that has
// notes: the page does not run them there, no kind of slate takes notes away, and the server's answer to an older page says so.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { arrivingWords, keepingNotes, NOT_RUN } from '../web/app/imports/api/common/arriving-words.mjs'
import { generationKinds } from '../web/app/server/methods/ai/generation-kinds.mjs'

const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
const slateOf = (...ids) => ({ options: {}, shareId: 'share', nodes: { allNodes: ids.map((id) => ({ options: { id, text: id } })) } })

test('words run on a slate without notes only; a link that did not run is said, words this tab still held are not', () => {
  const [empty, full] = [slateOf(), slateOf('a')]
  assert.deepEqual(arrivingWords({ slate: empty, link: 'a timeline', kept: null }), { run: 'a timeline', say: null })
  assert.deepEqual(arrivingWords({ slate: empty, link: null, kept: 'a timeline' }), { run: 'a timeline', say: null })
  assert.deepEqual(arrivingWords({ slate: full, link: 'a timeline', kept: null }), { run: null, say: NOT_RUN })
  assert.deepEqual(arrivingWords({ slate: full, link: null, kept: 'a timeline' }), { run: null, say: null })
  for (const slate of [empty, full]) assert.deepEqual(arrivingWords({ slate, link: '', kept: null }), { run: null, say: null })
})

// initAIConversation.js as it is, with stand-ins for what it imports
async function conversation(t) {
  const names = []
  const body = read('imports/api/common/initAIConversation.js').replace(/^import\s+([\s\S]*?)\s+from\s+['"][^'"]+['"];?$/gm, (_, what) => {
    names.push(...what.replace(/[{}]/g, ',').split(',').map((name) => name.trim().split(/\s+as\s+/).pop()).filter(Boolean))
    return ''
  })
  const folder = mkdtempSync(join(tmpdir(), 'arriving-words-'))
  t.after(() => rmSync(folder, { recursive: true }))
  const file = join(folder, 'made.mjs')
  writeFileSync(file, `const given = globalThis.__arrivingWords
const any = new Proxy(function () {}, { get: (_, key) => (key === Symbol.toPrimitive ? () => 'x' : key === 'then' ? undefined : any), apply: () => any, construct: () => any })
${names.map((name) => `const ${name} = given[${JSON.stringify(name)}] ?? any`).join('\n')}
${body}`)
  globalThis.__arrivingWords = {
    difference: (a, b) => a.filter((x) => !(b ?? []).includes(x)),
    Meteor: { userId: () => 'ana', user: () => ({ _id: 'ana' }), callAsync: async () => { throw new Error('no allowance') } },
  }
  t.after(() => { delete globalThis.__arrivingWords })
  return (await import(pathToFileURL(file))).default
}

test('no kind of slate takes a note away, whatever the server says', async (t) => {
  const init = await conversation(t)
  let drew = 0
  for (const kind of generationKinds()) {
    // as the engine's exe(): it carries out ONE change; a list has no type, so a list does nothing. Either way no removal may be
    // handed over: a list that is dead today would take the notes away the day somebody sends it change by change.
    const sent = [], done = []
    const slate = { ...slateOf('a', 'b', 'c'), collab: { exe: (given) => { sent.push(...[given].flat()); if (given.type) done.push(given) } } }
    const result = Object.fromEntries((kind.gather?.items ?? []).map((item) => [item.key, 'words']))
    // (how it ends is not this test's: what it did to the slate is)
    await init({ slate, intention: kind, result: { ...result, val: true, dedicated: true, instructions: 'x', technicalInstructions: 'x', intentionId: kind._id }, aid: null, uploadedFiles: [] }).catch(() => null)
    assert.deepEqual(sent.filter((change) => /Deleted|Replaced|Removed/.test(change.type)), [], `${kind._id} hands over a removal`)
    assert.deepEqual(done.filter((change) => /Deleted|Replaced|Removed/.test(change.type)), [], `${kind._id} takes a note away`)
    if (sent.length) drew += 1
  }
  assert.ok(drew >= 6, 'the kinds ran as far as the slate')
})

test('the server\'s answer for a slate that has notes: nothing removed, no template over them, the rest as it was', () => {
  for (const kind of generationKinds()) {
    const answer = { intention: kind, slateTemplateId: 'template', instructions: 'x', background: { baseColor: '#fff' } }
    const before = JSON.stringify(answer)
    const kept = keepingNotes(answer)
    assert.ok(!('slateTemplateId' in kept))
    for (const persona of Object.values(kept.intention.ai.decisionTree)) assert.equal(persona.removeExistingNodes, false, kind._id)
    assert.deepEqual([kept.instructions, kept.background, kept.intention._id], ['x', { baseColor: '#fff' }, kind._id])
    assert.equal(JSON.stringify(answer), before, 'the given answer is left alone')
  }
  assert.deepEqual(keepingNotes({ slateTemplateId: 'template' }), {})
  assert.deepEqual(keepingNotes({ operationPlan: { operations: [] }, text: 'x' }), { operationPlan: { operations: [] }, text: 'x' })
  assert.equal(keepingNotes(null), null)
})

test('a drawing that is late is said on the slate, still drawn when it comes, and let go by Try again', () => {
  const runner = read('imports/ui/components/ai/SlateAIRunner.jsx')
  const late = runner.slice(runner.indexOf('const late = setTimeout('), runner.indexOf('}, DRAWING_LIMIT_MS)'))
  const [told, again] = late.split('retry: () => {')
  assert.match(told, /setDrawing\(\{ \.\.\.drawing, state: 'nothing', text: 'No drawing has arrived\.', $/)
  assert.doesNotMatch(told, /setAIContext|onAIContextReady/, 'the page goes on listening')
  assert.match(again, /tries\.current \+= 1\s+setAIContext\(null\)\s+onAIContextReady\?\.\(null\)\s+drawing\.retry\(\)/, 'Try again lets go of it first')
  assert.equal(runner.match(/state: 'drawing'/g).length, runner.match(/state: 'drawing',.*retry: \(\) =>/g).length, 'each can be tried again')
  const listener = read('imports/ui/components/ai/AIContentListener.jsx')
  assert.match(listener, /else if \(doc\.nodeId && doc\.description\?\.trim\(\) !== ''\) \{\s+store\.set\(slateDrawing, null\)/, 'its first note takes the card away')
})

test('the page and the server use the rule', () => {
  const runner = read('imports/ui/components/ai/SlateAIRunner.jsx')
  assert.match(runner, /arrivingWords\(\{ slate, link: possibleInitialPrompt, kept: initialPromptValue \}\)/)
  assert.ok(runner.indexOf('setInitialPromptValue(null)') < runner.indexOf('claimPrompt(`'), 'the words this tab holds are used once')
  const loads = [...runner.matchAll(/if \((resp\.slateTemplateId[^{]*)\) \{/g)].map((found) => found[1])
  assert.deepEqual(loads, Array(2).fill('resp.slateTemplateId && !hasNotes(slate)'), 'each place that loads a template')
  const server = read('server/methods/openai.js')
  const welcome = server.slice(server.indexOf('method[CONSTANTS.methods.openai.welcome]'), server.indexOf('method[CONSTANTS.methods.openai.operationCompleted]'))
  assert.match(welcome, /const answered = async \(answer\) => \(await notesHere\(\{ shareId, currentSlate \}\) \? keepingNotes\(answer\) : answer\)/)
  assert.match(welcome, /return answered\(await continueConversation\(\)\)/)
  assert.match(welcome, /\.\.\.\(await answered\(initResult\)\)/)
})

test('a question back is answered on its card, with the first words, as one request', async () => {
  const { asksPerson, noteOfNothing, withAnswer } = await import('../web/app/imports/ui/components/ai/drawing.mjs')
  const ask = () => {}, drawing = { state: 'nothing', answered: true, words: 'make a diagram', text: 'What should it show?', ask, firstNote: { id: 'n1', text: 'make a diagram' } }
  assert.equal(asksPerson(drawing), true)
  for (const other of [{ answered: false }, { text: 'Here is your plan.' }, { refusal: { code: 'x' } }, { ask: undefined }, { state: 'drawing' }]) assert.equal(asksPerson({ ...drawing, ...other }), false, JSON.stringify(other))
  assert.equal(asksPerson(null), false)
  assert.equal(withAnswer(drawing, '  our release process '), 'make a diagram\nWhat should it show? our release process')
  // the note its kind began with goes again, never one the person wrote in
  const note = (id, text) => ({ options: { id, text } })
  assert.equal(noteOfNothing(drawing, [note('n1', 'make a diagram')]), 'n1')
  for (const notes of [[], [note('n1', 'my words')], [note('n2', 'make a diagram')], [note('n1', 'make a diagram'), note('n2', '')]]) assert.equal(noteOfNothing(drawing, notes), null)
  assert.equal(noteOfNothing({ ...drawing, firstNote: undefined }, [note('n1', 'make a diagram')]), null)
  const card = read('imports/ui/components/SlateWelcome.jsx')
  assert.match(card, /drawing\.ask\(withAnswer\(drawing, answer\)\)/)
  assert.match(card, /const wayOn = undone && !asks \?/, 'no Try again beside it')
  assert.match(read('imports/ui/components/ai/SlateAIRunner.jsx'), /firstNote: initResult\.firstNote, ask, retry/)
})
