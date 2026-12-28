// While settings.design.on is off nothing of the design studio works for anyone, agents included, whatever door a call
// comes through, and everyone gets it the same moment it is turned on (web/app/server/actions/studio-gate.mjs). What was
// there before the studio stays as it was: the phone app's Add photo. Describing a drawing is off
// with it, and can be left out of a studio that is on; the museums' pictures have their own switch (imports/api/common/design/parts.mjs).
import assert from 'node:assert/strict'
import { afterEach, beforeEach, test } from 'node:test'
import { API_TOKEN_SCOPES } from '../web/app/server/api-token-core.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { AGENT_PICTURES_OFF, PHOTOS_OFF, PICTURES_OFF, studioGate } from '../web/app/server/actions/studio-gate.mjs'
import { applyToCanvas } from '../web/app/server/actions/slate-operations.mjs'
import { DESIGNS_OFF } from '../web/app/server/actions/designs.mjs'
import { FONTS_OFF } from '../web/app/server/actions/fonts.mjs'
import { DESIGN_ART_OFF, aboutKeptDrawing, artOffer } from '../web/app/imports/api/common/design-art/flag.mjs'
import { CUT_OUT_OFF, DRAWINGS_OFF, drawingsHere, drawingsOn, museumPicturesHere, museumPicturesOn, publishedDesign } from '../web/app/imports/api/common/design/parts.mjs'
import { mayBeDrawingHere } from '../web/app/imports/api/common/drawings-here.mjs'
import { pickBoard } from '../web/app/imports/api/common/board-pick.mjs'
import '../web/app/imports/api/common/chat-intents/studio-rows.mjs'
import { matchChatIntent } from '../web/app/imports/api/common/chat-intents/index.mjs'
import { clientHere, openApiHere } from '../web/app/server/actions/http.mjs'
import { buildOpenApi } from '../web/app/server/actions/openapi.mjs'
import { buildClientManifest, buildServedClient, describeClient, listedManifest } from '../web/app/server/actions/client-render.mjs'
import { makeExecWorld } from './exec-test-world.mjs'
import { picturesOn } from './pictures-on.mjs'

const was = process.env.SLATEBOX_DESIGN
let picturesOff = () => {}
const turnPictures = (on) => { picturesOff(); picturesOff = on ? picturesOn() : () => {} }
// the studio, and the museums' pictures with it
const turn = (on) => { turnPictures(on); if (on === undefined) delete process.env.SLATEBOX_DESIGN; else process.env.SLATEBOX_DESIGN = on ? '1' : '0' }
beforeEach(() => turn(false))
afterEach(() => { turnPictures(false); if (was === undefined) delete process.env.SLATEBOX_DESIGN; else process.env.SLATEBOX_DESIGN = was })

const scopes = [...API_TOKEN_SCOPES]
const person = { kind: 'person', userId: 'owner', tokenId: null, scopes }
const agent = { kind: 'agent', userId: 'owner', tokenId: 't1', tokenName: 'Helper', scopes }
const CALLERS = { 'a person': person, 'an agent': agent, 'a script': { ...person, execSurface: 'exec' }, 'an MCP client': { ...agent, via: 'mcp' } }
const PHOTO = Buffer.from('x').toString('base64')
// Each action of the studio's, with a call of it.
const CALLS = {
  'designs.starters': [{}, DESIGNS_OFF],
  'designs.start': [{ kind: 'flyer' }, DESIGNS_OFF],
  'designs.resize': [{ shareId: 'demo', sizes: ['story'] }, DESIGNS_OFF],
  'designs.check': [{ shareId: 'demo' }, DESIGNS_OFF],
  'designs.export': [{ shareId: 'demo' }, DESIGNS_OFF],
  'fonts.list': [{}, FONTS_OFF],
  'drawings.create': [{ describe: 'a fox' }, DRAWINGS_OFF],
  'drawings.place': [{ shareId: 'demo', candidateId: 'c1' }, DRAWINGS_OFF],
  'drawings.list': [{}, DESIGN_ART_OFF],
  'drawings.update': [{ id: 'd1', name: 'New' }, DESIGN_ART_OFF],
  'drawings.remove': [{ id: 'd1' }, DESIGN_ART_OFF],
  'drawings.recolor': [{ shareId: 'demo' }, DESIGN_ART_OFF],
  'slates.addPhoto': [{ shareId: 'demo', url: 'https://pictures.example/a.jpg' }, PHOTOS_OFF],
  'pictures.search': [{ q: 'lighthouse' }, PICTURES_OFF],
  'slates.addPicture': [{ shareId: 'demo', pictureId: 'met:437329', noteId: 'welcome' }, PICTURES_OFF],
  'pictures.cutOut': [{ shareId: 'demo' }, CUT_OUT_OFF],
}
// (cutting a photo out is on with the studio where its files have a folder: cutout.test.mjs)
process.env.SLATEBOX_CUTOUT_DIR = '/srv/cutout'
const refusal = (registry, who, id, input) => registry.run(who, id, input).then(() => null, (error) => error)

