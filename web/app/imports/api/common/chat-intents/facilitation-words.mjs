// What the page itself needs of the facilitation cards, without what runs them (facilitation-run.mjs, fetched on first use). Pure.

/** The engine's update_slate keys for a settings change (followMe is not one: the page sends its own package). */
export function engineSettingChanges(changes = {}) {
  const out = {}
  for (const [key, value] of Object.entries(changes)) {
    if (key === 'autoResize') out.autoResizeNodesBasedOnText = value
    else if (key !== 'followMe') out[key] = value
  }
  return out
}

/** "Slatebox/slatebox docs/architecture/billing.mmd @ 1a2b3c4, with changes waiting in its pull request". */
export function syncedWhere(synced) {
  const where = [synced?.repo || 'its repository', synced?.path].filter(Boolean).join(' ')
  return `${where}${synced?.commit ? ` @ ${String(synced.commit).slice(0, 7)}` : ''}${synced?.pending ? ', with changes waiting in its pull request' : ''}`
}

/** "acme/web docs/roadmap/, through a pull request you merge": where a recipe's slates go, in words. */
export function repoSyncWhere(sync) {
  if (!sync?.repo) return 'a repository you pick'
  const repo = sync.repo === '@read' ? 'each repository it reads' : sync.repo
  const where = [repo, sync.folder].filter(Boolean).join(' ')
  if (sync.mode === 'branch') return `${where}, committed to ${sync.branch || 'its branch'}`
  if (sync.mode === 'default_branch') return `${where}, committed to ${sync.branch || 'the default branch'} (no review)`
  return `${where}, through a pull request you merge`
}
