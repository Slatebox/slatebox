// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// TrustCloud, once Kintent (community.trustcloud.ai, Submitting evidence, read 2026-11-30):
//   tests     GET  https://api.trustcloud.ai/tests                → [{ id, testId, name, control: { name } }]
//   evidence  POST https://api.trustcloud.ai/tests/{id}/evidence, multipart/form-data: type=file, file,
//             evidenceDate (yyyy/mm/dd), description
//   headers   Authorization: <API key> (most of TrustCloud's examples send the key alone, some with
//             Bearer: a 401 is tried once with Bearer), x-trustcloud-api-version: 1
// The key comes from TrustCloud's Integrations › API Access page (Compliance Admins; getting-started guide, read 2026-12-02).
import { UUID, multipart, idFrom } from '../http.mjs'
import { PDF, describe, keyField, link } from './common.mjs'

const API = 'https://api.trustcloud.ai'
const day = (at) => new Date(at).toISOString().slice(0, 10).replace(/-/g, '/')

export const trustcloud = Object.freeze({
  id: 'trustcloud',
  name: 'TrustCloud',
  auth: 'apiKey',
  fields: [keyField('API key', 'In TrustCloud (a Compliance Admin): Integrations › API Access › Begin Setup › Configure API Key.')],
  links: Object.freeze([
    link('Open TrustCloud', 'https://app.trustcloud.ai/'),
    link('TrustCloud: API getting started', 'https://community.trustcloud.ai/docs/trustcloud-api/guides/getting-started/'),
    link('TrustCloud API docs', 'https://api.trustcloud.ai/documentation'),
  ]),
  accept: [PDF],
  maxBytes: null,
  // The test's id (a UUID), not its slug (testId, such as change-management): the address needs the id.
  target: { label: 'Test', hint: 'Pick a test in TrustCloud, or paste its id (a long id with dashes).', parse: (raw) => idFrom(raw, UUID, { hosts: ['trustcloud.ai'], after: 'tests' }) },
  hosts: () => ['api.trustcloud.ai'],
  // ctx.config.bearer: TrustCloud took the key with Bearer when connecting (its docs show both).
  headers: (ctx) => ({ authorization: ctx.config.bearer ? `Bearer ${ctx.secrets.apiKey}` : ctx.secrets.apiKey, 'x-trustcloud-api-version': '1' }),
  async verify(ctx) {
    const plain = await ctx.call('GET', `${API}/tests?${new URLSearchParams({ evidenceStatus: 'due' })}`, { allow: [401] })
    if (plain.status !== 401) return {}
    ctx.config.bearer = true
    await ctx.call('GET', `${API}/tests?${new URLSearchParams({ evidenceStatus: 'due' })}`)
    return { config: { bearer: true } }
  },
  async listTargets(ctx) {
    const { json } = await ctx.call('GET', `${API}/tests`)
    return (Array.isArray(json) ? json : []).map((t) => ({ id: String(t.id), label: [t.testId, t.name, t.control?.name && `(${t.control.name})`].filter(Boolean).join(' ') }))
  },
  async upload(ctx, bundle, testId) {
    const form = multipart([
      { name: 'type', value: 'file' },
      { name: 'description', value: describe(bundle) },
      { name: 'evidenceDate', value: day(bundle.effectiveAt || ctx.now()) },
      { name: 'file', file: bundle },
    ])
    const answer = await ctx.call('POST', `${API}/tests/${encodeURIComponent(testId)}/evidence`, { headers: { 'content-type': form.contentType }, body: form.body, upload: true })
    return { ref: answer.json?.id || null }
  },
})
