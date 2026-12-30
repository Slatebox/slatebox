// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// What the person a recipe runs for may open on GitHub, as GitHub says now: asked when repositories are
// picked, when a run starts (kept for the length of one run) and again right before each change on GitHub.
// Who the person is on GitHub is known from connecting (store.mjs people) or from their GitHub sign-in.
import { GithubError } from './client.mjs'

export const CONNECT_AGAIN_MS = 30 * 24 * 3600 * 1000

const WRITES = ['write', 'admin'] // GitHub says maintain as write, triage as read

// why a recipe pauses here (words: common/recipes/words.mjs PAUSE_REASON_WORDS)
const stop = (pauseReason, message) => Object.assign(new GithubError(message, { status: 403, code: pauseReason }), { name: 'AccessLost', pauseReason, forPeople: true })

/**
 * deps: { stores, signInOf(userId) → { id, login } | null, already(userId, repo, installationId) → whether a
 *         recipe of theirs reads it now, now }
 */
export function createRepoAccess({ stores, signInOf = async () => null, already = async () => true, now = () => Date.now() }) {
  const runs = new WeakMap() // per-pod: a run's answers, gone with its signal

  /** Who they are on GitHub ({ person }), or until when their recipes go on without it ({ until }). */
  async function standing(userId, doc) {
    const kept = doc.people?.[userId]
    if (kept?.id) return { person: kept }
    const signedIn = await signInOf(userId)
    if (signedIn?.id) return { person: signedIn }
    const since = kept?.since ? new Date(kept.since).getTime() : now()
    if (!kept?.since) await stores.installations.sinceFor(doc._id, userId, new Date(since))
    return { until: since + CONNECT_AGAIN_MS }
  }

  const is = (said, person) => said?.user?.id !== undefined && String(said.user.id) === String(person.id)

  /** What GitHub lets them do there: none | read | write | admin. Throws when GitHub does not say. */
  async function ask(client, repo, person) {
    let said = person.login ? await client.permission(repo, person.login) : null
    if (!is(said, person)) {
      // the name may have changed; the id does not
      const login = (await client.user(person.id))?.login
      said = login && login !== person.login ? await client.permission(repo, login) : null
    }
    return (is(said, person) && said.permission) || 'none'
  }

  /** Whether the Slatebox App itself can open it: one it cannot is left out of a run, and nobody is stopped for it. */
  const opens = (client, repo) => client.repo(repo).then(() => true, (error) => {
    if ([403, 404].includes(error?.status)) return false
    throw error
  })

  /** ask(), or 'unseen' where the App cannot open the repository. */
  async function told(client, repo, person) {
    let said = 'none'
    let failed = null
    try { said = await ask(client, repo, person) } catch (error) {
      if (error?.status !== 403) throw error
      failed = error
    }
    if (said !== 'none') return said
    if (!(await opens(client, repo))) return 'unseen'
    if (failed) throw failed
    return said
  }

  async function level(client, repo, person, signal) {
    const answers = signal ? runs.get(signal) || runs.set(signal, new Map()).get(signal) : new Map()
    const key = `${person.id}:${repo}`
    if (!answers.has(key)) {
      answers.set(key, told(client, repo, person).catch((error) => {
        answers.delete(key)
        if (error?.retryable || [401, 499].includes(error?.status)) throw error
        throw new GithubError('GitHub did not answer who can open this repository.', { status: 503, code: 'github_failed', retryable: true })
      }))
    }
    return answers.get(key)
  }

  return {
    standing,
    already,
    /** Which of the repositories they may open; one GitHub does not say is left out. */
    async among({ client, person, repos }) {
      const said = await Promise.all(repos.map((repo) => level(client, repo, person, null).catch(() => 'none')))
      return repos.filter((_, i) => !['none', 'unseen'].includes(said[i]))
    },
    /**
     * Throws with the reason (pauseReason) unless they may open every one of the repositories.
     * change: 'comment' | 'write', also whether that may be made there → null, or why not (repo-sync.mjs REPO_SYNC_ERRORS).
     * signal: the run whose answers count; without one GitHub is asked now.
     * unseen: a list that gets the repositories the App cannot open; the caller keeps them shut.
     */
    async check({ client, userId, doc, repos, change = null, signal = null, unseen = [] }) {
      const { person, until } = await standing(userId, doc)
      if (!person) {
        if (now() < until && (await Promise.all(repos.map((repo) => already(userId, repo, doc._id)))).every(Boolean)) return change ? 'connect_to_write' : null
        throw stop('connect_github', 'Connect GitHub again to go on.')
      }
      const levels = new Map()
      for (const repo of repos) levels.set(repo, await level(client, repo, person, signal))
      const shut = repos.filter((repo) => levels.get(repo) === 'none')
      if (shut.length) throw stop('repo_access', `GitHub says you can't open ${shut.join(', ')}.`)
      unseen.push(...repos.filter((repo) => levels.get(repo) === 'unseen'))
      if (change && unseen.length) return 'repo_access_lost'
      return change === 'write' && !repos.every((repo) => WRITES.includes(levels.get(repo))) ? 'person_cannot_write' : null
    },
  }
}
