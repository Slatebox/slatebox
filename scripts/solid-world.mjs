// The exec tests' in-memory Slatebox (exec-test-world.mjs) with 3D on, what solids.* need added: agents' suggestions,
// the 3D threads over the committed worker, and export files behind their real download route.
import express from 'express'
import { fileURLToPath } from 'node:url'
import { createExportFiles, mountExportFiles } from '../web/app/server/actions/export-files.mjs'
import { createWindowQuota } from '../web/app/server/actions/rate-limit.mjs'
import { mountHttp } from '../web/app/server/actions/http.mjs'
import { createSuggestionStore } from '../web/app/server/agents/suggestions.mjs'
import { createSolidRunner } from '../web/app/server/common/solid-worker.mjs'
import { gatedRegistry } from '../web/app/server/exec/system.mjs'
import { makeExecWorld, memoryCollection } from './exec-test-world.mjs'

const PRIVATE = new URL('../web/app/private/solid/', import.meta.url)
export const WORKER = { file: fileURLToPath(new URL('worker.cjs', PRIVATE)), wasm: fileURLToPath(new URL('manifold.wasm', PRIVATE)) }

/** t: the test (3D is on for as long as it runs). limits: of the 3D threads. */
export async function solidWorld(t, { limits, ...options } = {}) {
  const was = process.env.SLATEBOX_3D
  process.env.SLATEBOX_3D = '1'
  const w = makeExecWorld(options)
  const app = express()
  const server = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  const origin = `http://127.0.0.1:${server.address().port}`
  t.after(async () => {
    if (was === undefined) delete process.env.SLATEBOX_3D; else process.env.SLATEBOX_3D = was
    server.closeAllConnections()
    await Promise.all([w.close(), new Promise((resolve) => server.close(resolve))])
  })
  let n = 0
  const saved = {}
  Object.assign(w.deps, {
    solids: createSolidRunner({ ...WORKER, limits }),
    exportFiles: createExportFiles({ collection: memoryCollection() }),
    exportQuota: createWindowQuota({ collection: memoryCollection() }),
    appOrigin: () => origin,
    suggestions: createSuggestionStore({ collection: memoryCollection(), controls: memoryCollection(), identify: w.presence.identify, applyPlan: async () => { throw new Error('unused') }, findName: async () => 'Ada', newId: () => `s${++n}` }),
    agentOptions: { editDirectly: () => Boolean(saved.direct) },
    resolveSlateForUser: async (shareId, userId) => { const slate = w.slate(shareId); return { slate, canRead: slate?.userId === userId, canEdit: slate?.userId === userId } },
  })
  mountHttp(app, gatedRegistry(w.registry, w.exec.gate), { express, authenticate: w.authenticate, origin: () => origin })
  mountExportFiles(app, w.deps.exportFiles)
  /** A slate with these stored notes, of `owner`. */
  const put = (shareId, nodes = [], more = {}) => {
    const { options, ...rest } = more
    w.slates.push({ _id: `slate-${shareId}`, shareId, userId: 'owner', lastSaved: 1000, revision: 0, options: { name: shareId, description: '', containerStyle: {}, ...options }, nodes, ...rest })
    return w.slate(shareId)
  }
  const owner = { kind: 'person', userId: 'owner', tokenId: null, tokenName: null, scopes: ['slates:read', 'slates:write', 'slates:delete'] }
  return { ...w, origin, owner, put }
}

/** A stored note. */
export const solidNote = (id, options = {}) => ({
  options: { id, text: '', xPos: 0, yPos: 0, width: 100, height: 60, vectorPath: 'rectangle', backgroundColor: '#3b82f6', opacity: 1, ...options },
  relationships: { associations: [] },
})
