// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Sprinto (docs.sprinto.com, Upload Evidence API, read 2026-11-30; the Developer API is labeled beta):
//   upload    POST https://app.sprinto.com/api/v1/uploadEvidence, multipart/form-data:
//             monitor_pk (the control's or workflow check's PK) and files (one part a file, up to 10)
//             → 201 { success: true, error: "" }; 400 { success: false, error: "Monitor with pk … not found." }
//   auth      api-token: <token> (Settings › Developer API; an Admin's token)
//   limits    10 MB a file; PDF, ZIP and more. A workflow check must be active with no reviewer.
// Sprinto documents no REST call that lists monitors, so the person pastes the PK (from the
// monitor's address or details in Sprinto). Sprinto documents no read call either, so nothing can
// check the token before the first send: the connection shows as not checked until then.
import { idFrom, multipart, refuse } from '../http.mjs'
import { MB, PDF, ZIP, keyField, link } from './common.mjs'

const PK = /^[A-Za-z0-9_-]{1,64}$/
export const SPRINTO_UPLOAD = 'https://app.sprinto.com/api/v1/uploadEvidence'

export const sprinto = Object.freeze({
  id: 'sprinto',
  name: 'Sprinto',
  auth: 'apiKey',
  fields: [keyField('API token', 'In Sprinto (an Admin): Settings › Developer API › Generate API key.')],
  links: Object.freeze([
    link('Open Sprinto', 'https://app.sprinto.com'),
    link('Sprinto: Developer API', 'https://docs.sprinto.com/settings/developer-api'),
    link('Sprinto API docs', 'https://developer.sprinto.com/'),
  ]),
  accept: [PDF, ZIP],
  maxBytes: 10 * MB,
  target: { label: 'Control or check', hint: 'Paste the PK of the control or workflow check (from its address or its details in Sprinto).', parse: (raw) => idFrom(raw, PK, { hosts: ['sprinto.com'] }) },
  hosts: () => ['app.sprinto.com'],
  headers: (ctx) => ({ 'api-token': ctx.secrets.apiKey }),
  errors: {
    401: 'Sprinto did not accept the API token. Make a new one in Settings › Developer API (as an Admin) and connect again.',
  },
  async upload(ctx, bundle, pk) {
    const form = multipart([{ name: 'monitor_pk', value: pk }, { name: 'files', file: bundle }])
    const answer = await ctx.call('POST', SPRINTO_UPLOAD, { headers: { 'content-type': form.contentType }, body: form.body, upload: true })
    if (answer.json && answer.json.success === false) refuse(400, 'refused', `Sprinto did not take the file${typeof answer.json.error === 'string' && answer.json.error ? `: ${answer.json.error.slice(0, 160)}` : '.'}`)
    return {}
  },
})
