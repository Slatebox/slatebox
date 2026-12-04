// SharePoint and OneDrive in Ask Slatebox (conversational parity, owner 2026-12-04: every UI action also works by
// chat, with inline cards). "import my Visio from SharePoint" or "bring in the diagram from OneDrive":
//   switch off (settings.connectors.microsoftImport.enabled): no source in the chat, and plain words that it is not
//     turned on here (never the file card, never a picker);
//   on, not connected: the picker card's own Connect for Microsoft (same tab on a slate, back to this chat);
//   on, connected: recent files, or a search, then the picked file lands as suggestions to keep or discard.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/microsoft-chat-import.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { React, renderToStaticMarkup } from './jsx-render.mjs'
import { chatImportSources, chatImportUnavailable, MICROSOFT_PICK_SHAPE } from '../enterprise/client/places/chat-import-sources.mjs'
import { MICROSOFT_CHAT_OFF } from '../enterprise/common/microsoft-words.mjs'
import { matchImportIntent } from '../web/app/imports/api/common/chat-intents/import-match.mjs'
import { importReply } from '../web/app/imports/api/common/chat-intents/import.mjs'
import { loadPicks, pickWords, runInput, runPick } from '../web/app/imports/api/common/chat-intents/import-flow.mjs'
import { chatReturnAsk } from '../web/app/imports/api/common/chat-intents/chat-return.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { microsoftActions } from '../enterprise/server/microsoft/actions.mjs'
import { createMicrosoftService } from '../enterprise/server/microsoft/graph.mjs'
import { CHAT_RETURN, chatReturn, isReturnPath, WIZARD_RETURN } from '../enterprise/server/recipes/install-return.mjs'
import { createSignIn } from '../enterprise/server/signin.mjs'
import { COOKIE_PREFIX, signInRoutes } from '../enterprise/server/routes.mjs'

const { default: PickerCard } = await import('../web/app/imports/ui/components/chat-cards/PickerCard.jsx')
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

// The chat's context exactly as the enterprise client fills it (enterprise/client/index.jsx), switch on or off.
const connect = async () => ({ ok: true })
const chatCtx = (on) => ({
  importSources: chatImportSources(undefined, { microsoft: on ? { connect } : null }),
  importUnavailable: chatImportUnavailable({ microsoftOn: on }),
})
const ASKS = [
  'import my Visio from SharePoint',
  'bring in the diagram from OneDrive',
  'import from SharePoint',
  'can you pull in our network diagram from one drive',
  'make a slate from my SharePoint visio',
  'SharePoint import',
  'show me my OneDrive files',
]

