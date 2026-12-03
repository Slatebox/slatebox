// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// AuditBoard, on the customer's own host (<company>.auditboardapp.com). Its API reference is given
// only to customers and partners (developer.auditboard.com), so what is public is the shape other
// integrators describe: OAuth client credentials a customer admin makes, and one attachment upload
// that names the record it belongs to (attachable_id, attachable_type).
// Not shown until an operator, having read AuditBoard's reference, enters its paths
// (settings.connectors.evidence.auditboard: { tokenPath, attachmentsPath, attachableType }) and
// turns it on (settings.connectors.evidence.enable: ['auditboard']).
//   token     POST https://{host}{tokenPath}, form grant_type=client_credentials, client_id, client_secret
//   upload    POST https://{host}{attachmentsPath}, multipart/form-data: file, attachable_id, attachable_type
import { multipart } from '../http.mjs'
import { PDF, bearer, clientCredentials, clientIdField, clientSecretField, hostOf, originOf } from './common.mjs'

const RECORD = /^[A-Za-z0-9_-]{1,64}$/
const PATH = /^\/[A-Za-z0-9/_.-]{1,200}$/

export const auditboard = Object.freeze({
  id: 'auditboard',
  name: 'AuditBoard',
  auth: 'clientCredentials',
  unconfirmed: 'AuditBoard\'s API reference is not public.',
  // No links: AuditBoard publishes no API page to link, and its address is each customer's own.
  links: Object.freeze([]),
  configure(s) {
    if (!s || !PATH.test(s.tokenPath || '') || !PATH.test(s.attachmentsPath || '')) return null
    return { tokenPath: s.tokenPath, attachmentsPath: s.attachmentsPath, attachableType: typeof s.attachableType === 'string' && /^[A-Za-z]{1,40}$/.test(s.attachableType) ? s.attachableType : 'Control' }
  },
  fields: [
    { id: 'host', label: 'AuditBoard address', placeholder: 'yourcompany.auditboardapp.com' },
    clientIdField('In AuditBoard (an admin): API settings › OAuth clients. AuditBoard\'s API docs are not public: ask your AuditBoard admin.'),
    clientSecretField(),
  ],
  accept: [PDF],
  maxBytes: null,
  target: { label: 'Control', hint: 'Paste the control\'s id from AuditBoard.', parse: (raw) => (typeof raw === 'string' && RECORD.test(raw.trim()) ? raw.trim() : null) },
  hosts: (config) => (config.host ? [hostOf(config.host)] : []),
  checkConfig: (fields) => ({ host: originOf(fields.host || '', 'The AuditBoard address', { hostEnds: ['auditboardapp.com'] }) }),
  token: (ctx) => clientCredentials(ctx, 'AuditBoard', `${ctx.config.host}${ctx.config.operator.tokenPath}`),
  headers: (_ctx, token) => bearer(token),
  async verify(ctx) {
    await ctx.token()
    return {}
  },
  async upload(ctx, bundle, recordId) {
    const form = multipart([{ name: 'attachable_id', value: recordId }, { name: 'attachable_type', value: ctx.config.operator.attachableType }, { name: 'file', file: bundle }])
    const answer = await ctx.call('POST', `${ctx.config.host}${ctx.config.operator.attachmentsPath}`, { headers: { 'content-type': form.contentType }, body: form.body, upload: true })
    return { ref: answer.json?.id ?? answer.json?.attachment?.id ?? null }
  },
})
