// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// What a recipe writes into its team's activity log. A recipe in a project the whole team can open is the team's: its entry names
// the repository. A member's own recipe (a project not shared with the whole team) is theirs: the team's log says what was done, in
// "a repository of theirs", and never which (lead 2027-01-02). A recipe is named after what it reads until its person names it
// ("Living architecture · acme/api"), so such a name gives way to what kind of recipe it is. Not known who can open the project: as
// for a member's own.
import { EACH_READ_REPO } from '../../common/recipes/repo-sync.mjs'

export const THEIR_REPO = 'a repository of theirs'
export const THEIR_RECIPE = 'a recipe of theirs'
const REPO_IN = /[\w.-]+\/[\w.-]+/ // owner/name anywhere in a text
const plain = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

/** The repositories a recipe reads or writes to, owner/name. */
function reposOf(instance) {
  const config = instance.config || {}
  return [config.repo, ...(Array.isArray(config.repos) ? config.repos : []), instance.repoSync?.repo].filter((one) => typeof one === 'string' && one && one !== EACH_READ_REPO)
}

const withoutRepo = (entry, instance, label) => {
  const repos = reposOf(instance)
  const held = (text) => REPO_IN.test(text) || repos.some((repo) => ` ${plain(text)} `.includes(` ${plain(repo.split('/').pop())} `))
  const { to } = entry.details || {}
  const named = entry.target?.name
  return {
    ...entry,
    ...(typeof named === 'string' && held(named) && { target: { ...entry.target, name: label || THEIR_RECIPE } }),
    ...(typeof to === 'string' && REPO_IN.test(to) && { details: { ...entry.details, to: THEIR_REPO } }),
  }
}

/**
 * entryOf(recorded) → the log's entry (index.mjs auditEntry), openToTeam(projectId) → whether the whole team can open it,
 * labelOf(instance) → what kind of recipe it is, or null, write(entry, options) → the log.
 * → audit(recorded): never rejects.
 */
export function createRecipeLog({ entryOf, openToTeam, labelOf, write }) {
  return async (recorded) => {
    const options = { coalesce: Boolean(recorded.coalesce) }
    let entry = entryOf(recorded)
    const { instance } = recorded
    if (instance) {
      const kept = withoutRepo(entry, instance, labelOf(instance))
      // asked only where there is a repository to name
      if ((kept.target !== entry.target || kept.details !== entry.details) && !(await openToTeam(instance.projectId).catch(() => false))) entry = kept
    }
    return write(entry, options)
  }
}
