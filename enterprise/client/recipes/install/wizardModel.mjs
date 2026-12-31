// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The install wizard's words and small rules (InstallWizard.jsx and its steps), pure so they are tested.
import { INSTALL_KEY, wizardPath } from '../../../common/recipes/install-plan.mjs'
import { permissionWords, repoSyncLine } from '../../../common/recipes/repo-sync.mjs'
import { MERGE_HINT } from '/imports/api/common/pr-ready-words.mjs'

/** Where an admin sets up an integration app, coming back to this setup after. */
export const adminSetupLink = (path) => `/admin/ai?tab=integration-apps&return=${encodeURIComponent(path)}`

/** What a vendor's return says (?github=installed, ?slack=connected, ...), or null. */
export function returnNote(params) {
  const github = params.get('github')
  // updated: an installation already there, its repositories changed on GitHub's screen
  if (github === 'installed' || github === 'updated') return { tone: 'info', text: 'GitHub is connected.' }
  if (github === 'requested') return { tone: 'waiting', vendor: 'github', text: 'GitHub said an owner of that organization approves Slatebox first. We sent them the request. Check again once they approve.' }
  if (github === 'refused' || github === 'failed') return { tone: 'error', text: 'GitHub didn\'t finish connecting. Try Connect again.' }
  for (const vendor of ['slack', 'linear']) {
    const said = params.get(vendor)
    const name = vendor === 'slack' ? 'Slack' : 'Linear'
    if (said === 'connected') return { tone: 'info', text: `${name} is connected.` }
    if (said === 'cancelled') return { tone: 'error', text: `${name} sign-in was canceled. Connect again when you're ready.` }
    if (said === 'refused') return { tone: vendor === 'slack' ? 'waiting' : 'error', vendor, text: vendor === 'slack' ? 'Slack didn\'t finish connecting. If it said your request went to a workspace admin, check again once they approve Slatebox.' : 'Linear didn\'t finish connecting. Try Connect again.' }
  }
  return null
}

/**
 * A setup for what an earlier one already reads (already_installed): the project to open instead, as
 * { projectId, path }, or null. (Over DDP the refusal's details sit under details.details.)
 */
export function existingProject(error) {
  const code = error?.error || error?.code
  if (code !== 'already_installed') return null
  const details = error?.details?.details ?? error?.details ?? {}
  const projectId = typeof details.projectId === 'string' && /^[A-Za-z0-9]{1,40}$/.test(details.projectId) ? details.projectId : null
  return projectId ? { projectId, path: `/projects/${projectId}?tab=recipes` } : null
}

/** Cancel: the setup goes, with the project its preview made while nothing else is in it. */
export const CANCEL_LABEL = 'Cancel setup'
/**
 * Where Cancel goes, from recipes.install.abandon's answer and the setup: its project gone, home; a draft
 * kept in a project (one the person chose), that project; nothing made yet, the project chosen, else home.
 */
export function cancelPath(left, view) {
  const id = left?.discarded ? null : left?.projectId || (!view?.projectId ? view?.where?.projectId : null) || null
  return id ? `/projects/${id}?tab=recipes` : '/'
}

/** Each step's heading. */
export function stepHeading(id, recipe) {
  const name = recipe?.label || 'this recipe'
  return ({
    pick: 'Pick a recipe',
    describe: 'Describe what it should keep up to date',
    account: `Sign in to set up ${name}`,
    where: 'Where it lives',
    connect: 'Connect what it reads',
    choose: 'Choose what it reads',
    options: 'Options',
    sync: 'Sync to GitHub',
    preview: 'What it makes',
    turnOn: `Turn on ${name}`,
  })[id] || name
}

export const APPLY_AUTO_LABEL = 'Apply updates automatically'
export const APPLY_AUTO_HELP = 'You just saw what it makes. From now on it updates the slates on its own, one undo per update. Turn it off to review each update first.'
export const SLACK_INVITE = '/invite @Slatebox'

/** "It goes in a new project, Living architecture." or "It goes in Platform." */
export function whereLine(where) {
  if (!where) return ''
  if (where.projectId) return `It goes in ${where.projectName || 'your project'}.`
  return `It goes in a new project, ${where.newName || 'named after it'}.`
}

/** A recipe that waits for something posted to it, and has nothing to show before that. */
export const WAITS_FOR_POST = 'The first slate comes when something is posted to it.'

