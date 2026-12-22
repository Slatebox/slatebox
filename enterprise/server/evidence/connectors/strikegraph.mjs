// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Strike Graph (help.strikegraph.com, Evidence API, read 2026-11-30; the customer's plan must include it):
//   token     POST https://login.grc.strikegraph.com/oauth/token, JSON { grant_type: client_credentials,
//             client_id, client_secret, audience: urn:sg:public-api } → { access_token } (2 hours)
//   upload    POST https://api.grc.strikegraph.com/v1/evidence/{externalId}/attachment?filename=…
//             raw bytes, Content-Type the file's own type → 201 { requestId, attachmentUrl }
//   limits    10 MB; no ZIP or SVG; 50 requests a minute per client (429 with Retry-After).
//   errors    400 VALIDATION_FAILED, 401, 403 (needs sg:attachments:create), 404 EVIDENCE_NOT_FOUND, 413, 415, 429
// The client comes from the customer's Integration Manager (Public Evidence API card). There is no
// list call: the person copies the evidence item's API Route (Evidence Repository › API Route).
import { randomUUID } from 'node:crypto'
import { idFrom } from '../http.mjs'
import { MB, PDF, bearer, clientCredentials, clientIdField, clientSecretField, link } from './common.mjs'

const EXTERNAL_ID = /^[A-Za-z0-9_-]{1,100}$/
export const STRIKE_GRAPH = Object.freeze({ token: 'https://login.grc.strikegraph.com/oauth/token', api: 'https://api.grc.strikegraph.com', audience: 'urn:sg:public-api' })

export const strikegraph = Object.freeze({
  id: 'strikegraph',
  name: 'Strike Graph',
  auth: 'clientCredentials',
  fields: [
    clientIdField('In Strike Graph: Integration Manager › Public Evidence API › Connect. The secret is shown once.'),
    clientSecretField(),
  ],
  // Strike Graph prints no deep link to its Integration Manager: its help page.
  links: Object.freeze([
    link('Strike Graph: Evidence API', 'https://help.strikegraph.com/en/articles/12239042-evidence-api'),
  ]),
  accept: [PDF],
  maxBytes: 10 * MB,
  target: { label: 'Evidence item', hint: 'In Strike Graph, open the evidence item, click API Route and paste it here (or its id).', parse: (raw) => idFrom(raw, EXTERNAL_ID, { hosts: ['strikegraph.com'], after: 'evidence' }) },
  hosts: () => ['login.grc.strikegraph.com', 'api.grc.strikegraph.com'],
  token: (ctx) => clientCredentials(ctx, 'Strike Graph', STRIKE_GRAPH.token, { body: 'json', extra: { audience: STRIKE_GRAPH.audience } }),
  headers: (_ctx, token) => bearer(token),
  errors: {
    403: 'Strike Graph refused: the client may not add attachments (it needs sg:attachments:create). Check it in the Integration Manager.',
    404: 'Strike Graph has no evidence item with that id. Copy its API Route again.',
    415: 'Strike Graph does not take this type of file (it takes PDFs, not ZIP files).',
  },
  async verify(ctx) {
    await ctx.token()
    return {}
  },
  async upload(ctx, bundle, externalId) {
    const filename = bundle.fileName.replace(/\.[a-z0-9]{2,4}$/i, '').replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|(?<!-)-+$/g, '').slice(0, 100) || 'slatebox-evidence'
    const url = `${STRIKE_GRAPH.api}/v1/evidence/${encodeURIComponent(externalId)}/attachment?${new URLSearchParams({ filename })}`
    const answer = await ctx.call('POST', url, { headers: { 'content-type': bundle.mimeType, 'request-id': randomUUID() }, body: Buffer.from(bundle.bytes), upload: true })
    return { ref: answer.json?.requestId || null, url: answer.json?.attachmentUrl || null }
  },
})
