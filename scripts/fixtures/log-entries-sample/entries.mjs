// Entries for scripts/activity-log-complete.test.mjs, which reads this file and never runs it: right ones, and one of each way to be wrong.
/* eslint-disable */
// record(name, what, details) comes from another file, as a service gets it
export function wrong({ activityLog, audit, note: { audit: handedIn }, deps, record, tell }, slate, gone, key) {
  audit.record({ action: 'slate.renamed', details: { from: 'a', to: 'b' } })
  audit.record({ action: 'slate.renamed', details: { from: 'a', body: 'b' } })
  audit.record({ action: 'slate.painted' })
  audit.record({ action: 'slate.renamed', target: { type: 'drawing' } })
  audit.record({ action: 'slate.renamed', note: 'x' })
  // the name by a condition, the details from a function
  const why = () => ({ count: 1, ...(gone && { why: 'x' }) })
  audit.record({ action: gone ? 'slate.deleted' : 'slate.created', details: why() })
  const right = { action: 'slate.edited', details: { count: 2 } }
  audit.record(right)
  // a detail set afterwards
  const late = { action: 'slate.edited' }
  late.details = { later: true }
  record('slate.copied', slate, { source_id: 'x' })
  record('slate.framed', slate)
  record(gone ? 'slate.purged' : 'slate.restored', slate, { ...(gone ? { count: 1 } : { by: 'x' }) })
  // what cannot be read is said
  const made = { [key]: 1 }
  audit.record({ action: 'slate.edited', details: made })
  // a name handed to something that is not known to write entries
  tell('slate.purged', { anything: 1 })
  // a name nobody knows, where the log is handed in, by its call, by a variable and in an action's audit spec
  deps.audit({ action: 'retro.painted', details: { count: 1 } })
  record('retro.closed', slate, { count: 1 })
  const sent = { id: 'retro.send', audit: {
    action: 'retro.sent', target: () => null } }
  audit.record({ action: 'ai.keys.shown' })
  // another log's: no problem
  deps.audit({ action: 'miro.connected', color: 'x' })
  // an entry in another object
  const event = (entry) => deps.audit({ ...entry, at: 1 })
  event({ action: 'retro.wrapped' })
  // built here, handed over by whoever asked for it
  const later = { action: 'retro.later', target: null }
  handedIn({ action: 'recipe.permision_granted', instance: slate, details: { kind: 'x' } })
  activityLog.record({ action: 'recipe.repo_sync_gone', details: { on: true } })
  audit.recordMany([1].map((id) => ({ action: 'slate.purgedd', target: { type: 'slate', id } })))
  // details by a name, a value the log does not keep, an actor and a door it does not know
  const given = { why: 'x' }
  record('slate.copied', slate, given)
  audit.record({ action: 'slate.edited', details: { count: [1, 2], from: { a: 1 } } })
  audit.record({ action: 'slate.edited', actor: { kind: 'user' }, via: 'web' })
  return [sent, handedIn, later]
}