/**
 * The run under way or done, in words. slates: the ones it keeps (undefined: not asked yet, null: could not be told);
 * inbound: it runs from a webhook. "Your slates are ready." only when there is one.
 */
export function runLine(run, { slates, inbound = false } = {}) {
  if (!run) return 'Starting its first run…'
  if (run.state === 'queued') return 'Its first run is about to start…'
  if (run.state === 'running') return 'Building your slates…'
  if (run.state === 'done' || run.state === 'partial') {
    // (a run's note: drawn from the code only, a repository left out; runner.mjs runNote)
    const why = run.note?.text || ''
    if (slates === undefined) return 'Building your slates…'
    if (slates === null) return 'It\'s on. Open the project to see what it made.'
    if (slates.length) return (run.state === 'partial' || run.note?.action === 'told') && why ? `Your slates are ready. ${why}` : 'Your slates are ready.'
    if (inbound) return `It's on. ${WAITS_FOR_POST}`
    return why ? `It's on, but the first run made nothing: ${why}` : 'It\'s on, but the first run made nothing. See Runs in the project for what happened.'
  }
  if (run.state === 'failed') return run.note?.text ? `Its first run failed: ${run.note.text}` : 'Its first run failed. See Runs in the project for what happened; it tries again on its next update.'
  return 'Its first run was skipped. See Runs in the project.'
}
export const runFinished = (run) => Boolean(run && ['done', 'partial', 'failed', 'skipped', 'cancelled'].includes(run.state))

// The step a person leaves for a vendor's page and comes back to (Choose: Add repos on GitHub), for this tab only. step null: forgotten.
const BACK = 'slatebox.install.back'
export function comeBackTo(installId, step) {
  try {
    if (step) window.sessionStorage.setItem(BACK, JSON.stringify({ installId, step }))
    else window.sessionStorage.removeItem(BACK)
  } catch { /* the setup then opens at the step it is at */ }
}
export function cameBackTo(installId) {
  try {
    const kept = JSON.parse(window.sessionStorage.getItem(BACK) || 'null')
    return installId && kept?.installId === installId ? kept.step : null
  } catch { return null }
}

/** A setup that is gone (past its 7 days, someone else's, a shared link): the wizard starts a new one. */
export const setupGone = (error) => (error?.error || error?.code) === 'not_found'
export const RESTARTED = 'That setup had ended, so this is a new one.'

/** What Turn on lets Slatebox write, in words, for the settings the person just saw (or null): pull request comments, and Sync to GitHub. */
export function turnOnWrites(view) {
  const named = view?.recipe?.install?.options || []
  const said = []
  if (named.includes('prComments') && view?.options?.prComments === true) said.push('post one comment on each pull request in the repositories you picked, edited in place on each push')
  // Sync to GitHub (every recipe): the sentence its permission says (repo-sync.mjs permissionWords), lowercased into this one
  const sync = view?.repoSync
  if (sync?.on && sync.repo) {
    const words = permissionWords(sync)
    said.push(`${words.charAt(0).toLowerCase()}${words.slice(1)}${sync.mode === 'branch' || sync.mode === 'default_branch' ? '' : '. You merge it'}`)
  }
  return said.length ? `Turning it on lets Slatebox ${said.join(', and ')}. Take this back any time in its Settings.` : null
}

/** The recipe offered next on "Your slates are ready" (a template's also), as a wizard address in the same project. */
export function alsoOffer(template, projectId) {
  const also = template?.also
  if (!also?.id || !INSTALL_KEY.test(also.id)) return null
  return { label: also.label, to: wizardPath(also.id, { project: projectId }) }
}

/**
 * After Turn on, once, for a sync through a pull request (owner 2026-12-07, "how would a user know to do this?"):
 * "When diagrams change, Slatebox opens a pull request and tells you here. You review and merge it on GitHub."
 * Commits to a branch need no merge, so they get no such line.
 */
export function mergeHint(view) {
  const sync = view?.repoSync
  if (!sync?.on || !sync.repo || sync.mode === 'branch' || sync.mode === 'default_branch') return null
  return MERGE_HINT
}

/** "Syncing to acme/web docs/roadmap/, through a pull request you merge. ..." after Turn on, for any recipe with Sync to GitHub on. */
export function syncingLine(view) {
  const sync = view?.repoSync
  if (!sync?.on || !sync.repo) return null
  return `Syncing to ${repoSyncLine(sync)}. Its first sync starts once the first build is saved; it shows in the project's Recipes tab.`
}
