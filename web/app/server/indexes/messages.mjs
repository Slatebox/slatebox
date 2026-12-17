// Admin › Messages (server/methods/messages.js): the sent list reads the latest priority-message audit rows and counts
// each send's read copies by sendId. Sparse: only priority messages carry a sendId.
export default [
  ['messages', { sendId: 1, read: 1 }, { name: 'priority_send_reads', sparse: true }],
  ['audit', { type: 1, created: -1 }, { name: 'audit_type_recent' }],
]
