// The launch-day welcome slate, "Where Slatebox fits" (welcome-ecosystem.mjs, server/first-slate-board.mjs
// welcomeSlateContent; slates made with it keep it, none is made any more), what plain /new still opens, the page's words, its
// chips (each sends a drawing ask to Ask Slatebox) and where its claims come from.
import { strict as assert } from 'node:assert'
import test from 'node:test'
import fs from 'node:fs'
import {
  ECOSYSTEM_ASKS, ECOSYSTEM_KEY, ECOSYSTEM_TITLE, LANDSCAPE, DIFFERENT, SOURCES_URL, CONNECT_URL, askLink, askOfLink, ecosystemOperations,
} from '../web/app/imports/api/common/welcome-ecosystem.mjs'
import { welcomeSlateContent } from '../web/app/server/first-slate-board.mjs'
import { creationRoute, launchWelcome, linkedWords } from '../web/app/imports/api/common/first-slate-route.mjs'
import { firstRunGreeting, FIRST_RUN_GREETING } from '../web/app/imports/api/common/first-slate-starters.mjs'
import { asksForDrawingKind, asksForSlateDrawing } from '../web/app/imports/api/common/slate-ask.mjs'
import { linkOrigins, CLOUD_ORIGINS } from '../web/app/imports/api/common/slate-links.mjs'

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), 'utf8')
const plain = (text) => String(text || '').replace(/​/g, '').replace(/\s+/g, ' ').trim()

test('ref=hn and ref=producthunt are greeted and asked; the slate once made for them still draws; plain /new is unchanged', () => {
  for (const [search, key, name] of [['?ref=hn', 'hn', 'Hacker News'], ['?ref=producthunt', 'producthunt', 'Product Hunt']]) {
    const welcome = launchWelcome({ search })
    assert.equal(welcome.key, key)
    assert.equal(welcome.slate, undefined)
    assert.equal(creationRoute({ search, profileStart: { job: 'week', v: 1 } }), 'first')
    const content = welcomeSlateContent({ welcome: key, origin: 'https://app.slatebox.com/' })
    assert.equal(content.options.name, ECOSYSTEM_TITLE)
    assert.equal(content.options.firstRun.key, ECOSYSTEM_KEY)
    assert.equal(content.options.firstRun.welcome, key)
    assert.deepEqual(content.options.firstRun.starters.map((item) => item.text), [...ECOSYSTEM_ASKS])
    assert.equal(content.creative, undefined, 'no board: Ask Slatebox on it is the canvas agent')
    assert.equal(content.nativeCanvasDrawing, true)
    assert.equal(content.options.containerStyle.backgroundColor, '#E9EDF6')
    assert.ok(content.nodes.length >= 60, `a full page of real notes (${content.nodes.length})`)
    // its greeting says hello by name and points at the chips
    assert.match(firstRunGreeting(content.options.firstRun), new RegExp(`^Welcome, ${name}\\. .*chip`))
  }
  // plain /new and the other first runs: as before
  assert.equal(launchWelcome({ search: '' }), null)
  assert.equal(creationRoute({}), 'first')
  assert.equal(creationRoute({ member: true }), 'blank')
  assert.equal(firstRunGreeting({ key: 'ship.team' }), FIRST_RUN_GREETING)
  assert.match(firstRunGreeting({ key: 'ship.team', welcome: 'hn' }), /Try a starter, or just say what to change\.$/)
})

