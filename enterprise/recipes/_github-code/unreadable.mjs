// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// A repository the Slatebox GitHub App cannot read (GitHub answers 404, or 403 that is not a rate limit:
// renamed, deleted, made private to the App, or left out of the installation's repositories). The GitHub
// recipes skip it with a note naming it and draw the others (DOGFOOD-ARCH-3, 2026-12-05: one unreadable
// repository failed every repository). When none of the run's repositories can be read the run fails with
// those words (forPeople: the wizard and the recipe's status say them, runner.mjs).

/** Whether an error from the GitHub client means the repository cannot be read (and trying again will not help). */
export function unreadableRepo(error) {
  if (!error || error.name === 'SignInNeeded' || error.code === 'rate_limited') return false
  return error.status === 404 || error.status === 403
}

/** The words on the run, the wizard and the recipe's status for a repository it cannot read. */
export const unreadableWords = (repo) => `Slatebox can't read ${repo}: give the Slatebox GitHub App access to it on GitHub, or leave it out.`

/** The run's failure when none of its repositories can be read. */
export function noneReadable(repos) {
  const named = repos.length === 1 ? repos[0] : `${repos.slice(0, -1).join(', ')} or ${repos[repos.length - 1]}`
  return Object.assign(new Error(`Slatebox can't read ${named}: give the Slatebox GitHub App access on GitHub, or pick other repositories.`), { name: 'RepoUnreadable', status: 404, code: 'repo_unreadable', forPeople: true, action: 'github-access' })
}
