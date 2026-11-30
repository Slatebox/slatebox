// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Oneleet (docs.oneleet.com and its OpenAPI at api.oneleet.com/api/v1/public/openapi.json, read 2026-11-30):
//   auth      Authorization: Bearer service_<id>_<secret> (a service key a Tenant Admin makes, scope
//             WRITE_EVIDENCE to upload, READ_CONTROLS to list; 90 days by default)
//   check     GET  /api/v1/tenants/{tenant}                              → { name, … }
//   controls  GET  /api/v1/tenants/{tenant}/controls?limit=200&page=n    → { rows: [{ id, controlType: { title } }] }
//   upload    POST /api/v1/tenants/{tenant}/evidence, multipart/form-data: type=FILE, name, note,
//             controlId, upload (the file)                               → 201 { id, … }
//   types     PDF, Office, images, text (no ZIP)
import { UUID, idFrom, multipart, refuse } from '../http.mjs'
import { PDF, bearer, describe, keyField, titleOf } from './common.mjs'

const API = 'https://api.oneleet.com/api/v1'

export const oneleet = Object.freeze({
  id: 'oneleet',
  name: 'Oneleet',
  auth: 'apiKey',
  fields: [
    keyField('Service key', 'In Oneleet (a Tenant Admin): Settings › Service keys, with Write evidence and Read controls.'),
    { id: 'tenantId', label: 'Tenant id', help: 'The id in your Oneleet address (a long id with dashes).' },
  ],
  accept: [PDF],
  maxBytes: null,
  target: { label: 'Control', hint: 'Pick a control in Oneleet, or paste its id.', parse: (raw) => idFrom(raw, UUID, { hosts: ['oneleet.com'] }) },
  hosts: () => ['api.oneleet.com'],
  checkConfig(fields) {
    const tenantId = idFrom(fields.tenantId, UUID, { hosts: ['oneleet.com'] })
    if (!tenantId) refuse(400, 'invalid_request', 'Paste your Oneleet tenant id (from your Oneleet address).')
    return { tenantId }
  },
  headers: (ctx) => bearer(ctx.secrets.apiKey),
  errors: { 403: 'Oneleet refused: the service key needs Write evidence (and Read controls to list them). Add them in Oneleet.' },
  async verify(ctx) {
    const { json } = await ctx.call('GET', `${API}/tenants/${ctx.config.tenantId}`)
    return { account: typeof json?.name === 'string' ? json.name : null }
  },
  async listTargets(ctx) {
    const out = []
    for (let page = 1; page <= 3; page++) {
      const { json } = await ctx.call('GET', `${API}/tenants/${ctx.config.tenantId}/controls?${new URLSearchParams({ limit: '200', page: String(page) })}`)
      const rows = Array.isArray(json?.rows) ? json.rows : []
      for (const c of rows) out.push({ id: String(c.id), label: c.controlType?.title || c.content || String(c.id) })
      if (rows.length < 200) break
    }
    return out
  },
  async upload(ctx, bundle, controlId) {
    const form = multipart([
      { name: 'type', value: 'FILE' },
      { name: 'name', value: titleOf(bundle, 255) },
      { name: 'note', value: describe(bundle, 10000) },
      { name: 'controlId', value: controlId },
      { name: 'upload', file: bundle },
    ])
    const answer = await ctx.call('POST', `${API}/tenants/${ctx.config.tenantId}/evidence`, { headers: { 'content-type': form.contentType }, body: form.body, upload: true })
    return { ref: answer.json?.id || null }
  },
})