test('the page: no placeholder words, no "AI", every note on the page, the page locked, chips on top of it', () => {
  const content = welcomeSlateContent({ welcome: 'hn' })
  const page = content.nodes.find((node) => node.options.id === 'eco-page').options
  assert.equal(page.isLocked, true)
  assert.equal(content.nodes[0].options.id, 'eco-page', 'the page is drawn first, under everything')
  const texts = content.nodes.map((node) => plain(node.options.text)).filter(Boolean)
  assert.ok(texts.length >= 30, String(texts.length))
  for (const text of texts) {
    assert.doesNotMatch(text, /\b(?:lorem|ipsum|placeholder|todo|tbd|your topic|replace by)\b|\{\{|\[\[/i, text)
    assert.doesNotMatch(text, /\bAI\b/, text)
    // all-caps tokens: only the real names (MIT, MCP, SCIM, URL), never a placeholder
    for (const word of text.match(/\b[A-Z]{3,}\b/g) || []) assert.ok(['MIT', 'MCP', 'SCIM', 'URL', 'AFFINE'].includes(word.toUpperCase()), `${word} in "${text}"`)
    // US spelling
    assert.doesNotMatch(text, /\b(?:colour|organis|favour|centre|licence)\w*/i, text)
  }
  for (const node of content.nodes) {
    const o = node.options
    assert.ok(o.xPos >= 0 && o.yPos >= 0 && o.xPos + o.width <= page.width + 0.5 && o.yPos + o.height <= page.height + 0.5, `${o.id} sits on the page`)
  }
  // the four parts
  for (const words of ['Where Slatebox fits', 'The landscape', 'What’s different', 'Try it right here', 'Sources']) assert.ok(texts.some((text) => text.startsWith(words)), words)
  for (const tool of LANDSCAPE) assert.ok(texts.some((text) => text.includes(tool.name)), tool.name)
  for (const item of DIFFERENT) assert.ok(texts.some((text) => text.includes(item.title)), item.title)
  const sources = content.nodes.find((node) => node.options.id === 'eco-sources').options
  assert.equal(sources.link.data, SOURCES_URL)
  assert.equal(content.nodes.find((node) => node.options.id === 'eco-mcp').options.link.data, CONNECT_URL)
})

test('claims: each tool sits where its compare page puts it; Slatebox alone is open, self-hosted and on the team board', () => {
  const at = Object.fromEntries(LANDSCAPE.map((tool) => [tool.name, `${tool.row}/${tool.column}`]))
  assert.equal(at.Slatebox, 'boards/open')
  assert.equal(at.tldraw, 'chat/available', 'tldraw is source available, not open source')
  assert.equal(at.Excalidraw, 'chat/open')
  assert.equal(at['draw.io'], 'chat/open')
  assert.equal(at.AFFiNE, 'reads/open', 'AFFiNE writing is in development builds only')
  assert.equal(at.Miro, 'boards/closed')
  assert.equal(LANDSCAPE.filter((tool) => tool.row === 'boards' && tool.column === 'open').length, 1)
  const fact = (name) => LANDSCAPE.find((tool) => tool.name === name).fact
  // Excalidraw+ (hosted, closed) edits a team workspace (compare/excalidraw): placed there, not hidden in the chat row
  assert.equal(at['Excalidraw+'], 'boards/closed')
  // the app's enterprise/ folder is not MIT: the page says so beside the MIT claim
  assert.match(fact('Slatebox'), /source-available/)
  assert.match(DIFFERENT[0].body, /source-available/)
  // every tool's note id is its own
  const ids = LANDSCAPE.map((tool) => tool.name.split(',')[0].toLowerCase().replace(/\+/g, '-plus').replace(/[^a-z0-9]+/g, '-').replace(/-+$/, ''))
  assert.equal(new Set(ids).size, ids.length)
  assert.match(fact('Miro'), /100 calls a day/)
  assert.match(fact('FigJam'), /20 calls a month/)
  assert.match(fact('tldraw'), /license key/)
  assert.match(fact('draw.io'), /Apache 2\.0/)
  // nothing said of a tool that its compare row does not say: no "only", "can't", "no" about others
  for (const tool of LANDSCAPE.filter((item) => !item.us)) assert.doesNotMatch(tool.fact, /\b(?:can’t|cannot|doesn’t|no longer|worse|lacks)\b/i, tool.name)
})

test('chips: each sends a drawing ask; the link opens /new with the words anywhere else', () => {
  const origin = 'https://test.slatebox.com'
  const { operations, chips } = ecosystemOperations({ origin })
  assert.equal(chips.length, 3)
  for (const [i, chip] of chips.entries()) {
    const op = operations.find((item) => item.ids[0] === chip.id)
    assert.equal(op.style.link, askLink(ECOSYSTEM_ASKS[i], origin))
    // on the canvas: the ask, on either cloud origin
    assert.equal(askOfLink({ show: true, type: 'url', data: op.style.link }, linkOrigins(origin)), ECOSYSTEM_ASKS[i])
    assert.equal(askOfLink(op.style.link, [...CLOUD_ORIGINS]), ECOSYSTEM_ASKS[i])
    // anywhere else: /new with the words filled in
    assert.equal(linkedWords(new URL(op.style.link).search), ECOSYSTEM_ASKS[i])
    // a drawing: the canvas agent draws it (and on a slate with a board, the board's turn would hand it on)
    assert.ok(asksForSlateDrawing(ECOSYSTEM_ASKS[i], null) || asksForDrawingKind(ECOSYSTEM_ASKS[i], null), ECOSYSTEM_ASKS[i])
  }
  // not an ask: another site, another path, no flag, a link turned off
  assert.equal(askOfLink('https://evil.example/new?say=x&ask=1', linkOrigins(origin)), null)
  assert.equal(askOfLink(`${origin}/canvas/abc?say=x&ask=1`, linkOrigins(origin)), null)
  assert.equal(askOfLink(`${origin}/new?say=x`, linkOrigins(origin)), null)
  assert.equal(askOfLink({ show: false, type: 'url', data: askLink('x', origin) }, linkOrigins(origin)), null)
  assert.equal(askOfLink(askLink('a\u0000b\nc', origin), linkOrigins(origin)), 'a b c')
  // the server writes its own origin into the chips
  const content = welcomeSlateContent({ welcome: 'hn', origin: 'https://slates.example.org/' })
  assert.equal(new URL(content.nodes.find((node) => node.options.id === 'eco-chip-0').options.link.data).origin, 'https://slates.example.org')
})

test('the canvas: a chip click asks Ask Slatebox, which opens beside the welcome slate', () => {
  const canvas = read('../web/app/imports/ui/pages/Canvas.jsx')
  assert.match(canvas, /const asked = askOfLink\(link, linkOrigins\(window\.location\.origin\)\)\n\s+if \(asked && askChipRef\.current\) \{\n\s+releaseAskChip\(node\?\.slate, node\)\n\s+return askChipRef\.current\(asked\)/)
  assert.match(canvas, /setStartDraw\(\{ shareId: id, text, nonce: Date\.now\(\) \}\)/)
  assert.match(canvas, /askChipRef\.current = nativeBoard\?\.canConverse && id \?/)
  assert.match(canvas, /sBase\.options\?\.firstRun\?\.welcome\)/)
  const conversation = read('../web/app/imports/ui/components/NativeCanvasConversation.jsx')
  assert.match(conversation, /!talk && board\.options\?\.firstRun\?\.welcome && <ChatTurn who="slatebox">\{firstRunGreeting\(board\.options\.firstRun,\{own:isOwner\}\)\}<\/ChatTurn>/)
  const page = read('../web/app/imports/ui/pages/FirstSlate.jsx')
  assert.doesNotMatch(page, /welcome: welcome\.key/, 'no new slate of this kind is asked for')
})