test('switch off: no SharePoint or OneDrive source, and the chat says plainly it is not turned on here', () => {
  const ctx = chatCtx(false)
  assert.ok(!ctx.importSources.some((s) => s.pick === 'microsoft.browse'), 'the entry does not appear')
  assert.deepEqual(ctx.importSources.map((s) => s.name), ['Miro', 'Zoom', 'Canva'])
  for (const words of ASKS) {
    const hit = matchImportIntent(words, ctx)
    assert.equal(hit?.intent, 'import.unavailable', words)
    assert.equal(hit.card, null, `${words}: no card, nothing to click that can only fail`)
    assert.equal(hit.say, MICROSOFT_CHAT_OFF, words)
    assert.equal(hit.actionId, 'microsoft.status', words)
    assert.equal(importReply(hit), MICROSOFT_CHAT_OFF)
  }
  assert.match(MICROSOFT_CHAT_OFF, /^SharePoint and OneDrive aren't turned on here/)
  assert.doesNotMatch(MICROSOFT_CHAT_OFF, /\bAI\b/)
  // a file with the message still comes in; drawing words still draw; sending to SharePoint is not an import
  assert.equal(matchImportIntent('import this from SharePoint', { ...ctx, attachment: { name: 'a.vsdx', data: 'QQ==' } })?.intent, 'import.file')
  for (const words of ['draw our SharePoint architecture', 'save this to SharePoint', 'bring this slate over to OneDrive', 'how do I import from SharePoint?']) assert.equal(matchImportIntent(words, ctx), null, words)
  // a Visio named without SharePoint is still the file card
  assert.equal(matchImportIntent('import my visio diagram', ctx)?.intent, 'import.file')
  // no enterprise code here at all: nothing is said about SharePoint
  assert.equal(matchImportIntent('import from SharePoint', { importSources: [] }), null)
})

test('switch on: the same words open the SharePoint and OneDrive picker card, person-only', () => {
  const ctx = chatCtx(true)
  assert.deepEqual(ctx.importUnavailable, [], 'nothing to say is off')
  const source = ctx.importSources.find((s) => s.pick === 'microsoft.browse')
  assert.deepEqual([source.entryId, source.name, source.run, source.shape, source.connect, source.ownConnect], ['microsoft.sharepoint-import', 'SharePoint and OneDrive', 'microsoft.importFile', MICROSOFT_PICK_SHAPE, connect, true])
  for (const words of ASKS) {
    const hit = matchImportIntent(words, ctx)
    assert.equal(hit?.intent, 'import.pick', words)
    assert.equal(hit.params.source, source, words)
    assert.deepEqual([hit.card, hit.actionId, hit.personOnly], ['picker', 'microsoft.browse', true], words)
    assert.match(hit.personOnlyReason, /read only by you/)
  }
  assert.equal(importReply(matchImportIntent('import my Visio from SharePoint', ctx)), 'Pick a SharePoint and OneDrive diagram to bring in.')
  // the way back from Microsoft's page asks in these words
  assert.equal(matchImportIntent('import from microsoft', ctx)?.params?.source, source)
  // the other sources are not person-only, and their rows are unchanged
  const canva = matchImportIntent('import from Canva', ctx)
  assert.deepEqual([canva.params.source.name, canva.personOnly, canva.personOnlyReason], ['Canva', false, null])
  for (const words of ['draw our SharePoint architecture', 'save this to SharePoint', 'put these notes into OneDrive']) assert.equal(matchImportIntent(words, ctx), null, words)
  assert.equal(matchImportIntent('import my visio diagram', ctx)?.intent, 'import.file', 'no SharePoint named: the file card')
})

const source = chatCtx(true).importSources.find((s) => s.pick === 'microsoft.browse')
const render = (props) => renderToStaticMarkup(React.createElement(PickerCard, { source, call: async () => ({}), shareId: 'shareA', ...props }))

test('on, not connected: the card offers Connect Microsoft (its own sign-in, never the Integrations card); again after a lapse; off at the server says so', async () => {
  const notConnected = await loadPicks(source, async () => { throw Object.assign(new Error('Connect Microsoft first.'), { error: 'not_connected', reason: 'Connect Microsoft first.' }) })
  assert.equal(notConnected.kind, 'connect')
  const ConnectCard = (props) => React.createElement('div', { 'data-connect-card': props.cardId })
  const html = render({ initial: notConnected, ConnectCard })
  assert.doesNotMatch(html, /data-connect-card=/, 'Microsoft is no Integrations card: its own Connect, not a dead one')
  assert.match(html, /data-picker-connect="microsoft"/)
  assert.match(html, /data-picker-connect-go=""[^>]*>Connect Microsoft</)
  assert.match(html, /reads only the file you pick/)
  assert.match(html, />I connected it</)
  const lapsed = await loadPicks(source, async () => { throw { error: 'needs_sign_in', reason: 'Connect Microsoft again to open SharePoint and OneDrive files.' } })
  assert.deepEqual([lapsed.kind, lapsed.again], ['connect', true])
  assert.match(render({ initial: lapsed }), />Connect Microsoft again</)
  assert.match(pickWords(source, { kind: 'connect' }).connect, /^Connect Microsoft once, then pick a diagram\./)
  // the switch turned off after the page loaded: the registry answers not_available, the card says it plainly
  const off = await loadPicks(source, async () => { throw { error: 'not_available', reason: 'SharePoint and OneDrive are not turned on on this server.' } })
  assert.equal(off.kind, 'unset')
  assert.match(render({ initial: off }), /data-picker-unset="">SharePoint and OneDrive are not turned on on this server\./)
  // the Microsoft app not added by an admin yet: not set up, nothing to click
  assert.equal((await loadPicks(source, async () => { throw { error: 'not_configured', reason: 'Microsoft is not set up on this server yet.' } })).kind, 'unset')
  // the click hands its sign-in this slate, so the same tab comes back to this chat
  const card = read('web/app/imports/ui/components/chat-cards/PickerCard.jsx')
  assert.match(card, /source\.connect\(\{ shareId \}\)/)
  assert.match(card, /ConnectCard && !source\.ownConnect \?/)
  const client = read('enterprise/client/MicrosoftImport.jsx')
  assert.match(client, /Meteor\.callAsync\('microsoft\.connect', \{ shareId \}\)\n\s+window\.location\.assign\(await claimFlow\(started\.flowId\)\)/)
})

test('on, connected: recent files, or a search; only diagrams Slatebox can draw; the pick lands as suggestions to keep or discard', async () => {
  const calls = []
  const entries = [
    { kind: 'file', name: 'Network.vsdx', driveId: 'b!drive1', itemId: '01ITEM1', modifiedAt: '2026-12-01T10:00:00Z', importable: true },
    { kind: 'file', name: 'Budget.xlsx', driveId: 'b!drive1', itemId: '01ITEM2', importable: false },
    { kind: 'folder', name: 'Designs', driveId: 'b!drive1', itemId: '01FOLDER' },
    { kind: 'file', name: 'no ids', importable: true },
  ]
  const call = async (method, input) => {
    calls.push([method, input])
    if (method === 'microsoft.browse') return { where: input.where, entries }
    return { ok: true, outcome: 'suggested', suggestions: [{ actionId: 'act1' }], added: { notes: 6, lines: 5 }, message: 'Visio diagram: 6 notes and 5 lines, suggested on the slate to keep or discard.' }
  }
  const recent = await loadPicks(source, call)
  assert.deepEqual(calls[0], ['microsoft.browse', { where: 'recent' }])
  assert.deepEqual(recent.items, [{ id: 'b!drive1:01ITEM1', input: { driveId: 'b!drive1', itemId: '01ITEM1' }, title: 'Network.vsdx', when: '2026-12-01T10:00:00Z' }])
  await loadPicks(source, call, { query: 'network' })
  assert.deepEqual(calls[1], ['microsoft.browse', { where: 'search', query: 'network' }])
  const html = render({ initial: recent })
  assert.match(html, /<h3[^>]*>Your SharePoint and OneDrive diagrams<\/h3>/)
  assert.match(html, /data-picker-item="b!drive1:01ITEM1"/)
  assert.match(html, /data-picker-search=""/)
  assert.match(html, /to keep or discard/)
  assert.doesNotMatch(html, /Budget|Designs/)
  assert.deepEqual(runInput(source, recent.items[0], { shareId: 'shareA' }), { driveId: 'b!drive1', itemId: '01ITEM1', shareId: 'shareA', suggest: true })
  const outcome = await runPick(source, recent.items[0], call, { shareId: 'shareA' })
  assert.deepEqual(calls[2], ['microsoft.importFile', { driveId: 'b!drive1', itemId: '01ITEM1', shareId: 'shareA', suggest: true }])
  assert.deepEqual([outcome.kind, outcome.actionId], ['suggestion', 'act1'])
  assert.match(outcome.reply, /keep or discard/)
  // a lapsed connection at the pick turns the card back to Connect
  const lapsed = await runPick(source, recent.items[0], async () => { throw { error: 'needs_sign_in', reason: 'Connect Microsoft again.' } }, { shareId: 'shareA' })
  assert.deepEqual([lapsed.kind, lapsed.again], ['connect', true])
})

test('the shape names what microsoft.browse really answers, and microsoft.importFile takes what the card sends', () => {
  const registry = createAppRegistry({ microsoftImport: true, extraActions: microsoftActions(() => ({})) })
  const browse = registry.get('microsoft.browse')
  const item = browse.output.properties[MICROSOFT_PICK_SHAPE.list].items.properties
  for (const field of [MICROSOFT_PICK_SHAPE.title, MICROSOFT_PICK_SHAPE.when, ...MICROSOFT_PICK_SHAPE.keys, ...Object.keys(MICROSOFT_PICK_SHAPE.only)]) assert.ok(item[field], `entries have ${field}`)
  assert.deepEqual(browse.input.properties.where.enum.filter((w) => w === MICROSOFT_PICK_SHAPE.ask.where || w === MICROSOFT_PICK_SHAPE.askQuery.where), ['recent', 'search'])
  assert.equal(browse.input.properties.query.maxLength, MICROSOFT_PICK_SHAPE.queryMax)
  assert.equal(registry.get(MICROSOFT_PICK_SHAPE.status).kind, 'read')
  const run = registry.get('microsoft.importFile').input.properties
  for (const field of [...MICROSOFT_PICK_SHAPE.keys, 'shareId', 'suggest']) assert.ok(run[field], `microsoft.importFile takes ${field}`)
  assert.ok(registry.get('microsoft.connect').input.properties.shareId, 'Connect can name the slate whose chat it comes back to')
  // read only by the person: never an agent's, so no agent tool reads anyone's files
  for (const id of ['microsoft.browse', 'microsoft.importFile', 'microsoft.connect']) assert.deepEqual(registry.get(id).principals, ['person'], id)
})

test('same tab from the chat: Connect on a slate comes back to that slate\'s chat; only that address shape is ever kept', async () => {
  assert.equal(chatReturn('shareA', 'microsoft'), '/canvas/shareA?chat=import-microsoft')
  assert.ok(CHAT_RETURN.test('/canvas/shareA?chat=import-microsoft') && isReturnPath('/canvas/shareA?chat=import-microsoft'))
  for (const bad of [['../x', 'microsoft'], ['a/b', 'microsoft'], ['shareA', 'Microsoft'], ['shareA', 'x'], [null, 'microsoft'], ['shareA?x=1', 'microsoft']]) assert.equal(chatReturn(...bad), null, String(bad))
  for (const bad of ['https://evil.example/canvas/a?chat=import-microsoft', '//evil.example', '/canvas/a?chat=import-microsoft&next=//evil', '/canvas/a', '/projects']) assert.equal(isReturnPath(bad), false, bad)
  assert.ok(isReturnPath(`/recipes/install/x?i=${'B'.repeat(22)}`) && WIZARD_RETURN.test(`/recipes/install/x?i=${'B'.repeat(22)}`), 'the wizard\'s address still goes back')
  // microsoft.connect with shareId asks the sign-in to come back to the chat; with nothing, the window as before
  const started = []
  const service = createMicrosoftService({
    vault: { available: () => true }, accounts: { get: async () => null }, fetch: async () => { throw new Error('no network') },
    apps: async () => ({ microsoft: { clientId: '11111111-2222-3333-4444-555555555555', clientSecret: 's' } }), enabled: async () => true,
    signIn: { startNative: async (args) => { started.push(args); return { flowId: 'f', authHost: 'login.microsoftonline.com' } } },
  })
  const ana = { kind: 'person', userId: 'ana' }
  await service.connect(ana, { shareId: 'shareA' })
  await service.connect(ana, {})
  await service.connect(ana, { shareId: '../../evil' })
  assert.deepEqual(started.map((s) => s.returnTo), ['/canvas/shareA?chat=import-microsoft', null, null])
})

test('the callback sends the tab back to the chat, saying how it went', async () => {
  const ORIGIN = 'https://app.test'
  const rows = new Map()
  const flows = {
    insert: async (flow) => { rows.set(flow._id, { ...flow }) },
    get: async (id) => (rows.has(id) ? { ...rows.get(id) } : null),
    claim: async (id, status, set) => { const row = rows.get(id); if (!row || row.status !== status) return null; Object.assign(row, set); return { ...row } },
    takeByState: async (stateHash) => { const row = [...rows.values()].find((r) => r.stateHash === stateHash && !r.taken); if (!row) return null; row.taken = true; return { ...row } },
    update: async (id, set) => { Object.assign(rows.get(id) || {}, set) },
  }
  let state = null
  const signIn = createSignIn({ flows, clients: {}, vault: { available: () => true }, master: null, fetch: async () => new Response('{}'), origin: () => ORIGIN, now: () => Date.UTC(2026, 11, 4, 12), natives: { microsoft: async () => ({ host: 'login.microsoftonline.com' }) } })
  const routes = signInRoutes({ signIn: () => signIn, origin: () => ORIGIN, userFor: async () => 'ana' })
  const callback = routes.find((r) => r.method === 'GET' && /callback/.test(r.path))
  const start = routes.find((r) => r.method === 'POST' && /start/.test(r.path))
  const response = () => {
    const res = { statusCode: 200, headers: {}, body: null }
    res.setHeader = (k, v) => { res.headers[k.toLowerCase()] = v }
    res.status = (code) => { res.statusCode = code; return res }
    res.end = () => res
    res.send = (body) => { res.body = body; return res }
    res.json = (body) => { res.body = body; return res }
    return res
  }
  const begin = async () => {
    const { flowId } = await signIn.startNative({ userId: 'ana', kind: 'microsoft', issuer: 'https://login.microsoftonline.com', authorize: (s) => { state = s; return `https://login.microsoftonline.com/authorize?state=${s}` }, returnTo: chatReturn('shareA', 'microsoft') })
    const res = response()
    await start.handler({ body: { flow: flowId }, headers: {} }, res)
    return `${COOKIE_PREFIX}${flowId}=${String(res.headers['set-cookie']).split(';')[0].split('=')[1]}`
  }
  const first = await begin()
  const accepted = response()
  await callback.handler({ query: { state, code: 'c1' }, headers: { cookie: first } }, accepted)
  assert.equal(accepted.statusCode, 302)
  assert.equal(accepted.headers.location, `${ORIGIN}/canvas/shareA?chat=import-microsoft&microsoft=connected`)
  const cookie = await begin()
  const canceled = response()
  await callback.handler({ query: { state, error: 'access_denied' }, headers: { cookie } }, canceled)
  assert.equal(canceled.headers.location, `${ORIGIN}/canvas/shareA?chat=import-microsoft&microsoft=cancelled`)
})

test('back on the slate: Ask Slatebox opens and asks the import again, and the address forgets it', () => {
  assert.deepEqual(chatReturnAsk('?chat=import-microsoft&microsoft=connected'), { text: 'import from microsoft', drop: ['chat', 'microsoft'], outcome: 'connected' })
  assert.equal(chatReturnAsk(new URLSearchParams('chat=import-microsoft&microsoft=refused')).outcome, 'refused')
  assert.equal(chatReturnAsk('?chat=import-microsoft').outcome, null)
  for (const bad of ['', '?chat=import-', '?chat=export-microsoft', '?chat=import-Microsoft', '?present=1']) assert.equal(chatReturnAsk(bad), null, bad)
  const toolbar = read('web/app/imports/ui/components/CanvasToolbar.jsx')
  assert.match(toolbar, /const chatBack = chatReturnAsk\(search\)/)
  assert.match(toolbar, /chatBack\.drop\.forEach\(\(key\) => rest\.delete\(key\)\)\n\s+setSearch\(rest, \{ replace: true \}\)\n\s+setAskOpen\(true\)\n\s+setChatAsk\(\{ text: chatBack\.text, nonce: Date\.now\(\) \}\)/)
  assert.match(toolbar, /enterpriseSlots\.get\('chat\.importSources'\)\) \|\| enterpriseSlots\.status\(\) === 'off'/, 'asks only once the import sources are here')
})

test('the page wires it to the switch: the source only where it is on, the plain words where it is off', () => {
  const client = read('enterprise/client/index.jsx')
  assert.match(client, /const microsoftOn = microsoftImportHere\(\)/)
  assert.match(client, /microsoft: microsoftOn \? \{ connect: connectMicrosoftFromChat \} : null/)
  assert.match(client, /api\.fill\('chat\.importUnavailable', chatImportUnavailable\(\{ microsoftOn \}\)\)/)
  const chat = read('web/app/imports/ui/components/NativeCanvasConversation.jsx')
  assert.match(chat, /importUnavailable:enterpriseSlots\.get\('chat\.importUnavailable'\) \|\| \[\]/)
  assert.match(chat, /if\(picked && !picked\.card && picked\.say\) \{\n\s+remember\(\{id,message,reply:picked\.say\}\)\n\s+return replyAnswer\(picked\.say\)/)
})
