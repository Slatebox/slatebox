// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The GitHub vendor plug-in for the recipe runtime (design F.1):
//   name               'github'
//   session(instance)  what a recipe sees as ctx.vendor.github: read calls only (no write, no merge,
//                      no delete), under the installation token of instance.match.github.installationId,
//                      after checking the owner's own GitHub sign-in was shown to see that installation
//                      and that every configured repository is still in it
//   routes()           the webhook and the install callback (routes.mjs), and the manifest callback
//   matchInstances(e)  the RecipeInstances selector for an event
//   perform(write)     a write outside Slatebox, called only after permissions said allow or a person
//                      approved its card (perform.mjs)
//   checkHardLimits(w) 'refused' | null
// Plus installUrl(userId, target) for the "Install Slatebox on GitHub" button (target: a project, or
// { installId } for the recipe install wizard, which GitHub's return goes back to), and appSettings
// (Admin › AI control › Integration apps › GitHub App).
//
// deps: { collections: { installations, deliveries, appSettings, flows } (Mongo driver collections),
//         master (vault key or null), settings() → settings.connectors.githubApp, fetch?, now?, log?,
//         signInOf?(userId) → { id, login } of their GitHub sign-in, already?(userId, repo, installationId) → a recipe
//         of theirs reads it now, linked?(userId, installationId): they connected,
//         later?, origin() → this Slatebox's address, audit?(entry), edition?() → { cloud, test } (app-settings.mjs) }
import { createInstallationTokens, GITHUB_API } from './app.mjs'
import { createRepoAccess } from './access.mjs'
import { createGithubAppSettings, appOAuth, MANIFEST_CALLBACK_PATH } from './app-settings.mjs'
import { createGithubClient, createInstallationGate, GithubError } from './client.mjs'
import { checkHardLimits, performWrite } from './perform.mjs'
import { githubRoutes, signState } from './routes.mjs'
import { createGithubStores, keptPermissions } from './store.mjs'

// Back to Admin › AI control › Integration apps (the tab by ?tab=), saying how it went.
export const ADMIN_BACK = (status) => `/admin/ai?tab=integration-apps&github=${status}`

export const READ_CALLS = Object.freeze(['head', 'repo', 'branch', 'compare', 'contents', 'list', 'tarball', 'archive', 'pull', 'pullFiles', 'issueComments', 'ref', 'commit', 'releases'])

const signInNeeded = (message) => Object.assign(new GithubError(message, { status: 401, code: 'sign_in_needed' }), { name: 'SignInNeeded' })
const accessLost = (message) => Object.assign(new GithubError(message, { status: 403, code: 'blocked_access' }), { name: 'AccessLost' })

function docRows(collection, id = 'app') {
  return {
    get: () => collection.findOne({ _id: id }),
    put: (doc) => collection.updateOne({ _id: id }, { $set: { ...doc, _id: id } }, { upsert: true }),
    remove: () => collection.deleteOne({ _id: id }),
  }
}
function flowRows(collection, now) {
  return {
    put: (state, value, expiresAt) => collection.insertOne({ _id: state, value, expiresAt }),
    async take(state) {
      const doc = await collection.findOne({ _id: state })
      if (!doc) return null
      const { deletedCount } = await collection.deleteOne({ _id: state })
      if (!deletedCount || (doc.expiresAt && new Date(doc.expiresAt).getTime() < now())) return null
      return doc.value
    },
  }
}

const NEWER_REPOS = 50
const NOT_SHOWN_MS = 3600 * 1000 // then the sign-in is offered again

