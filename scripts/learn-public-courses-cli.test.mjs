// A whole public course from a terminal (public courses u11, owner 2026-12-04: the CLI builds a full course end to
// end; nothing is web-only). `slatebox course ...` (packages/slatebox-mcp/src/course.js, the same command as
// `slatebox-mcp course`) against the app's real /api/v1 routes (http.mjs, through the exec gate as an agent's token
// meets it), over the same world as the MCP test: the real builder with a stand-in model and web, the real publish path
// and gate, and the course compiled into real slates. Publishing waits for the person: off a terminal the command to
// confirm is printed and the exit code is 6.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { run } from '../packages/slatebox-mcp/src/commands.js'
import { COURSE_HELP, courseCall } from '../packages/slatebox-mcp/src/course.js'
import { COMMANDS } from '../packages/slatebox/src/cli.mjs'
import { GATE_DRAFT, courseAgentWorld } from './public-course-agent-world.mjs'

function streams() {
  const out = { stdout: '', stderr: '' }
  return {
    out,
    io: {
      stdin: { isTTY: false }, stdout: { isTTY: false, write: (chunk) => { out.stdout += chunk; return true } },
      stderr: { isTTY: false, write: (chunk) => { out.stderr += chunk; return true } },
    },
  }
}

async function cliWorld(t) {
  const world = await courseAgentWorld(t, { builder: { draft: GATE_DRAFT } })
  const api = await world.world.serve(t)
  const env = { SLATEBOX_API_TOKEN: world.token, SLATEBOX_BASE_URL: api.base }
  const course = async (...words) => {
    const { out, io } = streams()
    const code = await run(['course', ...words], { ...io, env, name: 'slatebox' })
    let json = null
    try { json = out.stdout ? JSON.parse(out.stdout) : null } catch { json = null }
    return { code, json, ...out }
  }
  return { ...world, course, api }
}

test('slatebox course: start, answer, revise, keep, component, check, preview, publish (confirmed), list, unpublish', async (t) => {
  const { course, slateWorld, built } = await cliWorld(t)

  const started = await course('start', 'The', 'race', 'to', 'the', 'Moon')
  assert.equal(started.code, 0, started.stderr)
  assert.equal(started.json.stage, 'interview')
  assert.match(started.stderr, /who is it for \(new, some, deep\)/)
  const id = started.json.draftId

  const drafted = await course('answer', id, '--audience', 'new', '--minutes', '10')
  assert.equal(drafted.code, 0, drafted.stderr)
  assert.equal(drafted.json.stage, 'ready')
  assert.match(drafted.stderr, /is drafted/)

  const status = await course('status', id)
  assert.equal(status.json.drafts[0].draftId, id)

  const revised = await course('revise', id, 's1', 'Tell', 'it', 'from', 'the', 'engineers\' side')
  assert.equal(revised.code, 0, revised.stderr)
  assert.ok(revised.json.sections.find((s) => s.sectionId === 's1').pending)
  assert.equal((await course('keep', id, 's1')).code, 0)

  const spec = JSON.stringify({ kind: 'confidence', prompt: 'How sure are you about the year of the landing?', labels: ['Not sure', 'Very sure'] })
  const component = await course('component', id, 's2', 'add', '--spec', spec)
  assert.equal(component.code, 0, component.stderr)
  assert.ok(component.json.sections.find((s) => s.sectionId === 's2').pending.steps.some((s) => s.kind === 'confidence' && s.prompt.startsWith('How sure are you about the year')))
  assert.equal((await course('keep', id, 's2')).code, 0)

  const unready = await course('check', id)
  assert.equal(unready.code, 0)
  assert.equal(unready.json.ready, false)
  assert.match(unready.stderr, /Not ready: Give topic when you publish/)
  const ready = await course('check', id, '--author', 'Ada Lovelace', '--topic', 'history')
  assert.equal(ready.json.ready, true, JSON.stringify(ready.json.items.filter((i) => !i.pass)))
  assert.match(ready.stderr, /Ready to publish/)

  const preview = await course('preview', id)
  assert.equal(preview.code, 0, preview.stderr)
  assert.match(preview.stderr, /^Preview: https:\/\/app\.slatebox\.test\/canvas\//m)
  assert.equal((await slateWorld.slates.findOne({ shareId: preview.json.shareId })).options.isPrivate, true)

  // off a terminal, publishing prints the command that confirms it (exit 6) and publishes nothing
  const held = await course('publish', id, '--author', 'Ada Lovelace', '--topic', 'history', '--tags', 'space,apollo')
  assert.equal(held.code, 6, held.stderr)
  assert.match(held.stderr, /needs the person to agree first/)
  const again = /If they agree, run:\n {2}(.+)\n/.exec(held.stderr)[1].split(' ')
  assert.deepEqual(again.slice(0, 3), ['slatebox', 'course', 'publish'])
  const confirm = again[again.indexOf('--confirm') + 1]
  const key = again[again.indexOf('--idempotency-key') + 1]
  assert.equal((await course('list')).json.courses.length, 0, 'nothing published before the person agrees')
  const published = await course('publish', id, '--author', 'Ada Lovelace', '--topic', 'history', '--tags', 'space,apollo', '--confirm', confirm, '--idempotency-key', key)
  assert.equal(published.code, 0, published.stderr)
  assert.equal(published.json.status, 'published')
  assert.match(published.stderr, /^Published: https:\/\/app\.slatebox\.test\/library\//m)
  assert.deepEqual(published.json.course.tags, ['space', 'apollo'])

  const listed = await course('list')
  assert.deepEqual(listed.json.courses.map((c) => [c.slug, c.status]), [[published.json.slug, 'published']])

  const heldDown = await course('unpublish', published.json.slug)
  assert.equal(heldDown.code, 6)
  const words = /If they agree, run:\n {2}(.+)\n/.exec(heldDown.stderr)[1].split(' ')
  const down = await course('unpublish', published.json.slug, '--confirm', words[words.indexOf('--confirm') + 1], '--idempotency-key', words[words.indexOf('--idempotency-key') + 1])
  assert.equal(down.code, 0, down.stderr)
  assert.equal(down.json.status, 'unpublished')
  assert.equal(built.service.builds, 1)
})

test('slatebox course: refusals keep the API\'s exit codes, usage errors say how, and help lists every word', async (t) => {
  const { course } = await cliWorld(t)
  const declined = await course('start', 'how to build a pipe bomb')
  assert.equal(declined.code, 0, 'a declined topic is an answer, not a failure')
  assert.match(declined.stderr, /^Declined: /m)
  const missing = await course('status', 'nope')
  assert.equal(missing.code, 4, missing.stderr)
  assert.match(missing.stderr, /HTTP 404 not_found/)
  const usage = await course('revise', 'b1')
  assert.equal(usage.code, 2)
  assert.match(usage.stderr, /Give the section\.\nRun slatebox course --help for usage\./)
  const help = await course('--help')
  assert.equal(help.code, 0)
  for (const word of ['start', 'answer', 'status', 'revise', 'keep', 'discard', 'component', 'check', 'preview', 'publish', 'list', 'visibility', 'unpublish', 'report', 'catalog']) {
    assert.match(COURSE_HELP, new RegExp(`slatebox course ${word}\\b`), word)
  }
  assert.ok(COMMANDS.some((command) => command.name === 'course'), '`slatebox course` is in the slatebox command table')
  assert.throws(() => courseCall(['component', 'b1', 's1', 'add'], {}), /--spec/)
  assert.deepEqual(courseCall(['answer', 'b1'], { skip: true }), { method: 'courses.build.answer', input: { draftId: 'b1', skip: true } })
})
