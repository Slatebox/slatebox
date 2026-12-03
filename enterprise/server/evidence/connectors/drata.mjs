// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Drata (developers.drata.com, Public API v2, read 2026-11-30):
//   hosts     https://public-api.drata.com (North America), public-api.eu.drata.com,
//             public-api.apac.drata.com; a key works only in its own region. Base path /public/v2.
//   auth      Authorization: Bearer <API key> (Settings › API Keys; scoped, 12 months by default).
//             412 until someone in the company accepted Drata's API terms.
//   check     GET  /workspaces                                      → { data: [{ id, name }] }
//   controls  GET  /workspaces/{ws}/controls?size=500&cursor=…      → { data: [{ id, code, name }], pagination: { cursor } }
//   file      POST /workspaces/{ws}/evidence-files  multipart file  → { fileKey }
//   evidence  POST /workspaces/{ws}/evidence  JSON { name, description, controlIds, renewalScheduleType,
//             artifacts: [{ type: 'S3_FILE', artifactName, fileKey, filedAt }] } (type and filedAt are
//             required; S3_FILE is the type for a fileKey from /evidence-files)   → { id }
//   limits    50 MB a file (PDF, ZIP and more); 500 requests a minute per address.
import { idFrom, isoDay, multipart, refuse } from '../http.mjs'
import { MB, PDF, ZIP, bearer, describe, keyField, link, titleOf } from './common.mjs'

export const DRATA_REGIONS = Object.freeze({
  na: Object.freeze({ name: 'North America', host: 'public-api.drata.com' }),
  eu: Object.freeze({ name: 'Europe', host: 'public-api.eu.drata.com' }),
  apac: Object.freeze({ name: 'Asia-Pacific', host: 'public-api.apac.drata.com' }),
})
const NUMBER = /^\d{1,12}$/
const base = (config) => `https://${(DRATA_REGIONS[config.region] || DRATA_REGIONS.na).host}/public/v2`

export const drata = Object.freeze({
  id: 'drata',
  name: 'Drata',
  auth: 'apiKey',
  fields: [
    keyField('API key', 'In Drata (an admin): Settings › API Keys › Create API Key, with access to evidence and controls. Drata shows it once.'),
    { id: 'region', label: 'Region', options: Object.entries(DRATA_REGIONS).map(([id, r]) => ({ id, name: r.name })), help: 'Where your Drata account is. A key works only in its own region.' },
    { id: 'workspaceId', label: 'Workspace id', required: false, help: 'Leave empty to use your first workspace.' },
  ],
  // Drata prints no deep link to API Keys, and its Europe and Asia-Pacific app addresses are not
  // published: the app home (North America) and the docs.
  links: Object.freeze([
    link('Open Drata', 'https://app.drata.com'),
    link('Drata: making an API key', 'https://help.drata.com/en/articles/6695964-drata-public-api'),
    link('Drata API docs', 'https://developers.drata.com/docs/'),
  ]),
  accept: [PDF, ZIP],
  maxBytes: 50 * MB,
  target: { label: 'Control', hint: 'Pick a control in Drata, or paste its id or its address.', parse: (raw) => idFrom(raw, NUMBER, { hosts: ['drata.com'], after: 'controls' }) },
  hosts: (config) => [(DRATA_REGIONS[config.region] || DRATA_REGIONS.na).host],
  checkConfig(fields) {
    if (!DRATA_REGIONS[fields.region]) refuse(400, 'invalid_request', 'Pick the region your Drata account is in.')
    if (fields.workspaceId && !NUMBER.test(fields.workspaceId)) refuse(400, 'invalid_request', 'A Drata workspace id is a number.')
    return { region: fields.region, ...(fields.workspaceId && { workspaceId: fields.workspaceId }) }
  },
  headers: (ctx) => bearer(ctx.secrets.apiKey),
  errors: {
    401: 'Drata did not accept the API key. Check that it is for this region and has not expired, then connect again.',
    412: 'Drata needs someone in your company to accept its API terms first (Drata › Settings › API Keys). Then try again.',
  },
  async verify(ctx) {
    const { json } = await ctx.call('GET', `${base(ctx.config)}/workspaces`)
    const spaces = Array.isArray(json?.data) ? json.data : []
    const space = ctx.config.workspaceId ? spaces.find((w) => String(w.id) === ctx.config.workspaceId) : spaces[0]
    if (!space) refuse(400, 'invalid_request', ctx.config.workspaceId ? 'Drata has no workspace with that id for this key.' : 'This Drata key sees no workspace.')
    return { account: String(space.name || `Workspace ${space.id}`), config: { workspaceId: String(space.id) } }
  },
  async listTargets(ctx) {
    const out = []
    let cursor = null
    for (let page = 0; page < 4; page++) {
      const query = new URLSearchParams({ size: '500', ...(cursor && { cursor }) })
      const { json } = await ctx.call('GET', `${base(ctx.config)}/workspaces/${ctx.config.workspaceId}/controls?${query}`)
      for (const c of Array.isArray(json?.data) ? json.data : []) out.push({ id: String(c.id), label: [c.code, c.name].filter(Boolean).join(' ') })
      cursor = typeof json?.pagination?.cursor === 'string' && json.pagination.cursor ? json.pagination.cursor : null
      if (!cursor) break
    }
    return out
  },
  async upload(ctx, bundle, controlId) {
    const ws = ctx.config.workspaceId
    const form = multipart([{ name: 'file', file: bundle }])
    const file = await ctx.call('POST', `${base(ctx.config)}/workspaces/${ws}/evidence-files`, { headers: { 'content-type': form.contentType }, body: form.body, upload: true })
    const fileKey = file.json?.fileKey || file.json?.data?.fileKey
    if (typeof fileKey !== 'string' || !fileKey) refuse(502, 'vendor_failed', 'Drata did not keep the file. Try again in a minute.')
    const body = {
      name: titleOf(bundle, 191),
      description: describe(bundle, 30000),
      controlIds: [Number(controlId)],
      renewalScheduleType: 'ONE_YEAR',
      artifacts: [{ type: 'S3_FILE', artifactName: bundle.fileName.slice(0, 191), fileKey, filedAt: isoDay(bundle.effectiveAt || ctx.now()) }],
    }
    const made = await ctx.call('POST', `${base(ctx.config)}/workspaces/${ws}/evidence`, { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    return { ref: made.json?.id ?? made.json?.data?.id ?? null }
  },
})
