// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Comp AI (trycomp.ai/docs, Upload task evidence, read 2026-11-30):
//   upload    POST https://api.trycomp.ai/v1/tasks/{taskId}/attachments, JSON { fileName (≤255),
//             fileType, fileData (base64), description (≤500), userId (required with an API key) }
//             → 201 { id, name, type, size, downloadUrl }; 400 bad file or too large; 401; 404 no task
//   auth      X-API-Key: <key>
// No list of tasks is documented: the person pastes the task's id (tsk_…) or its address.
import { idFrom, refuse } from '../http.mjs'
import { PDF, describe, keyField } from './common.mjs'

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
  accept: [PDF],
  maxBytes: null,
  target: { label: 'Task', hint: 'Paste the task\'s id (tsk_…) or its address in Comp AI.', parse: (raw) => idFrom(raw, TASK, { hosts: ['trycomp.ai'] }) },
  hosts: () => ['api.trycomp.ai'],
  checkConfig(fields) {
    if (!USER.test(fields.userId || '')) refuse(400, 'invalid_request', 'Paste your Comp AI user id.')
    return { userId: fields.userId }
  },
  headers: (ctx) => ({ 'x-api-key': ctx.secrets.apiKey }),
  errors: { 404: 'Comp AI has no task with that id. Copy it again from the task.' },
  async upload(ctx, bundle, taskId) {
    const body = { fileName: bundle.fileName.slice(0, 255), fileType: bundle.mimeType, fileData: Buffer.from(bundle.bytes).toString('base64'), description: describe(bundle, 500), userId: ctx.config.userId }
    const answer = await ctx.call('POST', `https://api.trycomp.ai/v1/tasks/${encodeURIComponent(taskId)}/attachments`, { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), upload: true })
    return { ref: answer.json?.id || null, url: null }
  },
})
