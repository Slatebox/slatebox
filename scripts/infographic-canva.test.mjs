// Send to Canva, Stage A (docs/infographics-contract.md §7): design = the editable PPTX, kept under a
// 15-minute address and sent to the person's own Canva (Canva's Connect API: a design import job);
// graphic = the design-tools SVG in their uploads (an asset upload job), never called editable.
// Without Canva (not connected, or not set up on this server) the answer is needsConnect with the file.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/infographic-canva.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sendToCanva, setCanvaHandoff, canvaHandoffSet } from '../web/app/server/infographics/export.mjs'
import { CANVA_LABELS } from '../web/app/imports/ui/components/infographics/infographic-export.mjs'
import { createCanvaHandoff } from '../enterprise/server/canva-handoff.mjs'
import { canvaRig } from './canva-fake.mjs'
import { sampleSlate } from './fixtures-infographic-export.mjs'

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
function world(extra = {}) {
  const kept = []
  return {
    kept,
    deps: {
      exportFiles: { put: async (file) => { kept.push(file); return { ticket: 'T'.repeat(43), expiresAt: 900000 } } },
      appOrigin: () => 'https://app.example',
      render: async () => ({ png: PNG }),
      slateSvg: (_p, { frame }) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${frame.x} ${frame.y} ${frame.width} ${frame.height}"><text>server</text></svg>`,
      picture: (s) => s,
      ...extra,
    },
  }
}
const principal = { kind: 'person', userId: 'ana' }

test('the labels: Send to Canva is the editable design; the graphic is said to be a graphic', () => {
  assert.equal(CANVA_LABELS.design, 'Send to Canva')
  assert.equal(CANVA_LABELS.graphic, 'Send to Canva as a graphic')
  assert.doesNotMatch(CANVA_LABELS.graphic, /edit/i)
})

test('design: the PPTX is kept under a download address and handed to Canva\'s import, which answers with the design', async () => {
  const { kept, deps } = world()
  const asked = []
  deps.handoff = async (call) => {
    asked.push(call)
    return { url: 'https://www.canva.com/design/DAF1/view', editUrl: 'https://www.canva.com/design/DAF1/edit', name: 'Plans that stay current' }
  }
  const out = await sendToCanva({ principal, slate: sampleSlate(), deps }, { target: 'design' })
  assert.equal(kept.length, 1)
  assert.equal(kept[0].fileName, 'Plans-that-stay-current.pptx')
  assert.equal(kept[0].userId, 'ana')
  assert.equal(kept[0].shareId, 'ig-sample')
  assert.deepEqual({ ...asked[0], file: undefined }, { principal, target: 'design', shareId: 'ig-sample', file: undefined, url: `https://app.example/exports/${'T'.repeat(43)}/Plans-that-stay-current.pptx`, title: 'Plans that stay current', what: 'infographic' })
  // the file itself goes to Canva, the same bytes the download address holds
  assert.deepEqual(Buffer.from(asked[0].file.bytes), Buffer.from(kept[0].bytes))
  assert.equal(asked[0].file.mimeType, kept[0].mimeType)
  assert.equal(out.url, 'https://www.canva.com/design/DAF1/view')
  assert.equal(out.editUrl, 'https://www.canva.com/design/DAF1/edit')
  assert.equal(out.returnUrl, 'https://app.example/canvas/ig-sample', 'the way back to the slate')
  assert.equal(out.label, 'Send to Canva')
  assert.equal(out.download.fileName, 'Plans-that-stay-current.pptx')
  assert.ok(out.warnings.some((w) => /no source and no OK yet/.test(w)))
  assert.equal(out.needsConnect, undefined)
})

