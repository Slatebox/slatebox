// Public objectives only. The four developments for each exercise live on the server.
export const TABLETOPS = [
  ['identity', 'An unfamiliar admin session', 'Decide when to suspend access and how to verify the administrator can safely return.', 'Identity lead', 'Service owner'],
  ['export', 'A report sent to the wrong customer', 'Trace the recipients, limit further access and demonstrate that exports are safe again.', 'Privacy lead', 'Support lead'],
  ['supplier', 'A critical vendor reports a breach', 'Set a threshold for disconnecting a supplier and agree on evidence for reconnecting.', 'Vendor manager', 'Integration owner'],
  ['restore', 'The backup that came up short', 'Compare recovery targets with a simulated restore and decide which records need reconciliation.', 'Recovery lead', 'Data owner'],
  ['release', 'A release breaks tenant isolation', 'Balance a rollback against downtime and define a cross-tenant safety check.', 'Release manager', 'Quality lead'],
  ['logging', 'The missing audit trail', 'Decide what can safely keep running during a monitoring gap and how to bound uncertainty.', 'Security analyst', 'Platform lead'],
  ['offboarding', 'Access after a contractor leaves', 'Reconcile ownership and access across systems without stranding a critical job.', 'People lead', 'Access reviewer'],
  ['billing', 'A disputed payout change', 'Coordinate verification, a payment hold and a controlled return to normal processing.', 'Finance lead', 'Account manager'],
  ['device', 'A missing laptop on a client trip', 'Assess possible exposure with incomplete device records and plan a safe replacement.', 'Device manager', 'Privacy lead'],
  ['agent', 'An agent shares a private summary', 'Contain an automated disclosure and agree on a human review gate before restarting.', 'Agent owner', 'Workspace admin'],
].map(([id, title, objective, a, b]) => ({ id, title, objective, roles: ['Incident lead', a, b, 'Communications', 'Recorder'] }))
export const TABLETOP_BASE = 'builtin-course-ransomware-tabletop'
