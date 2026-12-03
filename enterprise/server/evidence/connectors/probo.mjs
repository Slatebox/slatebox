// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Probo (MIT, cloud or self-hosted; its CLI's own upload, github.com/getprobo/probo
// pkg/cmd/evidence/upload, read 2026-11-30):
//   upload    POST <address>/api/console/v1/graphql, a GraphQL multipart request: operations
//             { query: mutation EvidenceUpload($input: UploadInternalControlEvidenceInput!)
//               { uploadInternalControlEvidence(input: $input) { evidenceEdge { node { id } } } },
//               variables: { input: { internalControlId, file: null } } }, map { "0": ["variables.input.file"] },
//             and the file as part "0" with its own type (application/octet-stream is refused)
//   auth      Authorization: Bearer <API token>
//   check     POST <address>/api/console/v1/graphql { query: "query { viewer { id } }" } → { data: { viewer: { id } } }
//             (the console schema's Query.viewer): a good token, and an address that is Probo's
// The person enters their Probo address (Probo Cloud's or their own) and an internal control's id.
import { multipart, refuse } from '../http.mjs'
import { PDF, bearer, hostOf, keyField, originOf, link } from './common.mjs'

const CONTROL = /^[A-Za-z0-9_=:-]{4,200}$/
export const PROBO_MUTATION = 'mutation EvidenceUpload($input: UploadInternalControlEvidenceInput!) { uploadInternalControlEvidence(input: $input) { evidenceEdge { node { id state type } } } }'

export const probo = Object.freeze({
  id: 'probo',
  name: 'Probo',
  auth: 'apiKey',
  fields: [
    { id: 'address', label: 'Probo address', placeholder: 'https://us.probo.com', help: 'Probo Cloud is https://us.probo.com or https://eu.probo.com; a self-hosted Probo is your own server\'s address.' },
    keyField('API token', 'In Probo: your account menu › tokens › Create token. Probo shows it once.'),
  ],
  // The token page is on the person's own Probo host (us, eu or self-hosted): its docs, no deep link.
  links: Object.freeze([
    link('Probo: making a token', 'https://www.probo.com/docs/developers/api/mcp/authentication'),
    link('Probo API overview', 'https://www.probo.com/docs/developers/api-overview'),
  ]),
  accept: [PDF],
  maxBytes: null,
  target: { label: 'Internal control', hint: 'Paste the internal control\'s id from Probo.', parse: (raw) => (typeof raw === 'string' && CONTROL.test(raw.trim()) ? raw.trim() : null) },
  hosts: (config) => (config.address ? [hostOf(config.address)] : []),
  checkConfig: (fields) => ({ address: originOf(fields.address || '', 'The Probo address') }),
  headers: (ctx) => bearer(ctx.secrets.apiKey),
  async verify(ctx) {
    const answer = await ctx.call('POST', `${ctx.config.address}/api/console/v1/graphql`, { headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query: 'query SlateboxCheck { viewer { id } }' }) })
    const id = answer.json?.data?.viewer?.id
    if (typeof id === 'string' && id) return {}
    const said = Array.isArray(answer.json?.errors) ? String(answer.json.errors[0]?.message || '') : ''
    if (/auth|token|unauthor|forbidden/i.test(said)) refuse(401, 'bad_key', 'Probo did not accept the API token. Make a new one in your Probo profile and connect again.')
    refuse(400, 'invalid_request', 'That address did not answer like Probo. Check the address you open Probo at.')
  },
  async upload(ctx, bundle, internalControlId) {
    const form = multipart([
      { name: 'operations', value: JSON.stringify({ query: PROBO_MUTATION, variables: { input: { internalControlId, file: null } } }) },
      { name: 'map', value: JSON.stringify({ 0: ['variables.input.file'] }) },
      { name: '0', file: bundle },
    ])
    const answer = await ctx.call('POST', `${ctx.config.address}/api/console/v1/graphql`, { headers: { 'content-type': form.contentType }, body: form.body, upload: true })
    const errors = Array.isArray(answer.json?.errors) ? answer.json.errors : []
    if (errors.length) refuse(400, 'refused', `Probo did not take the file: ${String(errors[0]?.message || 'it gave no reason').slice(0, 160)}`)
    const node = answer.json?.data?.uploadInternalControlEvidence?.evidenceEdge?.node
    if (!node?.id) refuse(502, 'vendor_failed', 'Probo did not keep the file. Try again in a minute.')
    return { ref: node.id }
  },
})