test('graphic: the browser\'s design-tools SVG is checked and uploaded; without it the server draws one', async () => {
  const { kept, deps } = world()
  const asked = []
  deps.handoff = async (call) => { asked.push(call); return { url: null } }
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#4f46e5"/></svg>'
  const out = await sendToCanva({ principal, slate: sampleSlate(), deps }, { target: 'graphic', svg })
  assert.equal(asked[0].target, 'graphic')
  assert.equal(Buffer.from(asked[0].file.bytes).toString(), svg)
  assert.equal(Buffer.from(kept[0].bytes).toString(), svg)
  assert.equal(kept[0].fileName, 'Plans-that-stay-current-design.svg')
  assert.equal(out.label, 'Send to Canva as a graphic')
  await sendToCanva({ principal, slate: sampleSlate(), deps }, { target: 'graphic' })
  assert.match(Buffer.from(kept[1].bytes).toString(), /<text>server<\/text>/)
  await assert.rejects(sendToCanva({ principal, slate: sampleSlate(), deps }, { target: 'graphic', svg: '<svg><script/></svg>' }), /a script/)
  await assert.rejects(sendToCanva({ principal, slate: sampleSlate(), deps }, { target: 'poster' }), /design or graphic/)
})

test('without Canva connected (or with enterprise code off) the answer is needsConnect, with the file to download', async () => {
  setCanvaHandoff(null)
  assert.equal(canvaHandoffSet(), false)
  const { deps } = world()
  const off = await sendToCanva({ principal, slate: sampleSlate(), deps }, { target: 'design' })
  assert.equal(off.needsConnect, true)
  assert.equal(off.reason, 'not_configured', 'no enterprise code: Canva is not set up here')
  assert.match(off.download.url, /^https:\/\/app\.example\/exports\//)
  const notConnected = await sendToCanva({ principal, slate: sampleSlate(), deps: { ...deps, handoff: async () => ({ needsConnect: true, reason: 'not_connected' }) } }, {})
  assert.equal(notConnected.needsConnect, true)
  assert.equal(notConnected.reason, 'not_connected')
})

test('end to end over a stubbed Canva: the infographic\'s PPTX becomes a design in the person\'s Canva, the SVG an upload', async () => {
  const rig = await canvaRig()
  const handoff = createCanvaHandoff(() => rig.service)
  const { deps } = world({ handoff })
  const out = await sendToCanva({ principal, slate: sampleSlate(), deps }, { target: 'design' })
  assert.equal(out.url, 'https://www.canva.com/design/DAFmade0001/abc/view')
  assert.equal(out.editUrl, 'https://www.canva.com/design/DAFmade0001/abc/edit')
  const sent = rig.requests.find((r) => r.method === 'POST' && r.path === '/rest/v1/imports')
  assert.equal(Buffer.from(sent.body).subarray(0, 2).toString(), 'PK', 'a PowerPoint file (a zip)')
  assert.equal(Buffer.from(JSON.parse(sent.headers['import-metadata']).title_base64, 'base64').toString(), 'Plans that stay current')
  const graphic = await sendToCanva({ principal, slate: sampleSlate(), deps }, { target: 'graphic', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"/>' })
  assert.equal(graphic.label, 'Send to Canva as a graphic')
  assert.equal(graphic.needsConnect, undefined)
  assert.ok(rig.requests.some((r) => r.method === 'POST' && r.path === '/rest/v1/asset-uploads'))
  // not connected: needsConnect with the reason, the file still there to download
  const none = await canvaRig({ connected: false })
  const missing = await sendToCanva({ principal, slate: sampleSlate(), deps: world({ handoff: createCanvaHandoff(() => none.service) }).deps }, {})
  assert.deepEqual([missing.needsConnect, missing.reason], [true, 'not_connected'])
  assert.match(missing.download.url, /\/exports\//)
  // Canva refuses the file: said in plain words
  const refusing = await canvaRig({ importJob: () => ({ status: 'failed', error: { code: 'invalid_file' } }) })
  await assert.rejects(sendToCanva({ principal, slate: sampleSlate(), deps: world({ handoff: createCanvaHandoff(() => refusing.service) }).deps }, {}), /could not read the file Slatebox made/)
})