test('off: every action of the studio answers 501 to a person, an agent, a script and an MCP client, and no surface lists it', async () => {
  const registry = createAppRegistry()
  for (const [id, [input, message]] of Object.entries(CALLS)) {
    assert.equal(registry.turnedOn(id), false, id)
    assert.equal(registry.available().some((action) => action.id === id), false, id)
    const takes = registry.get(id).principals
    for (const [name, who] of Object.entries(CALLERS)) {
      if (!takes.includes(who.kind)) continue
      const error = await refusal(registry, who, id, input)
      assert.deepEqual([error?.status, error?.code, error?.message], [501, 'not_available', message], `${id} for ${name}`)
      assert.throws(() => registry.admits(who, id, input), { status: 501 }, `${id} for ${name}, asked first`)
    }
  }
})

test('the public reference (openapi.json, client.json) names nothing of the studio while it is off, and all of it but photo links once it is on', () => {
  const registry = createAppRegistry(), studio = /^\/(designs|drawings|fonts|pictures)\b|\/(design-check|design-file|drawings|pictures|photo-link)\b/
  const read = () => { const doc = openApiHere(buildOpenApi(registry), registry), client = clientHere(buildServedClient(registry), registry); return { paths: Object.keys(doc.paths), doc, names: client.methods.map(({ id }) => id), tools: client.typed.map(({ method }) => method) } }
  const off = read()
  assert.deepEqual(off.paths.filter((path) => studio.test(path)), [])
  assert.ok(off.doc.paths['/slates/{shareId}/photos'].post, 'the phone app\'s Add photo was there before it')
  for (const id of [...Object.keys(CALLS), 'photoLinks.start']) assert.ok(!off.names.includes(id) && !off.tools.includes(id), id)
  assert.ok(off.names.includes('slates.applyOperations') && off.tools.includes('slates.applyOperations'))
  turn(true)
  const on = read()
  for (const id of Object.keys(CALLS)) assert.ok(on.names.includes(id), id)
  assert.ok(on.paths.includes('/designs/starters'))
  assert.deepEqual(on.paths.filter((path) => /photo-link/.test(path)), [], 'photo links have a switch of their own')
})

test('GET /openapi.json and GET /client.json, as a server answers them, say nothing of the studio while it is off, and change the moment it is turned on', async (t) => {
  const w = makeExecWorld()
  t.after(() => w.close())
  const call = await w.serve(t)
  const studio = /designs?\.|drawings?\.|fonts\.|photoLinks|\/designs|\/drawings|\/fonts|\/pictures|photo-link/
  const read = async () => { const doc = await call('/api/v1/openapi.json'), client = await call('/api/v1/client.json'); assert.deepEqual([doc.status, client.status], [200, 200]); return { paths: Object.keys(doc.body.paths), names: client.body.methods.map(({ id }) => id) } }
  const off = await read()
  assert.ok(off.paths.length > 50 && off.names.length > 50)
  assert.deepEqual([off.paths.filter((path) => studio.test(path)), off.names.filter((id) => studio.test(id))], [[], []])
  turn(true)
  const on = await read()
  for (const path of ['/designs/starters', '/drawings', '/fonts', '/pictures']) assert.ok(on.paths.includes(path), path)
  assert.ok(on.names.includes('designs.start'))
  turn(false)
  assert.deepEqual(await read(), off, 'and back')
})

test('on: the same calls pass the switch, for everyone at once', async () => {
  const registry = createAppRegistry()
  turn(true)
  for (const [id, [input]] of Object.entries(CALLS)) {
    assert.equal(registry.turnedOn(id), true, id)
    for (const [name, who] of Object.entries(CALLERS)) {
      if (!registry.get(id).principals.includes(who.kind)) continue
      await assert.doesNotReject(async () => registry.admits(who, id, input), `${id} for ${name}`)
    }
  }
})

test('off: what was there before the studio stays: a phone\'s photo as base64', async () => {
  const gate = studioGate(false)
  const call = (id, principal, input) => gate({ id }, { principal, input })
  for (const who of [person, agent]) {
    assert.equal(call('slates.addPhoto', who, { shareId: 'demo', photo: PHOTO }), null)
    assert.equal(call('slates.addPhoto', who, { shareId: 'demo', photo: PHOTO, noteId: 'welcome' }).status, 501)
    assert.equal(call('slates.addPhoto', who, { shareId: 'demo', url: 'https://a.example/b.jpg' }).status, 501)
  }
  for (const who of [CALLERS['a script'], CALLERS['an MCP client']]) assert.equal(call('slates.addPhoto', who, { shareId: 'demo', photo: PHOTO }).status, 501, 'the method in exec and MCP is new')
  assert.equal(call('pictures.search', person, { q: 'cat' }).status, 501)
  assert.equal(call('slates.addPicture', person, { shareId: 'demo', pictureId: 'met:1' }).status, 501)
  assert.equal(call('slates.get', agent, {}), null)
  assert.equal(studioGate(true)({ id: 'fonts.list' }), null)
})

