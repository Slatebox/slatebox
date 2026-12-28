// Conversational parity, unit 3: Ask Slatebox's export rows (web/app/imports/api/common/chat-intents/export.mjs)
// and the Save to matcher they lean on (enterprise/common/places.mjs matchSaveTo). Every destination and
// format the Export dialog offers is reachable in words; drawing asks never are; destinations are found by
// the entries' own names, never a vendor list in the MIT code.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/chat-intents-export.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { matchChatIntent } from '../web/app/imports/api/common/chat-intents/index.mjs'
import { DOWNLOAD_FORMAT_IDS, DOWNLOAD_FORMATS, downloadCall, embedState, EXPORT_ROWS, exportReply, formatOf, namesSaveTo, registerSaveToNames } from '../web/app/imports/api/common/chat-intents/export.mjs'
import { destinationWords, entriesFor, matchSaveTo } from '../enterprise/common/places.mjs'
import { SLATE_EXPORT_FORMATS } from '../web/app/server/actions/slate-export.mjs'
import { GALLERY, NATIVE_CARDS } from '../enterprise/common/gallery.mjs'

const SAVE_TO_LABELS = entriesFor([...GALLERY, ...NATIVE_CARDS.filter((n) => !GALLERY.some((c) => c.id === n.id))], 'export.saveTo').map(({ entry }) => entry.label)
// The Save to rows places.list gives, in the gallery's order (system: the card's name, as the server words it).
const ROWS = entriesFor([...GALLERY, ...NATIVE_CARDS.filter((n) => !GALLERY.some((c) => c.id === n.id))], 'export.saveTo')
  .map(({ card, entry, entryId }) => ({ entryId, cardId: card.id, system: card.name, label: entry.label, state: 'ready' }))

