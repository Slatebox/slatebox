// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Comp AI (trycomp.ai/docs, Upload task evidence, read 2026-11-30):
//   upload    POST https://api.trycomp.ai/v1/tasks/{taskId}/attachments, JSON { fileName (≤255),
//             fileType, fileData (base64), description (≤500), userId (required with an API key) }
//             → 201 { id, name, type, size, downloadUrl }; 400 bad file or too large; 401; 404 no task
//   tasks     GET  https://api.trycomp.ai/v1/tasks (task read)  → { data: [{ id, title, status }] }
//   auth      X-API-Key: <key>; the upload needs evidence create
// The key is checked against the task list at connect (a key without task read is still kept: it
// can upload, and the person pastes the task's id or its address).
import { idFrom, refuse } from '../http.mjs'
import { PDF, describe, keyField, link } from './common.mjs'

const API = 'https://api.trycomp.ai/v1'
const TASK = /^tsk_[A-Za-z0-9]{4,64}$/
const USER = /^[A-Za-z0-9_-]{2,64}$/

export const compai = Object.freeze({
  id: 'compai',
  name: 'Comp AI',
  auth: 'apiKey',
  fields: [
    keyField('API key', 'In Comp AI: Settings › API keys.'),
    { id: 'userId', label: 'Your Comp AI user id', help: 'Comp AI records the upload as this person (usr_…); it needs one with an API key.' },
  ],
  // Comp AI prints no deep link to Settings › API keys: its docs.
  links: Object.freeze([
    link('Comp AI: create an API key', 'https://www.trycomp.ai/docs/api-reference/organization/create-api-key'),
    link('Comp AI API reference', 'https://www.trycomp.ai/docs/api-reference/overview'),
  ]),
  accept: [PDF],
  maxBytes: null,
  target: { label: 'Task', hint: 'Pick a task in Comp AI, or paste its id (tsk_…) or its address.', parse: (raw) => idFrom(raw, TASK, { hosts: ['trycomp.ai'] }) },
  hosts: () => ['api.trycomp.ai'],
  checkConfig(fields) {
    if (!USER.test(fields.userId || '')) refuse(400, 'invalid_request', 'Paste your Comp AI user id.')
    return { userId: fields.userId }
  },
  headers: (ctx) => ({ 'x-api-key': ctx.secrets.apiKey }),
  errors: {
    403: 'Comp AI refused: the API key may not do that. Give it evidence create (and task read, for the list) in Comp AI.',
    404: 'Comp AI has no task with that id. Copy it again from the task.',
  },
  async verify(ctx) {
    // 401: the key is wrong (refused in Comp AI's words). 403: a good key without task read.
    await ctx.call('GET', `${API}/tasks`, { allow: [403] })
    return {}
  },
  async listTargets(ctx) {
    const { json } = await ctx.call('GET', `${API}/tasks`)
    const rows = Array.isArray(json?.data) ? json.data : Array.isArray(json) ? json : []
    return rows.filter((t) => TASK.test(String(t?.id || ''))).map((t) => ({ id: t.id, label: t.title ? `${t.title}${t.status ? ` (${t.status})` : ''}` : t.id }))
  },
  async upload(ctx, bundle, taskId) {
    const body = { fileName: bundle.fileName.slice(0, 255), fileType: bundle.mimeType, fileData: Buffer.from(bundle.bytes).toString('base64'), description: describe(bundle, 500), userId: ctx.config.userId }
    const answer = await ctx.call('POST', `${API}/tasks/${encodeURIComponent(taskId)}/attachments`, { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), upload: true })
    return { ref: answer.json?.id || null, url: null }
  },
})
