// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// OneTrust (developer.onetrust.com, read 2026-11-30), on the customer's own OneTrust host:
//   token     POST https://{host}/api/access/v1/oauth/token, form: grant_type=client_credentials,
//             client_id, client_secret (scopes ATTACHMENT, ATTACHMENT_WRITE, CONTROL)
//   file      POST https://{host}/api/document/v2/attachments, multipart/form-data: file and
//             attachment (JSON { FileName, Name, RefIds: [id], IsInternal, Comments }) → 201 { Id, Name, FileName }
//   attach    POST https://{host}/api/controls/v1/control-implementations/{guid}/attachments,
//             JSON { controlAttachmentRequests: [{ attachmentId, fileName, fileDescription }] } → 204
//   limits    64 MB a file
// Not shown until an operator turns it on (settings.connectors.evidence.enable: ['onetrust']) after
// checking it against a real OneTrust tenant: the file upload's RefIds and Type for a control
// implementation are not in OneTrust's public reference, and there is no documented list of
// control implementations to pick from (the person pastes the implementation's id).
import { UUID, idFrom, multipart, refuse } from '../http.mjs'
import { MB, PDF, ZIP, bearer, clientCredentials, clientIdField, clientSecretField, describe, hostOf, originOf, link } from './common.mjs'

const HOSTS = ['onetrust.com', 'onetrust.eu']

export const onetrust = Object.freeze({
  id: 'onetrust',
  name: 'OneTrust',
  auth: 'clientCredentials',
  unconfirmed: 'OneTrust\'s public reference leaves out how a file is tied to a control implementation.',
  configure: (s) => s || {},
  fields: [
    { id: 'host', label: 'OneTrust address', placeholder: 'app.onetrust.com', help: 'The address you open OneTrust at.' },
    clientIdField('In OneTrust: Global Settings › Access Management › Client Credentials (scopes Attachment and Control).'),
    clientSecretField(),
  ],
  // The OneTrust address is each customer's own (app, app-eu, app-uk, app-apac, …): its docs, no deep link.
  links: Object.freeze([
    link('OneTrust API quick start', 'https://developer.onetrust.com/onetrust/reference/quick-start-guide'),
    link('OneTrust client credentials', 'https://developer.onetrust.com/onetrust/reference/oauth-20'),
  ]),
  accept: [PDF, ZIP],
  maxBytes: 64 * MB,
  target: { label: 'Control implementation', hint: 'Paste the control implementation\'s id (or its address) from OneTrust.', parse: (raw) => idFrom(raw, UUID, { hosts: HOSTS }) },
  hosts: (config) => (config.host ? [hostOf(config.host)] : []),
  checkConfig: (fields) => ({ host: originOf(fields.host || '', 'The OneTrust address', { hostEnds: HOSTS }) }),
  token: (ctx) => clientCredentials(ctx, 'OneTrust', `${ctx.config.host}/api/access/v1/oauth/token`),
  headers: (_ctx, token) => bearer(token),
  async verify(ctx) {
    await ctx.token()
    return {}
  },
  async upload(ctx, bundle, guid) {
    const form = multipart([
      { name: 'file', file: bundle },
      { name: 'attachment', json: { FileName: bundle.fileName, Name: bundle.fileName, RefIds: [guid], IsInternal: true, Comments: describe(bundle) } },
    ])
    const file = await ctx.call('POST', `${ctx.config.host}/api/document/v2/attachments`, { headers: { 'content-type': form.contentType }, body: form.body, upload: true })
    const id = file.json?.Id
    if (typeof id !== 'string' || !UUID.test(id)) refuse(502, 'vendor_failed', 'OneTrust did not keep the file. Try again in a minute.')
    const body = { controlAttachmentRequests: [{ attachmentId: id, fileName: file.json.FileName || bundle.fileName, fileDescription: describe(bundle) }] }
    await ctx.call('POST', `${ctx.config.host}/api/controls/v1/control-implementations/${guid}/attachments`, { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    return { ref: id }
  },
})
