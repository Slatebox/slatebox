// Conversational parity, unit 3: export, download and Save to in Ask Slatebox (owner, 2026-12-04: "export to
// Canva"). One transcript per action: what the person types, the intent and card it gives, and the exact
// action calls a click on that card makes. Save to resolves through the real connector service (places.saveTo
// over the slate's Save to entries), so a destination is found by the entries' own names, not a vendor list;
// every outward write is the person's click on the card (or Approve on Gamma's), never the agent's.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/chat-transcripts/export.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { playTranscript, registerCardDriver } from './harness.mjs'
import { exportWorld } from './export-world.mjs'
import { downloadCall, embedState, registerSaveToNames } from '../../web/app/imports/api/common/chat-intents/export.mjs'
import { clickSteps, plainArgs, readPending, renderArgs, saveToState } from '../../enterprise/client/places/place-model.mjs'
import { entriesFor } from '../../enterprise/common/places.mjs'
import { GALLERY, NATIVE_CARDS } from '../../enterprise/common/gallery.mjs'

// "make Google Slides" reads as a Save to for the entries' own names, as the enterprise code registers them.
registerSaveToNames(entriesFor([...GALLERY, ...NATIVE_CARDS.filter((n) => !GALLERY.some((c) => c.id === n.id))], 'export.saveTo').map(({ entry }) => entry.label))

// What the browser draws for a render step: recorded, and stood in for by small data.
const drawn = []
const draw = async (format) => {
  drawn.push(format)
  return format === 'slides' ? [{ title: 'Q1 plan', image: 'data:image/png;base64,AA' }] : `data:${format === 'pdf' ? 'application/pdf' : 'image/png'};base64,AA`
}

// The Save to card (ChatSaveTo.jsx): places.saveTo resolve as it opens, then the entry's own card (PlaceCard).
// Its button runs clickSteps: the entry's own action from the person's click (after drawing what it takes),
// or for Gamma places.run (its card) and connectors.approve (Approve).
registerCardDriver('save-to', {
  async open(intent, { call, shareId }) {
    let state
    try {
      state = saveToState(await call('places.saveTo', { shareId, to: intent.args.to, check: true }))
    } catch (error) {
      state = saveToState(null, { reason: error.message, error: error.code, details: error.details })
    }
    return { state, card: state.kind === 'connect' || state.kind === 'unset' ? 'connect' : state.kind, entry: state.entry, steps: clickSteps(state.entry) }
  },
  async click(model, button, { call, shareId }) {
    if (button !== 'approve') throw new Error(`the Save to card has no ${button} button`)
    const entry = model.entry
    if (entry.runs === 'action') {
      const args = entry.client === 'render' ? await renderArgs(entry, { format: entry.formats?.[0] || null, draw }) : plainArgs(entry)
      return call(entry.action, { shareId, ...args })
    }
    const ran = await call('places.run', { shareId, entryId: entry.id })
    return call('connectors.approve', { cardId: ran.cards[0].cardId })
  },
})

// The Download card (DownloadCard.jsx): a format chip, then Download runs downloadCall's action.
registerCardDriver('download', {
  async open(intent) {
    return { format: intent.args.format || 'pdf' }
  },
  async click(model, button, { call, shareId }) {
    if (button !== 'download') throw new Error(`the Download card has no ${button} button`)
    const { action, input } = downloadCall(model.format, shareId)
    return call(action, input)
  },
})

// The Mermaid card (MermaidCard.jsx): slates.exportMermaid as it opens; Copy copies its text (no call).
registerCardDriver('mermaid', {
  async open(intent, { call, shareId }) {
    return { out: await call('slates.exportMermaid', { shareId }), buttons: ['copy', 'download'] }
  },
  async click(model, button) {
    if (button === 'copy') return { copied: model.out.mermaid }
    throw new Error(`the Mermaid card has no ${button} button`)
  },
})

