// Send to Canva, Stage A (docs/infographics-contract.md §7): design = the editable PPTX under a
// 15-minute address, imported by the person's own Canva connection (import-design-from-url);
// graphic = the design-tools SVG in their uploads (upload-asset-from-url), never called editable.
// Without Canva (or with its import tool turned off) the answer is needsConnect with the file.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/infographic-canva.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sendToCanva, setCanvaHandoff, canvaHandoffSet } from '../web/app/server/infographics/export.mjs'
import { CANVA_LABELS } from '../web/app/imports/ui/components/infographics/infographic-export.mjs'
import { CANVA_TOOLS } from '../web/app/imports/api/common/infographics/contract.mjs'
import { canvaArgs, canvaLinkOf, createCanvaHandoff } from '../enterprise/server/canva-handoff.mjs'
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
  assert.deepEqual(CANVA_TOOLS, { design: 'import-design-from-url', graphic: 'upload-asset-from-url' })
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
  assert.deepEqual(asked[0], { principal, target: 'design', tool: 'import-design-from-url', url: `https://app.example/exports/${'T'.repeat(43)}/Plans-that-stay-current.pptx`, title: 'Plans that stay current', what: 'infographic' })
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
  assert.equal(asked[0].tool, 'upload-asset-from-url')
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
  assert.match(off.download.url, /^https:\/\/app\.example\/exports\//)
  const notConnected = await sendToCanva({ principal, slate: sampleSlate(), deps: { ...deps, handoff: async () => ({ needsConnect: true, reason: 'not_connected' }) } }, {})
  assert.equal(notConnected.needsConnect, true)
  assert.equal(notConnected.reason, 'not_connected')
})

test('the hand-off fills Canva\'s tool from its own schema and reads the design link from its answer', () => {
  const schema = { type: 'object', properties: { url: { type: 'string' }, name: { type: 'string' }, user_intent: { type: 'string' } }, required: ['url', 'user_intent'] }
  const args = canvaArgs(schema, { url: 'https://app.example/exports/x/a.pptx', title: 'Plans', target: 'design' })
  assert.deepEqual(Object.keys(args), ['url', 'name', 'user_intent'])
  assert.equal(args.url, 'https://app.example/exports/x/a.pptx')
  assert.equal(args.name, 'Plans')
  assert.match(args.user_intent, /editable Canva design/)
  assert.equal(canvaArgs({ properties: { name: { type: 'string' } } }, { url: 'u' }), null, 'no address field: unusable')
  const link = canvaLinkOf({ text: 'Imported. Edit: https://www.canva.com/design/DAF9xyz/edit and view https://www.canva.com/design/DAF9xyz/view.', data: { design: { title: 'Plans' } } })
  assert.equal(link.url, 'https://www.canva.com/design/DAF9xyz/view')
  assert.equal(link.editUrl, 'https://www.canva.com/design/DAF9xyz/edit')
  assert.equal(link.name, 'Plans')
})

test('the hand-off calls only the person\'s own Canva tools through readOwnTools, as a write they allowed', async () => {
  const reads = []
  const calls = []
  const service = {
    readOwnTools: async (who, { ref, run, writes }) => {
      reads.push({ who, ref, writes })
      const result = await run({
        tools: [{ name: 'import-design-from-url', inputSchema: { properties: { url: { type: 'string' }, title: { type: 'string' } }, required: ['url'] } }],
        call: async (name, args) => { calls.push({ name, args }); return { isError: false, text: 'https://www.canva.com/design/DAF2/edit', data: null } },
      })
      return { ref, name: 'Canva', account: null, result }
    },
  }
  const handoff = createCanvaHandoff(() => service)
  const out = await handoff({ principal, target: 'design', tool: 'import-design-from-url', url: 'https://app.example/exports/t/a.pptx', title: 'Plans' })
  assert.deepEqual(reads[0], { who: principal, ref: 'canva', writes: ['import-design-from-url', 'import_design_from_url'] })
  assert.deepEqual(calls, [{ name: 'import-design-from-url', args: { url: 'https://app.example/exports/t/a.pptx', title: 'Plans' } }])
  assert.equal(out.editUrl, 'https://www.canva.com/design/DAF2/edit')
  // The tool turned off (not listed as allowed): needsConnect, nothing called.
  const off = createCanvaHandoff(() => ({ readOwnTools: async (_w, { run }) => ({ result: await run({ tools: [], call: async () => assert.fail('never called') }) }) }))
  assert.deepEqual(await off({ principal, target: 'graphic', tool: 'upload-asset-from-url', url: 'u', title: 't' }), { needsConnect: true, reason: 'tool_off' })
  // Not connected, or the connectors are off.
  const notConnected = createCanvaHandoff(() => ({ readOwnTools: async () => { throw Object.assign(new Error('x'), { code: 'not_connected' }) } }))
  assert.deepEqual(await notConnected({ principal, target: 'design', tool: 'import-design-from-url', url: 'u', title: 't' }), { needsConnect: true, reason: 'not_connected' })
  assert.deepEqual(await createCanvaHandoff(() => null)({ principal, target: 'design', tool: 'x', url: 'u' }), { needsConnect: true, reason: 'off' })
  // Canva refuses the file: said, in a plain sentence.
  const refused = createCanvaHandoff(() => ({ readOwnTools: async (_w, { run }) => ({ result: await run({ tools: [{ name: 'import-design-from-url', inputSchema: { properties: { url: {} } } }], call: async () => ({ isError: true, text: 'Unsupported file' }) }) }) }))
  await assert.rejects(refused({ principal, target: 'design', tool: 'import-design-from-url', url: 'u', title: 't' }), /Canva did not take the file: Unsupported file/)
})