test('every row names its registry action, card and MCP tool; Save to is the person\'s own click', () => {
  assert.deepEqual(EXPORT_ROWS.map((r) => [r.intent, r.actionId, r.card, r.mcpTool]), [
    ['export.mermaid', 'slates.exportMermaid', 'mermaid', 'export_mermaid'],
    ['export.embed', 'embeds.get', 'embed', 'get_embed'],
    ['export.video', 'client.makeVideo', 'video', null],
    ['export.download', 'exports.slate', 'download', 'export_slate'],
    ['export.saveTo', 'places.saveTo', 'save-to', 'save_to'],
  ])
  const saveTo = EXPORT_ROWS.find((r) => r.intent === 'export.saveTo')
  assert.equal(saveTo.personOnly, true)
  assert.match(saveTo.personOnlyReason, /person's own click/)
  for (const row of EXPORT_ROWS) assert.ok(Object.isFrozen(row), row.intent)
})

test('Save to in words: each destination the Export dialog offers, with what follows "to" kept for the card to resolve', () => {
  registerSaveToNames(SAVE_TO_LABELS)
  const to = (say) => {
    const m = matchChatIntent(say)
    assert.equal(m?.intent, 'export.saveTo', say)
    return m.args.to
  }
  assert.equal(to('export to Canva'), 'Canva')
  assert.equal(to('Export this slate to Canva.'), 'Canva')
  assert.equal(to('please save it to Google Drive'), 'Google Drive')
  assert.equal(to('save as a Google Doc'), 'a Google Doc')
  assert.equal(to('export as Google Slides'), 'Google Slides')
  assert.equal(to('make Google Slides'), 'Google Slides')
  assert.equal(to('create a Canva design from this'), 'a Canva design from this')
  assert.equal(to('send to Gamma'), 'Gamma')
  assert.equal(to('send it to Gamma webpage'), 'Gamma webpage')
  assert.equal(to('put it in my Drive'), 'my Drive')
  assert.equal(to('can you export it to canva graphic please'), 'canva graphic')
  // "make ..." only for an entry's own name: nothing registered, nothing read
  registerSaveToNames([])
  assert.equal(matchChatIntent('make Google Slides'), null)
  assert.equal(matchChatIntent('export to Canva').intent, 'export.saveTo', '"export to" needs no names')
  registerSaveToNames(SAVE_TO_LABELS)
  assert.equal(namesSaveTo('Google Slides of this'), true)
  assert.equal(namesSaveTo('a Gamma deck'), false)
})

test('the matcher finds each destination among the Save to entries by their own names', () => {
  const id = (words) => matchSaveTo(ROWS, words)?.entry.entryId ?? null
  assert.equal(id('Canva'), 'canva.canva-design')
  assert.equal(id('canva graphic please'), 'canva.canva-graphic')
  assert.equal(id('a Canva picture'), 'canva.canva-graphic')
  assert.equal(id('Google Drive'), 'googledrive.drive')
  assert.equal(id('my Drive'), 'googledrive.drive')
  assert.equal(id('a Google Doc'), 'googledrive.gdocs')
  assert.equal(id('Google Docs'), 'googledrive.gdocs')
  assert.equal(id('Google Slides'), 'googledrive.gslides')
  assert.equal(id('slides'), 'googledrive.gslides')
  assert.equal(id('Gamma'), 'gamma.gamma-doc')
  assert.equal(id('Gamma webpage'), 'gamma.gamma-web')
  assert.equal(id('a gamma web page'), 'gamma.gamma-web')
  assert.equal(id('Gamma deck'), 'gamma.gamma-doc', 'naming the agent counts most: never Google Slides')
  assert.equal(id('my notes'), null)
  assert.equal(id(''), null)
  // the same agent's other entries come along (Canva's graphic beside its design)
  assert.deepEqual(matchSaveTo(ROWS, 'Canva').others.map((e) => e.entryId), ['canva.canva-graphic'])
  assert.deepEqual(destinationWords('a Google Docs copy, please'), ['google', 'doc'])
})

test('download formats in words: PDF, PNG, SVG, PowerPoint, Excalidraw, draw.io and Mermaid; each with the action its Download runs', () => {
  const format = (say) => {
    const m = matchChatIntent(say)
    assert.equal(m?.intent, 'export.download', say)
    return [m.args.format, m.actionId, m.mcpTool]
  }
  assert.deepEqual(format('download as PDF'), ['pdf', 'exports.slate', 'export_slate'])
  assert.deepEqual(format('export as PNG'), ['png', 'exports.slate', 'export_slate'])
  assert.deepEqual(format('give me a picture'), ['png', 'exports.slate', 'export_slate'])
  assert.deepEqual(format('save it as an SVG file'), ['svg', 'exports.slate', 'export_slate'])
  assert.deepEqual(format('download as PowerPoint'), ['pptx', 'exports.presentation', 'export_presentation'])
  assert.deepEqual(format('export to pptx'), ['pptx', 'exports.presentation', 'export_presentation'])
  assert.deepEqual(format('export as Excalidraw'), ['excalidraw', 'exports.slate', 'export_slate'])
  assert.deepEqual(format('save as draw.io'), ['drawio', 'exports.slate', 'export_slate'])
  assert.deepEqual(format('save to PDF'), ['pdf', 'exports.slate', 'export_slate'], 'a format after "to" is a download, not a Save to')
  assert.deepEqual(format('download'), [null, 'exports.slate', 'export_slate'])
  assert.deepEqual(format('download this slate'), [null, 'exports.slate', 'export_slate'])
  assert.deepEqual(DOWNLOAD_FORMAT_IDS, ['pdf', 'png', 'svg', 'pptx', 'excalidraw', 'drawio', 'mermaid'])
  assert.deepEqual(downloadCall('pptx', 's1'), { action: 'exports.presentation', input: { shareId: 's1', format: 'pptx' }, tool: 'export_presentation' })
  assert.deepEqual(downloadCall('drawio', 's1'), { action: 'exports.slate', input: { shareId: 's1', format: 'drawio' }, tool: 'export_slate' })
  assert.equal(downloadCall('exe', 's1'), null)
  // the whole slate, said so: a design on it is not its pages alone
  for (const say of ['download the whole slate as a PDF', 'give me the entire board as a PDF', 'download everything as a PDF', 'export this whole slate as PDF']) assert.deepEqual(matchChatIntent(say)?.args, { format: 'pdf', whole: true }, say)
  assert.deepEqual(matchChatIntent('download the whole slate')?.args, { format: null, whole: true })
  assert.deepEqual(matchChatIntent('download my slate as a PDF')?.args, { format: 'pdf' })
  assert.deepEqual(downloadCall('pdf', 's1', { whole: true }).input, { shareId: 's1', format: 'pdf', layout: 'fit' })
  assert.deepEqual(downloadCall('png', 's1', { whole: true }).input, { shareId: 's1', format: 'png' })
  assert.equal(formatOf('the diagrams.net file'), 'drawio')
  // the formats the Download card offers are the ones exports.slate writes, plus the presentation's PowerPoint
  for (const f of DOWNLOAD_FORMATS.filter((f) => f.action === 'exports.slate')) assert.ok(SLATE_EXPORT_FORMATS.includes(f.id), f.id)
})

test('Mermaid and embed in words', () => {
  for (const say of ['give me the Mermaid', 'show this as mermaid', 'export as mermaid', 'copy it as Mermaid', 'what is the mermaid for this', 'mermaid code']) {
    assert.equal(matchChatIntent(say)?.intent, 'export.mermaid', say)
  }
  for (const say of ['make an embed', 'embed code', 'get the embed code', 'embed this slate', 'embed this in our wiki', 'how do I embed this?']) {
    assert.equal(matchChatIntent(say)?.intent, 'export.embed', say)
  }
})

test('drawing asks stay drawing: no card for "draw an export pipeline" and its like', () => {
  for (const say of [
    'draw an export pipeline', 'export pipeline', 'make a flowchart of our export process', 'add notes about saving to the cloud later',
    'make a Gamma deck', 'an export/import plan with three steps', 'save time by automating exports, then review', 'create a mind map about Canva',
    '@Gamma send this to Gamma', 'downloads per month by region as a chart', 'plan the PDF export feature: research, build, ship and measure the results for a quarter',
  ]) assert.equal(matchChatIntent(say), null, say)
})

test('the words above each card, and the Embed card\'s states', () => {
  assert.match(exportReply('export.saveTo', { to: 'Canva' }), /^Here is what saving to Canva sends and where it lands\. Nothing leaves Slatebox until you choose to send it\.$/)
  assert.equal(exportReply('export.download', { format: 'pptx' }), 'Here is the PowerPoint download.')
  assert.equal(exportReply('export.download', { format: null }), 'Pick a format, then Download.')
  assert.equal(exportReply('nope'), null)
  assert.deepEqual(embedState({ visibility: 'public', answer: { html: '<iframe></iframe>', url: 'https://x/canvas/s' } }), { kind: 'code', html: '<iframe></iframe>', url: 'https://x/canvas/s' })
  assert.equal(embedState({ visibility: 'private' }).reason, 'private')
  assert.equal(embedState({ visibility: 'public', error: { error: 'not_embeddable', reason: 'Only a view-only link embeds.', details: { reason: 'editable' } } }).message, 'Only a view-only link embeds.')
  assert.equal(embedState({ visibility: 'unlisted', error: { error: 'not_found' } }).reason, 'unlisted')
  // copy: agent, not AI; US spelling
  for (const row of EXPORT_ROWS) assert.ok(!/\bAI\b/.test(JSON.stringify(row)) && !/\bAI\b/.test(row.personOnlyReason || ''))
  assert.ok(!/colour|organis|favour/i.test(readFileSync(new URL('../web/app/imports/api/common/chat-intents/export.mjs', import.meta.url), 'utf8')))
})

// Review of unit 3 (2026-12-04): everyday ways to ask, and words that are not a Save to stay with the drawing or Share.
test('Save to in everyday words: courtesy is not part of the destination; a copy, over to, open in, I want it in, Canva export', () => {
  registerSaveToNames(SAVE_TO_LABELS)
  const vendors = [{ id: 'canva', name: 'Canva' }, { id: 'notion', name: 'Notion' }, { id: 'posthog', name: 'PostHog' }]
  const to = (say) => {
    const m = matchChatIntent(say, { vendors })
    assert.equal(m?.intent, 'export.saveTo', say)
    return m.args
  }
  assert.deepEqual(to('export this to canva please'), { to: 'canva' })
  assert.deepEqual(to('can you export this slate to Canva for me?'), { to: 'Canva' })
  assert.deepEqual(to('save a copy to my Google Drive'), { to: 'my Google Drive' })
  assert.deepEqual(to('send this over to Gamma'), { to: 'Gamma' })
  assert.deepEqual(to('open this in Canva'), { to: 'Canva' })
  assert.deepEqual(to('I want this in Canva'), { to: 'Canva' })
  assert.deepEqual(to('Canva export'), { to: 'Canva' })
  assert.deepEqual(to('share this to canva'), { to: 'canva' })
  assert.deepEqual(to('get this into Google Drive'), { to: 'Google Drive' })
  assert.deepEqual(to('save the slate to google docs thanks'), { to: 'google docs' })
  // a Drive save that names its file: the card starts on it
  assert.deepEqual(to('save it to my drive as a pdf'), { to: 'my drive as a pdf', format: 'pdf' })
  // export and upload say out of Slatebox on their own: the card then says what this slate can be saved to
  assert.deepEqual(to('export to notion'), { to: 'notion' })
  assert.deepEqual(to('export this to figma'), { to: 'figma' })
})

test('not a Save to: places on the slate, people, projects and Slatebox\'s own things go on to the drawing, Share or projects', () => {
  registerSaveToNames(SAVE_TO_LABELS)
  for (const say of [
    'put this in a box', 'copy it to the right', 'push it to the left', 'put it on the board', 'save it in my notes',
    'send this to the team', 'send this to sarah@example.com', 'export to sarah@example.com', 'copy this into a new slate',
    'save this to a project', 'save to Q4 planning project', 'open this in a new tab', 'save for later', 'export for print',
    'copy this to my clipboard',
  ]) {
    const m = matchChatIntent(say, { vendors: [{ id: 'canva', name: 'Canva' }] })
    assert.ok(!m || !m.intent.startsWith('export.'), say + ' -> ' + m?.intent)
  }
})

test('Download in everyday words: a bare export, the slides or deck, an image', () => {
  const format = (say) => {
    const m = matchChatIntent(say)
    assert.equal(m?.intent, 'export.download', say)
    return m.args.format
  }
  assert.equal(format('export'), null)
  assert.equal(format('export this slate'), null)
  assert.equal(format('download the slides'), 'pptx')
  assert.equal(format('export the presentation'), 'pptx')
  assert.equal(format('export the deck'), 'pptx')
  assert.equal(format('can I get this as an image'), 'png')
  assert.equal(format('send me a pdf'), 'pdf')
  assert.equal(matchChatIntent('download the slides').actionId, 'exports.presentation')
  // Google Slides is a Save to, never the PowerPoint download
  assert.equal(matchChatIntent('export to google slides')?.intent, 'export.saveTo')
})