// The Embed card (EmbedCard.jsx): embeds.get for the slate's link as it opens; Copy copies the code.
registerCardDriver('embed', {
  async open(intent, { call, shareId }) {
    let state
    try {
      state = embedState({ visibility: 'public', answer: await call('embeds.get', { url: `https://test.slatebox.com/canvas/${shareId}` }) })
    } catch (error) {
      state = embedState({ visibility: 'public', error })
    }
    return { state }
  },
  async click(model, button) {
    if (button === 'copy') return { copied: model.state.html }
    throw new Error(`the Embed card has no ${button} button`)
  },
})

// The real service behind Save to, as Ada in the app; the outward actions are stubbed and recorded.
const saveToAnswers = (w, extra = {}) => ({
  'places.saveTo': (args) => w.service.placesSaveTo(w.ada, args),
  'places.run': (args) => w.service.placesRun(w.ada, args),
  'connectors.approve': (args) => w.service.approve(w.ada, args),
  'slates.saveToCanva': (args) => ({ format: args.format, link: 'https://www.canva.com/design/D1/edit', what: 'slate', warnings: [] }),
  'google.saveToDrive': () => ({ link: 'https://drive.google.com/file/d/f1/view' }),
  'google.exportDoc': () => ({ link: 'https://docs.google.com/document/d/d1/edit' }),
  'google.exportSlides': () => ({ link: 'https://docs.google.com/presentation/d/p1/edit' }),
  ...extra,
})
const ctx = { shareId: 'shareX' }

test('1. "export to Canva" gives the Save to card for Canva design (graphic beside it); the click calls slates.saveToCanva', async () => {
  const w = exportWorld()
  const last = await playTranscript({ ctx, answers: saveToAnswers(w), steps: [{
    say: 'export to Canva',
    expect: { intent: 'export.saveTo', actionId: 'places.saveTo', card: 'save-to', args: { to: 'Canva' }, personOnly: true, mcpTool: 'save_to' },
    opens: ['places.saveTo'],
    model: (m) => {
      assert.equal(m.card, 'place')
      assert.deepEqual([m.entry.id, m.entry.label, m.entry.runs, m.entry.action], ['canva.canva-design', 'Canva design', 'action', 'slates.saveToCanva'])
      assert.deepEqual(m.state.others.map((e) => e.id), ['canva.canva-graphic'], 'Canva graphic beside it')
      assert.deepEqual(m.steps, ['slates.saveToCanva'])
    },
    click: { button: 'approve', calls: [{ actionId: 'slates.saveToCanva', args: { shareId: 'shareX', format: 'design' } }] },
  }] })
  assert.equal(last.outcome.link, 'https://www.canva.com/design/D1/edit')
})

