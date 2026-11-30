// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Vanta as an evidence destination: a small adapter over Vanta's own service
// (enterprise/server/vanta: one-click Connect on Vanta's page, the document upload, its own history
// and activity log entry). The service is handed in once it runs; where it is not there (a build
// without it, or before an admin entered Vanta's app) Vanta is not listed here.
//   status(principal)  → vanta.status: shown when enabled and configured; connected or not
//   send               → vanta.send({ attestationId, document }): the target is the Vanta
//                        document's link or id (Vanta's API has no call that lists documents)
// Connecting stays on the Vanta card (Connect Vanta opens Vanta's page in the person's region).

export function vantaDestination(service) {
  return Object.freeze({
    id: 'vanta',
    name: 'Vanta',
    auth: 'delegate',
    fields: [],
    accept: ['application/pdf'],
    maxBytes: null,
    target: { label: 'Document', hint: 'Paste the link to the document in Vanta (open it in Vanta and copy the address), or its id.' },
    setup: 'Connect Vanta on its own card on this page.',
    available: async () => Boolean(service()),
    async status(principal) {
      const vanta = service()
      if (!vanta) return null
      const s = await vanta.status(principal)
      if (!s?.enabled || !s.configured || s.sendable === false) return null
      return { connected: Boolean(s.connected), status: s.status, account: s.region ? `Region ${String(s.region).toUpperCase()}` : null, connectedAt: s.connectedAt || null }
    },
    async send(principal, { attestationId, target }) {
      const vanta = service()
      const out = await vanta.send(principal, { attestationId, document: typeof target === 'string' ? target : '' })
      return { target: out.documentId, ref: out.uploadId || null, url: out.url || null, fileName: out.fileName, shareId: out.shareId || null }
    },
  })
}
