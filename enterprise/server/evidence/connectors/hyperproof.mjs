// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Hyperproof (help.hyperproof.app Hyperproof API; developer.hyperproof.app proof.openapi, read 2026-11-30):
//   hosts     https://api.hyperproof.app (US), https://api.hyperproof.eu (EU), https://api.hyperproofgov.app (Gov)
//   controls  GET  /v1/controls                                → [{ id, name, controlIdentifier }]
//   proof     POST /v1/controls/{controlId}/proof, multipart/form-data with the file as `proof`
//             (the field Add Proof's example uses)            → { id, … }
//   auth      an API client the customer makes (an admin turns on M2M first), OAuth client credentials
//   limits    1 GB a file
// Not shown until an operator turns it on (settings.connectors.evidence.enable: ['hyperproof']) after
// checking it against a real Hyperproof account: Hyperproof's public pages do not name the token
// address. The one used here is Hyperproof's accounts host for each region; an operator may enter
// another (settings.connectors.evidence.hyperproof.tokenUrl.<region>).
import { multipart, refuse } from '../http.mjs'
import { PDF, ZIP, bearer, clientCredentials, clientIdField, clientSecretField, link } from './common.mjs'

export const HYPERPROOF_REGIONS = Object.freeze({
  us: Object.freeze({ name: 'United States', api: 'https://api.hyperproof.app', token: 'https://accounts.hyperproof.app/oauth/token' }),
  eu: Object.freeze({ name: 'Europe', api: 'https://api.hyperproof.eu', token: 'https://accounts.hyperproof.eu/oauth/token' }),
  gov: Object.freeze({ name: 'Hyperproof Gov', api: 'https://api.hyperproofgov.app', token: 'https://accounts.hyperproofgov.app/oauth/token' }),
})
const CONTROL = /^[A-Za-z0-9_-]{1,64}$/
const regionOf = (config) => HYPERPROOF_REGIONS[config.region] || HYPERPROOF_REGIONS.us
const tokenUrlOf = (config) => {
  const given = config.operator?.tokenUrl?.[config.region]
  return typeof given === 'string' && /^https:\/\//.test(given) ? given : regionOf(config).token
}

export const hyperproof = Object.freeze({
  id: 'hyperproof',
  name: 'Hyperproof',
  auth: 'clientCredentials',
  unconfirmed: 'Hyperproof\'s public pages do not name the token address or the proof upload\'s fields.',
  configure: (s) => s || {},
  fields: [
    clientIdField('In Hyperproof: an admin turns on M2M API access, then Settings › API clients › Service account › New (with access to controls and proof). The secret is shown once.'),
    clientSecretField(),
    { id: 'region', label: 'Region', options: Object.entries(HYPERPROOF_REGIONS).map(([id, r]) => ({ id, name: r.name })) },
  ],
  // Hyperproof prints no deep link to API clients, nor app addresses per region: its docs.
  links: Object.freeze([
    link('Hyperproof: turning on API clients', 'https://help.hyperproof.app/en/articles/14303587-enabling-m2m-api-authentication'),
    link('Hyperproof API docs', 'https://developer.hyperproof.app/'),
  ]),
  accept: [PDF, ZIP],
  maxBytes: null,
  target: { label: 'Control', hint: 'Pick a control in Hyperproof, or paste its id.', parse: (raw) => (typeof raw === 'string' && CONTROL.test(raw.trim()) ? raw.trim() : null) },
  hosts: (config) => [new URL(regionOf(config).api).hostname, new URL(tokenUrlOf(config)).hostname],
  checkConfig(fields) {
    if (!HYPERPROOF_REGIONS[fields.region]) refuse(400, 'invalid_request', 'Pick the region your Hyperproof account is in.')
    return { region: fields.region }
  },
  token: (ctx) => clientCredentials(ctx, 'Hyperproof', tokenUrlOf(ctx.config)),
  headers: (_ctx, token) => bearer(token),
  async verify(ctx) {
    await ctx.token()
    return {}
  },
  async listTargets(ctx) {
    const { json } = await ctx.call('GET', `${regionOf(ctx.config).api}/v1/controls`)
    const rows = Array.isArray(json) ? json : Array.isArray(json?.data) ? json.data : []
    return rows.map((c) => ({ id: String(c.id), label: [c.controlIdentifier, c.name].filter(Boolean).join(' ') }))
  },
  async upload(ctx, bundle, controlId) {
    const form = multipart([{ name: 'proof', file: bundle }])
    const answer = await ctx.call('POST', `${regionOf(ctx.config).api}/v1/controls/${encodeURIComponent(controlId)}/proof`, { headers: { 'content-type': form.contentType }, body: form.body, upload: true })
    return { ref: answer.json?.id || null }
  },
})
