// A file an agent asks for comes back to it (owner's rule 6, 2026-12-21): the answer holds a private address, a plain GET,
// good for 15 minutes, with the size and what was left out. Here for every kind of file the address may hold, the ones
// the 3D and design exports will make included, through the registry and over HTTP; a file too large for it is refused
// in words that say what to ask for instead, never a server error.
// The access rules of the address (revoked tokens, trash, sharing) are in scripts/slate-export.test.mjs.
import assert from 'node:assert/strict'
import test from 'node:test'
import express from 'express'
import { createExportFiles, EXPORT_FILE_TYPES, mountExportFiles } from '../web/app/server/actions/export-files.mjs'
import { deliverExport, exportFileOutput, exportProblem, fileAnswer } from '../web/app/server/actions/slate-export.mjs'
import { defineAction } from '../web/app/server/actions/registry.mjs'
import { MAX_FILE_BYTES, MIME } from '../web/app/server/common/slate-export.mjs'
import { DIAGRAM_FORMATS, slateToDiagram } from '../web/app/imports/api/common/diagram-export/index.mjs'
import { memoryDriverCollection } from './action-test-stores.mjs'
import { makeExecWorld } from './exec-test-world.mjs'

const NEW = ['jpg', 'zip', 'step', 'dxf', 'stl', '3mf', 'glb', 'usdz']

async function serve(t, exportFiles) {
  const app = express()
  mountExportFiles(app, exportFiles)
  const server = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  return async (url) => {
    const res = await fetch(`http://127.0.0.1:${server.address().port}${new URL(url).pathname}`)
    return { status: res.status, headers: res.headers, bytes: Buffer.from(await res.arrayBuffer()) }
  }
}

test('every kind of file: kept, then downloaded byte for byte as an attachment no browser runs', async (t) => {
  for (const ending of NEW) assert.ok(EXPORT_FILE_TYPES[ending], ending)
  // the kinds of today are sent as they were
  for (const [ending, type] of Object.entries(MIME)) assert.equal(EXPORT_FILE_TYPES[ending], type)
  const slate = { shareId: 'Plan1', options: { name: 'Plan' }, nodes: [{ options: { id: 'a', text: 'A', xPos: 0, yPos: 0, width: 100, height: 60 }, relationships: { associations: [] } }] }
  for (const format of DIAGRAM_FORMATS) assert.ok(EXPORT_FILE_TYPES[slateToDiagram(slate, format).extension], format)

  for (const [ending, type] of Object.entries(EXPORT_FILE_TYPES)) {
    const exportFiles = createExportFiles({ collection: memoryDriverCollection() })
    const get = await serve(t, exportFiles)
    const bytes = Buffer.from([0, 1, 2, 255, 254, 13, 10])
    const answer = await deliverExport({ userId: null, tokenId: 't1' }, { exportFiles: { put: (file) => exportFiles.put({ ...file, userId: 'ana' }) }, appOrigin: () => 'https://app.example' }, slate, { fileName: `bracket_Plan1.${ending}`, bytes }, ending)
    assert.equal(answer.mimeType, type)
    assert.deepEqual([answer.size, answer.warnings, 'pages' in JSON.parse(JSON.stringify(answer))], [bytes.length, [], false], 'a file with no pages names none')
    const file = await get(answer.url)
    assert.equal(file.status, 200, ending)
    assert.deepEqual(file.bytes, bytes, ending)
    assert.equal(file.headers.get('content-type'), type)
    assert.equal(file.headers.get('content-disposition'), `attachment; filename="bracket_Plan1.${ending}"`)
    assert.equal(file.headers.get('x-content-type-options'), 'nosniff')
    assert.match(file.headers.get('content-security-policy'), /sandbox/)
  }
  const files = createExportFiles({ collection: memoryDriverCollection() })
  for (const fileName of ['x.html', 'x.exe', 'x.js', 'x.stl.html', '../x.stl', 'x'])
    await assert.rejects(files.put({ userId: 'ana', shareId: 'Plan1', fileName, mimeType: 'x', bytes: Buffer.from('x') }), /export file name/, fileName)
})

test('a file past 12 MB is refused with what to ask for instead, not a server error', async () => {
  const rows = memoryDriverCollection()
  const files = createExportFiles({ collection: rows })
  const put = (length) => files.put({ userId: 'ana', shareId: 'Plan1', fileName: 'book_Plan1.zip', mimeType: 'application/zip', bytes: Buffer.alloc(length) })
  await put(MAX_FILE_BYTES)
  const refused = await put(MAX_FILE_BYTES + 1).then(() => null, (error) => exportProblem(error))
  assert.equal(refused.status, 413)
  assert.equal(refused.code, 'too_large')
  assert.match(refused.message, /^That file is 13 MB and a download address holds at most 12 MB\. Ask for less at once: one page, a smaller size or fewer parts\.$/)
  assert.deepEqual(refused.details, { bytes: MAX_FILE_BYTES + 1, maxBytes: MAX_FILE_BYTES })
  assert.equal(rows.docs.size, 1, 'nothing of it is kept')
})

test('an agent\'s script asks for a new kind of file and gets the address, the size and the warnings; the file is there', async (t) => {
  const exportFiles = createExportFiles({ collection: memoryDriverCollection() })
  const bytes = Buffer.from('solid bracket\nendsolid bracket\n')
  const make = defineAction({
    id: 'filetry.export', title: 'Try a file', description: 'A file of a slate.', toolset: 'exports', heldTool: true, kind: 'read', scope: 'slates:read', principals: ['person', 'agent'],
    mounts: { ddp: false, http: { method: 'GET', path: '/slates/{shareId}/filetry' } },
    input: { type: 'object', properties: { shareId: { type: 'string' }, format: { type: 'string', enum: ['stl', 'step'] } }, required: ['shareId'], additionalProperties: false },
    output: fileAnswer({ formats: ['stl', 'step'], properties: { bodies: { type: 'integer' } } }),
    tool: { name: 'filetry_export', description: 'Try a file.' },
    handler: async (principal, { shareId, format = 'stl' }) => ({
      ...(await deliverExport(principal, { exportFiles, appOrigin: () => 'https://app.example' }, { shareId, options: { name: 'Bracket' } }, { fileName: `bracket_${shareId}.${format}`, bytes, warnings: ['Words are left out.'] }, format)),
      bodies: 1,
    }),
  })
  const world = makeExecWorld({ extraActions: [make] })
  t.after(() => world.close())
  const { token } = await world.mint(['slates:read'])
  const run = await world.registry.run({ ...(await world.authenticate({ headers: { authorization: `Bearer ${token}` } })) }, 'exec.run', { intent: 'Get the file', code: 'return await slatebox.filetry.export({ shareId: "demo", format: "stl" })' })
  const { result } = run.body
  assert.deepEqual([result.format, result.mimeType, result.size, result.bodies, result.warnings], ['stl', 'model/stl', bytes.length, 1, ['Words are left out.']], JSON.stringify(run.body).slice(0, 400))
  const file = await (await serve(t, exportFiles))(result.url)
  assert.equal(file.status, 200)
  assert.deepEqual(file.bytes, bytes)
})

test('one shape for every made file: the shared fields say the same thing in fileAnswer and in export_slate', () => {
  const answer = fileAnswer({ formats: ['stl'] })
  for (const field of ['size', 'url', 'expiresAt']) assert.deepEqual(answer.properties[field], exportFileOutput.properties[field], field)
  assert.deepEqual(answer.required.filter((field) => !exportFileOutput.required.includes(field)), [])
  assert.deepEqual(exportFileOutput.required.filter((field) => !answer.required.includes(field)), ['pages'])
})