test('off: no drawing is made, changed or placed, and nothing is read, drawn or paid for', async (t) => {
  const w = makeExecWorld()
  t.after(() => w.close())
  const asked = []
  const kept = { svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M0 0H10V10Z" fill="#c00"/></svg>', title: 'Fox', width: 10, height: 10 }
  w.deps.loadUser = async (userId) => ({ _id: userId, orgId: null })
  w.deps.shapes = {
    drawing: async (_, id) => { asked.push(`read ${id}`); return kept },
    draw: async () => { asked.push('drawn'); return { requestId: 'r1', candidates: [], cached: false } },
    keepDrawing: async () => null,
  }
  const registry = createAppRegistry({ deps: w.deps })
  const calls = [['drawings.create', { describe: 'make it blue', candidateId: 'lib:fox' }], ['drawings.place', { shareId: 'demo', candidateId: 'lib:fox', expectedRevision: 0 }], ['drawings.create', { describe: 'a fox' }], ['drawings.create', { describe: 'make it blue', candidateId: 'c1' }], ['drawings.place', { shareId: 'demo', candidateId: 'c1', expectedRevision: 0 }]]
  for (const [id, input] of calls) for (const [name, who] of Object.entries(CALLERS)) {
    if (!registry.get(id).principals.includes(who.kind)) continue
    const error = await refusal(registry, who, id, input)
    assert.deepEqual([error?.status, error?.code, error?.message], [501, 'not_available', DRAWINGS_OFF], `${id} for ${name}`)
  }
  assert.deepEqual(asked, [])
  turn(true)
  assert.equal(await refusal(registry, agent, ...calls[0]), null)
  assert.deepEqual([asked[0], asked.at(-1)], ['read lib:fox', 'drawn'])
})

test('drawings have a switch below the studio\'s and the museums\' pictures one of their own: left out, they are off alone, and neither turns the studio on', () => {
  const registry = createAppRegistry()
  const parts = { SLATEBOX_DESIGN_DRAWINGS: [drawingsOn, 'drawings', ['drawings.create', 'drawings.place']], SLATEBOX_DESIGN_PICTURES: [museumPicturesOn, 'pictures', ['pictures.search', 'slates.addPicture']] }
  try {
    for (const [variable, [isOn, name, ids]] of Object.entries(parts)) {
      const pictures = name === 'pictures'
      for (const [env, settings, want] of [
        [{}, {}, false], [{}, { design: { [name]: { on: true } } }, false], [{ [variable]: '1' }, {}, false],
        [{}, { design: { on: true } }, !pictures], [{}, { design: { on: true, [name]: { on: false } } }, false], [{ [variable]: '0' }, { design: { on: true } }, false],
        [{ [variable]: '1' }, { design: { on: true, [name]: { on: false } } }, !pictures],
        ...(pictures ? [
          [{}, { pictureSearch: { museums: true } }, true], [{}, { pictureSearch: { source: 'open' } }, true], [{ SLATEBOX_PICTURE_SEARCH: 'on' }, {}, true], [{}, { pictureSearch: { museums: 'true' } }, false],
          [{ [variable]: '0' }, { pictureSearch: { museums: true } }, false], [{}, { design: { pictures: { on: false } }, pictureSearch: { museums: true } }, false],
          [{ SLATEBOX_PICTURE_SEARCH: 'off' }, { pictureSearch: { museums: true } }, false], [{}, { pictureSearch: { museums: true, source: 'off' } }, false],
        ] : []),
      ]) {
        assert.equal(isOn(env, settings), want, JSON.stringify([env, settings]))
        assert.equal(publishedDesign(env, settings)[name], want)
        // (said only where pictures are on and this server's own files have no https address)
        for (const [at, aws, said] of [['http://10.0.0.4:3000', null, want && pictures], ['https://slates.example', null, false], ['http://10.0.0.4:3000', { imageBucket: 'b', cloudUrl: 'https://files.example' }, false]]) assert.equal('picturesNeedHttps' in publishedDesign({ ...env, ROOT_URL: at }, { ...settings, ...(aws && { aws }) }), said, JSON.stringify([at, aws, env, settings]))
      }
      turn(true)
      process.env[variable] = '0'
      for (const id of Object.keys(CALLS)) assert.equal(registry.turnedOn(id), !ids.includes(id), `${variable}=0 and ${id}`)
      delete process.env[variable]
      turn(false)
    }
    // the page reads what the server published, whatever its own environment says
    turn(true)
    globalThis.Meteor = { settings: { public: { design: publishedDesign({}, { design: { on: true, drawings: { on: false } }, pictureSearch: { museums: true }, public: { design: { photoLinks: true } } }) } } }
    assert.deepEqual(globalThis.Meteor.settings.public.design, { photoLinks: true, on: true, drawings: false, pictures: true, cutOut: false })
    assert.deepEqual([drawingsHere(), museumPicturesHere()], [false, true])
    assert.deepEqual(['draw a fox', 'sketch a quokka'].map((ask) => [mayBeDrawingHere(ask), pickBoard([{ boardId: 'main', model: { title: 'Plan', lanes: [] } }], ask).slate]), [[false, undefined], [false, undefined]])
    assert.deepEqual([artOffer({ slot: 'picture' }), aboutKeptDrawing('share my fox drawing with my team')], [null, false])
    globalThis.Meteor.settings.public.design = { on: true, drawings: true, pictures: false }
    assert.equal(matchChatIntent('find a picture of a lighthouse', {})?.intent, undefined)
    assert.equal(artOffer({ slot: 'picture' }), 'draw')
  } finally {
    delete globalThis.Meteor
    for (const variable of Object.keys(parts)) delete process.env[variable]
  }
})

test('the museums\' pictures on for people and not for agents: no surface lists them, an agent hears it is off for agents, a person has them', async (t) => {
  const registry = createAppRegistry()
  const ids = ['pictures.search', 'slates.addPicture']
  for (const [agents, listed] of [[false, false], [true, true]]) {
    const off = picturesOn({ agents })
    try {
      const doc = openApiHere(buildOpenApi(registry), registry), client = clientHere(buildServedClient(registry), registry)
      const told = JSON.stringify(describeClient(listedManifest(buildClientManifest(registry), registry.turnedOn), { query: 'free stock photo museum' }))
      assert.deepEqual([Boolean(doc.paths['/pictures']), Boolean(doc.paths['/slates/{shareId}/pictures']), /pictures\.search/.test(told)], [listed, listed, listed], `agents: ${agents}`)
      for (const id of ids) {
        const [input] = CALLS[id]
        assert.deepEqual([registry.turnedOn(id), client.methods.some((method) => method.name === id), client.typed.some((tool) => tool.method === id)], [listed, listed, listed], id)
        for (const [who, principal] of Object.entries(CALLERS)) {
          const error = await refusal(registry, principal, id, input)
          const refused = principal.kind === 'agent' && !agents
          assert.equal(error?.status === 501 && error.message === AGENT_PICTURES_OFF, refused, `${who}, ${id}, agents: ${agents}: ${error?.message}`)
        }
      }
    } finally { off() }
  }
})

test('off: over REST, by a token, the answer is the same 501', async (t) => {
  const w = makeExecWorld()
  t.after(() => w.close())
  const { token } = await w.mint(scopes, 'owner')
  const call = await w.serve(t)
  const at = (path, body) => call(`/api/v1${path}`, { token, ...(body && { method: 'POST', body }) })
  for (const [path, body] of [['/fonts'], ['/drawings'], ['/drawings', { describe: 'a fox' }], ['/slates/demo/drawings', { candidateId: 'c1' }], ['/pictures?q=lighthouse'], ['/slates/demo/photos', { url: 'https://pictures.example/a.jpg' }], ['/slates/demo/pictures', { pictureId: 'met:437329' }]])
    assert.equal((await at(path, body)).status, 501, path)
})

test('off: no plan puts another picture on a note; an undo and a suggestion made while it was on still land', async (t) => {
  const w = makeExecWorld()
  t.after(() => w.close())
  const plan = { message: 'Another picture', operations: [{ kind: 'update_nodes', target: { ids: ['welcome'] }, changes: { photo: { url: 'https://files.test/b.jpg', width: 400, height: 300 } } }] }
  const run = (more = {}) => applyToCanvas(person, { shareId: 'demo', plan, expectedRevision: 0 }, { mode: 'preview', now: () => 1, idempotencyKey: null, resource: w.slate('demo'), deps: w.deps, ...more })
    .then(() => 'fine', (error) => (error.status === 501 ? 501 : error.message))
  assert.equal(await run(), 501)
  assert.equal(await run({ attribution: { kept: true } }), 'fine')
  assert.equal(await run({ attribution: { undo: true } }), 'fine')
  turn(true)
  assert.equal(await run(), 'fine')
})