test('2. "export to Canva" when Canva is not connected gives the Connect card; when this server has no Canva, its not-set-up state', async () => {
  const w = exportWorld({ canva: 'connect' })
  const last = await playTranscript({ ctx, answers: saveToAnswers(w), steps: [{ say: 'export to Canva', expect: { intent: 'export.saveTo', card: 'save-to' }, opens: ['places.saveTo'] }] })
  assert.equal(last.model.card, 'connect')
  assert.equal(last.model.entry.cardId, 'canva')
  assert.equal(last.model.state.connectUrl, 'https://test.slatebox.com/integrations?open=canva')
  const unset = exportWorld({ canva: 'unset' })
  const off = await playTranscript({ ctx, answers: saveToAnswers(unset), steps: [{ say: 'save this to Canva', expect: { intent: 'export.saveTo', card: 'save-to' } }] })
  assert.deepEqual([off.model.card, off.model.state.kind], ['connect', 'unset'])
  assert.match(off.model.state.message, /isn't set up on this server/)
})

test('3. "save to Google Drive" gives the Save to card for Drive (its card first, here); the click draws the file and calls google.saveToDrive', async () => {
  const w = exportWorld()
  drawn.length = 0
  await playTranscript({ ctx, answers: saveToAnswers(w), steps: [{
    say: 'save to Google Drive',
    expect: { intent: 'export.saveTo', card: 'save-to', args: { to: 'Google Drive' } },
    model: (m) => {
      assert.deepEqual([m.card, m.entry.id, m.entry.action, m.entry.oneClick], ['place', 'googledrive.drive', 'google.saveToDrive', false], 'the chat shows the card first')
      assert.deepEqual(m.steps, ['render', 'google.saveToDrive'])
    },
    click: { button: 'approve', calls: [{ actionId: 'google.saveToDrive', args: { shareId: 'shareX', format: 'png' } }] },
  }] })
  assert.deepEqual(drawn, ['png'])
})

test('4. "save as a Google Doc" gives the Save to card for Docs; the click draws the picture and calls google.exportDoc', async () => {
  const w = exportWorld()
  drawn.length = 0
  await playTranscript({ ctx, answers: saveToAnswers(w), steps: [{
    say: 'save as a Google Doc',
    expect: { intent: 'export.saveTo', card: 'save-to', args: { to: 'a Google Doc' } },
    model: (m) => assert.deepEqual([m.entry.id, m.steps], ['googledrive.gdocs', ['render', 'google.exportDoc']]),
    click: { button: 'approve', calls: [{ actionId: 'google.exportDoc', args: { shareId: 'shareX', image: 'data:image/png;base64,AA' } }] },
  }] })
  assert.deepEqual(drawn, ['png'])
})

test('5. "make Google Slides" goes to google.exportSlides (one picture per step, drawn first)', async () => {
  const w = exportWorld()
  drawn.length = 0
  await playTranscript({ ctx, answers: saveToAnswers(w), steps: [{
    say: 'make Google Slides',
    expect: { intent: 'export.saveTo', card: 'save-to', args: { to: 'Google Slides' } },
    model: (m) => assert.deepEqual([m.entry.id, m.steps], ['googledrive.gslides', ['render', 'google.exportSlides']]),
    click: { button: 'approve', calls: [{ actionId: 'google.exportSlides', args: { shareId: 'shareX' } }] },
  }] })
  assert.deepEqual(drawn, ['slides'])
})

test('6. "send to Gamma" gives Gamma\'s place card; Approve makes its card (places.run) and approves it (connectors.approve)', async () => {
  const w = exportWorld()
  const last = await playTranscript({ ctx, answers: saveToAnswers(w), steps: [{
    say: 'send to Gamma',
    expect: { intent: 'export.saveTo', card: 'save-to', args: { to: 'Gamma' } },
    model: (m) => {
      assert.deepEqual([m.card, m.entry.id, m.entry.runs], ['place', 'gamma.gamma-doc', 'card'])
      assert.deepEqual(m.steps, ['card', 'approve'])
    },
    click: { button: 'approve', calls: [{ actionId: 'places.run', args: { shareId: 'shareX', entryId: 'gamma.gamma-doc' } }, { actionId: 'connectors.approve' }] },
  }] })
  assert.equal(last.outcome.card.state, 'done')
  assert.deepEqual(w.outsideCalls.map((c) => c.name), ['generate'], 'sent only after Approve, once')
})

test('7. "download as PDF", "PNG" and "PowerPoint" give the Download card, calling exports.slate or exports.presentation', async () => {
  const file = (args) => ({ url: `https://test.slatebox.com/exports/x/${args.format}`, fileName: `q1.${args.format}` })
  const answers = { 'exports.slate': file, 'exports.presentation': file }
  for (const [say, format, actionId, mcpTool] of [
    ['download as PDF', 'pdf', 'exports.slate', 'export_slate'],
    ['download as PNG', 'png', 'exports.slate', 'export_slate'],
    ['download as PowerPoint', 'pptx', 'exports.presentation', 'export_presentation'],
  ]) {
    const last = await playTranscript({ ctx, answers, steps: [{
      say,
      expect: { intent: 'export.download', card: 'download', args: { format }, actionId, mcpTool },
      click: { button: 'download', calls: [{ actionId, args: { shareId: 'shareX', format } }] },
    }] })
    assert.equal(last.outcome.fileName, `q1.${format}`)
  }
  // "download" alone: the card with its chips, PDF first
  const plain = await playTranscript({ ctx, answers, steps: [{ say: 'download this slate', expect: { intent: 'export.download', card: 'download', args: { format: null } } }] })
  assert.equal(plain.model.format, 'pdf')
})

test('8. "give me the Mermaid" calls export_mermaid (slates.exportMermaid) and gives Copy', async () => {
  const last = await playTranscript({ ctx, answers: { 'slates.exportMermaid': { mermaid: 'flowchart TD\n  A[Launch plan]', format: 'flowchart' } }, steps: [{
    say: 'give me the Mermaid',
    expect: { intent: 'export.mermaid', card: 'mermaid', actionId: 'slates.exportMermaid', mcpTool: 'export_mermaid' },
    opens: ['slates.exportMermaid'],
    click: { button: 'copy', calls: [] },
  }] })
  assert.equal(last.outcome.copied, 'flowchart TD\n  A[Launch plan]')
})

test('9. "make an embed" gives the Embed card with its code and Copy; a private slate says so instead', async () => {
  const html = '<iframe src="https://test.slatebox.com/embed/shareX"></iframe>'
  const last = await playTranscript({ ctx, answers: { 'embeds.get': { html, url: 'https://test.slatebox.com/canvas/shareX' } }, steps: [{
    say: 'make an embed',
    expect: { intent: 'export.embed', card: 'embed', actionId: 'embeds.get', mcpTool: 'get_embed' },
    opens: ['embeds.get'],
    model: (m) => assert.deepEqual(m.state, { kind: 'code', html, url: 'https://test.slatebox.com/canvas/shareX' }),
    click: { button: 'copy', calls: [] },
  }] })
  assert.equal(last.outcome.copied, html)
  assert.deepEqual(embedState({ visibility: 'private' }).reason, 'private')
  assert.match(embedState({ visibility: 'private' }).message, /private, so it does not embed/)
})

test('10. an agent\'s places.run (MCP run_place_action) on Canva is pending; the card appears for Ada in Ask Slatebox, and only her click sends it', async () => {
  const w = exportWorld()
  const ran = await w.service.placesRun(w.adaToken, { shareId: 'shareX', entryId: 'canva.canva-design' })
  assert.equal(ran.pending, true)
  assert.match(ran.cardId, /^h[A-Za-z0-9_-]{10,40}$/)
  assert.equal(ran.url, `https://test.slatebox.com/canvas/shareX?place-pending=${ran.cardId}`)
  // the agent cannot see, approve or decline it
  await assert.rejects(w.service.placesPending(w.adaToken, { shareId: 'shareX' }), (e) => e.code === 'not_allowed')
  await assert.rejects(w.service.placesSettlePending(w.adaToken, { cardId: ran.cardId, outcome: 'approved' }), (e) => e.code === 'not_allowed')
  // Ada's Ask Slatebox (ChatPendingPlaces.jsx) shows it as Canva design's own card, saying who asked
  const pending = (await w.service.placesPending(w.ada, { shareId: 'shareX' })).pending.map(readPending)
  assert.equal(pending.length, 1)
  assert.deepEqual([pending[0].cardId, pending[0].by, pending[0].entry.id, pending[0].entry.action], [ran.cardId, 'Claude', 'canva.canva-design', 'slates.saveToCanva'])
  // Approve: settled as hers, then the same person-only action from her click
  const calls = []
  const call = async (actionId, args) => {
    calls.push(actionId)
    if (actionId === 'places.settlePending') return w.service.placesSettlePending(w.ada, args)
    if (actionId === 'slates.saveToCanva') return { link: 'https://www.canva.com/design/D1/edit' }
    throw new Error(actionId)
  }
  await call('places.settlePending', { cardId: pending[0].cardId, outcome: 'approved' })
  await call(pending[0].entry.action, { shareId: 'shareX', ...plainArgs(pending[0].entry) })
  assert.deepEqual(calls, ['places.settlePending', 'slates.saveToCanva'])
  assert.deepEqual((await w.service.placesPending(w.ada, { shareId: 'shareX' })).pending, [], 'answered once')
})

test('"draw an export pipeline" and other drawing asks go to the drawing, not to a card', async () => {
  for (const say of ['draw an export pipeline', 'export pipeline', 'make a flowchart of our export process', 'add notes about saving to the cloud later', 'make a Gamma deck']) {
    await playTranscript({ steps: [{ say, expect: null }] })
  }
})