export function createVendor(deps) {
  const { collections, now = () => Date.now(), log = () => {}, later, fetch = globalThis.fetch } = deps
  const stores = createGithubStores({ installations: collections.installations, deliveries: collections.deliveries, now })
  const appSettings = createGithubAppSettings({
    rows: docRows(collections.appSettings), master: deps.master ?? null, settings: deps.settings, flows: flowRows(collections.flows, now), fetch, audit: deps.audit, now, origin: deps.origin, edition: deps.edition,
  })
  const apiBase = async () => (await appSettings.credentials()).apiUrl || GITHUB_API
  const tokens = createInstallationTokens({
    fetch,
    apiBase,
    credentials: async () => {
      const c = await appSettings.credentials()
      return { appId: c.appId, privateKey: c.privateKey }
    },
    now,
  })
  const gate = createInstallationGate({ now })
  const access = createRepoAccess({
    stores, now, already: deps.already,
    // a GitHub sign-in is github.com's: it says nothing about a GitHub server of one's own
    signInOf: async (userId) => (deps.signInOf && (await apiBase()) === GITHUB_API ? deps.signInOf(userId) : null),
  })
  const checkRepos = async (userId, doc, repos, { signal = null, change = null, unseen = [] } = {}) => access.check({ client: clientFor(doc._id, { signal, base: await apiBase() }), userId, doc, repos, signal, change, unseen })

  function clientFor(installationId, { budget = null, signal = null, base = GITHUB_API } = {}) {
    return createGithubClient({
      fetch, apiBase: base, installationId, gate, budget, signal,
      token: () => tokens.token(installationId),
      refresh: () => {
        tokens.forget(installationId)
        return tokens.token(installationId)
      },
    })
  }

  // The repositories an installation can read now (installation token, paged), or null when GitHub did not answer.
  async function installationRepos(installationId) {
    const repos = []
    for (let page = 1; page <= 10; page += 1) {
      const res = await fetch(`${await apiBase()}/installation/repositories?per_page=100&page=${page}`, {
        headers: { authorization: `Bearer ${await tokens.token(installationId)}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'user-agent': 'Slatebox-Recipes' },
      })
      if (!res.ok) return page === 1 ? null : repos
      const data = await res.json()
      repos.push(...(data.repositories || []).map((r) => r.full_name))
      if ((data.repositories || []).length < 100) break
    }
    return repos
  }

  async function newerRepos(userId, { installationId, repos }, readable) {
    const person = (await stores.installations.get(installationId))?.people?.[userId]
    const missing = readable.filter((repo) => !repos.includes(repo)).slice(0, NEWER_REPOS)
    if (!person?.id || !missing.length) return []
    const found = await access.among({ client: clientFor(installationId, { base: await apiBase() }), person, repos: missing })
    if (found.length) await stores.installations.alsoSees(installationId, userId, found)
    return found
  }

  async function installationFor(instance) {
    const installationId = instance?.match?.github?.installationId
    if (!installationId) throw signInNeeded('Install Slatebox on GitHub and pick the repositories for this recipe.')
    const doc = await stores.installations.get(installationId)
    if (!doc || doc.suspended) throw signInNeeded('The Slatebox GitHub App is no longer installed there. Install it again.')
    if (!(await stores.installations.userCanSee(instance.ownerId, installationId))) throw signInNeeded('Connect GitHub again: this installation is not one your GitHub account can see.')
    const repos = instance.match.github.repos || []
    const missing = doc.allRepos ? [] : repos.filter((r) => !(doc.repos || []).includes(r))
    if (missing.length) throw accessLost(`Slatebox no longer has access to ${missing.join(', ')} on GitHub.`)
    return doc
  }

  return {
    name: 'github',
    stores,
    appSettings,
    async session(instance, { signal = null, budget = null } = {}) {
      const doc = await installationFor(instance)
      const unseen = []
      await checkRepos(instance.ownerId, doc, instance.match.github.repos || [], { signal, unseen })
      const installationId = String(doc._id)
      const client = clientFor(installationId, { budget, signal, base: await apiBase() })
      // every HTTP call is counted against the run's budget by the client itself (countsOwnCalls)
      // one the App could not open when the run began stays shut for the run: nobody was asked about it
      const read = (name) => async (repo, ...rest) => {
        if (unseen.includes(repo)) throw new GithubError('GitHub answered 404.', { status: 404, code: 'not_found' })
        return client[name](repo, ...rest)
      }
      return Object.freeze(Object.fromEntries([...READ_CALLS.map((name) => [name, unseen.length ? read(name) : client[name]]), ['stats', client.stats], ['installationId', installationId], ['countsOwnCalls', true]]))
    },
    routes() {
      const credentials = () => appSettings.credentials()
      const routes = githubRoutes({
        stores,
        secret: async () => (await credentials()).webhookSecret,
        stateSecret: async () => (await credentials()).webhookSecret || 'unset',
        wizardBack: (state) => (deps.wizardBack ? deps.wizardBack(state) : null),
        personFor: (req) => (deps.personFor ? deps.personFor(req) : null),
        refusedTo: (userId) => (deps.refusedTo ? deps.refusedTo(userId) : null),
        linked: (userId, installationId) => deps.linked?.(userId, installationId),
        oauth: appOAuth({ credentials, fetch }),
        fetch,
        apiBase,
        async installationInfo(installationId) {
          const info = await tokens.installation(installationId)
          const repos = (await installationRepos(installationId)) || []
          return { account: info.account?.login ?? null, accountType: info.account?.type ?? null, suspended: Boolean(info.suspended_at), allRepos: info.repository_selection === 'all', repos, permissions: keptPermissions(info.permissions) }
        },
        later,
        log,
        now,
      })
      routes.push({
        method: 'GET',
        path: MANIFEST_CALLBACK_PATH,
        raw: false,
        async handler(req, res) {
          res.setHeader('Cache-Control', 'no-store')
          res.setHeader('Referrer-Policy', 'no-referrer')
          const q = req.query || {}
          try {
            await appSettings.finishManifest({ code: q.code, state: q.state })
            log({ kind: 'github_app_created' })
            return res.redirect(302, ADMIN_BACK('ready'))
          } catch (error) {
            log({ kind: 'github_app_failed', code: error?.code ?? null })
            return res.redirect(302, ADMIN_BACK(error?.code === 'github_app_exists' ? 'exists' : 'failed'))
          }
        },
      })
      return routes
    },
    matchInstances(event) {
      return {
        'match.github.installationId': String(event.installationId),
        ...(event.repo && { 'match.github.repos': event.repo }),
      }
    },
    async perform(write, { instance, grant = null, signal = null, gate = undefined } = {}) {
      // Only a repository the person picked for this recipe, whatever else the installation holds
      // or a permission's scope names.
      if (!(instance?.match?.github?.repos || []).includes(write?.target?.repo)) return { refused: 'repo_not_picked' }
      let installationId
      try {
        const doc = await installationFor(instance)
        installationId = String(doc._id)
        // GitHub is asked now, not at the run's start: a comment needs read there, anything else write
        const refused = await checkRepos(instance.ownerId, doc, [write.target.repo], { change: write.kind === 'github.pr_comment' ? 'comment' : 'write' })
        if (refused) return { refused }
      } catch (error) {
        throw Object.assign(error, { unwritten: true }) // nothing was sent: the change can wait
      }
      // a recipe built from words writes only files Slatebox keeps (never a person's README)
      return performWrite(clientFor(installationId, { signal, base: await apiBase() }), write, { grant, gate, onlyOurs: instance?.recipeId === 'custom' })
    },
    checkHardLimits: (write, grant = null) => (checkHardLimits(write, grant) ? 'refused' : null),
    /** The installation an instance runs on: the one its owner can see that holds every picked repository. */
    async resolveMatch(match, ownerId) {
      const repos = match?.github?.repos || []
      if (!repos.length || match.github.installationId) return match
      const holds = (await stores.installations.linked(ownerId)).find((doc) => doc.allRepos || repos.every((r) => (doc.repos || []).includes(r)))
      if (!holds) throw Object.assign(new Error(`Install Slatebox on GitHub for ${repos.join(', ')} first.`), { status: 409, code: 'github_not_installed' })
      const unseen = []
      await checkRepos(ownerId, holds, repos, { unseen })
      // one the App cannot open: GitHub said nothing of this person there, so only what a recipe of theirs holds stays picked
      const held = await Promise.all(unseen.map((repo) => access.already(ownerId, repo, holds._id)))
      const shut = unseen.filter((_, i) => !held[i])
      if (shut.length) throw Object.assign(new Error(`Slatebox can't read ${shut.join(', ')}: give the Slatebox GitHub App access to it on GitHub, or leave it out.`), { status: 409, code: 'repo_unreadable' })
      return { ...match, github: { ...match.github, installationId: String(holds._id) } }
    },
    /**
     * The repository picker's choices for a person: each repository the Slatebox App's installations they can
     * see hold, checked against what each installation can read now (GitHub's list, read live). One it cannot
     * read (renamed, deleted, taken out of the App's access) stays listed, marked unreadable with how to fix it,
     * and the picker never ticks it (DOGFOOD-ARCH-3, 2026-12-05). When GitHub does not answer, the kept list.
     * → [{ value, label, unreadable?, hint? }]
     */
    async repoOptions(userId) {
      const out = []
      for (const i of await stores.installations.forUser(userId)) {
        const readable = await installationRepos(i.installationId).catch(() => null)
        const label = (repo) => (i.account ? `${repo} (${i.account})` : repo)
        // repositories the App or the person got since they connected: asked, up to a number, and kept
        const newer = readable ? await newerRepos(userId, i, readable) : []
        for (const repo of [...i.repos, ...newer].sort()) {
          if (readable && !readable.includes(repo)) out.push({ value: repo, label: `${label(repo)}: Slatebox can't read it`, unreadable: true, hint: `Slatebox can't read ${repo}: give the Slatebox GitHub App access to it on GitHub, or leave it out.` })
          else out.push({ value: repo, label: label(repo) })
        }
      }
      return out
    },
    /**
     * Sync to GitHub's check of one repository for a person (spec §4): whether an installation they can
     * see holds it, what GitHub says of it (private, default branch), whether the installation may write
     * contents and pull requests, and whether the branch exists or is protected. Reads only.
     * → { installed, installationId, canRead, canWrite, private, defaultBranch, branchExists, branchProtected, settingsUrl, writeStop? }
     * (writeStop: why the person may not write there, a REPO_SYNC_ERRORS code)
     */
    async repoCheck(userId, repo, { branch = null } = {}) {
      const out = { installed: false, installationId: null, canRead: false, canWrite: false, private: true, defaultBranch: null, branchExists: false, branchProtected: false, settingsUrl: null }
      const seen = await stores.installations.linked(userId)
      const holds = seen.find((doc) => !doc.suspended && (doc.allRepos || (doc.repos || []).includes(repo)))
      if (!holds) return out
      const installationId = String(holds._id)
      const writeStop = await checkRepos(userId, holds, [repo], { change: 'write' }).catch(() => false)
      if (writeStop === false) return out
      Object.assign(out, { installed: true, installationId, ...(writeStop && writeStop !== 'repo_access_lost' && { writeStop }) })
      // GitHub's own record of the installation now (App JWT, a read): what it was granted and whose it
      // is; else the kept record (forUser lists neither the account type nor the permissions)
      const live = await tokens.installation(installationId).catch(() => null)
      const kept = (await stores.installations.get(installationId).catch(() => null)) || {}
      const owner = String(live?.account?.login || holds.account || repo.split('/')[0])
      const accountType = live?.account?.type || kept.accountType || null
      out.settingsUrl = accountType === 'Organization' ? `https://github.com/organizations/${encodeURIComponent(owner)}/settings/installations/${encodeURIComponent(installationId)}` : `https://github.com/settings/installations/${encodeURIComponent(installationId)}`
      if (writeStop === 'repo_access_lost') return out
      const client = clientFor(installationId, { base: await apiBase() })
      const info = await client.repo(repo).catch(() => null)
      if (!info) return out
      out.canRead = true
      out.private = Boolean(info.private)
      out.defaultBranch = info.default_branch || null
      // The installation's granted permissions: GitHub's answer now, else the ones kept from its webhook.
      // Never the repository's permissions.push (GET /repos under the installation token): it is not
      // the App's grant, and on PROD it read false for an installation with contents:write, so the
      // dogfood install was told the App could not write (2026-12-06). Unknown: the write itself
      // says app_cannot_write if GitHub refuses it.
      const perms = keptPermissions(live?.permissions) || keptPermissions(kept.permissions)
      out.canWrite = perms ? perms.contents === 'write' && perms.pull_requests === 'write' : true
      const name = branch || out.defaultBranch
      if (name) {
        const b = await client.branch(repo, name).catch(() => null)
        out.branchExists = Boolean(b)
        out.branchProtected = Boolean(b?.protected)
      }
      return out
    },
    /** By when the person must connect GitHub again for this recipe to go on, or null. */
    async connectAgainBy(instance) {
      const doc = instance?.match?.github?.installationId ? await stores.installations.get(instance.match.github.installationId) : null
      if (!doc || !(doc.users || []).includes(instance.ownerId)) return null
      const { until } = await access.standing(instance.ownerId, doc)
      return until ? new Date(until).toISOString() : null
    },
    /** Where "Install Slatebox on GitHub" goes: GitHub's install screen, with Slatebox's signed state. */
    async installUrl(userId, target = null) {
      const c = await appSettings.credentials()
      if (!c.slug || !c.webhookSecret) throw Object.assign(new Error('The GitHub App is not set up on this server yet. An admin sets it up in Admin › AI control › Integration apps.'), { status: 409, code: 'github_app_missing' })
      // a recipe install in progress (the wizard), or the project GitHub sends the person back to
      const installId = target && typeof target === 'object' && typeof target.installId === 'string' ? target.installId : null
      const projectId = typeof target === 'string' ? target : null
      const asked = { userId, ...(installId ? { installId } : { projectId }), at: now() }
      // connected before, and who they are on GitHub not known yet: their sign-in alone, for that installation
      const before = c.clientId ? (await stores.installations.linked(userId)).find((doc) => !doc.people?.[userId]?.id && !(now() - new Date(doc.people?.[userId]?.notShown ?? 0).getTime() < NOT_SHOWN_MS)) : null
      if (before) return `${c.webUrl}/login/oauth/authorize?client_id=${encodeURIComponent(c.clientId)}&state=${encodeURIComponent(signState(c.webhookSecret, { ...asked, installationId: before._id }))}`
      const state = signState(c.webhookSecret, asked)
      return `${c.webUrl}/apps/${encodeURIComponent(c.slug)}/installations/new?state=${encodeURIComponent(state)}`
    },
  }
}
