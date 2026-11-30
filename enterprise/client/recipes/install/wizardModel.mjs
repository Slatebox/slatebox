// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The install wizard's words and small rules (InstallWizard.jsx and its steps), pure so they are tested.

/** Where an admin sets up an integration app, coming back to this setup after. */
export const adminSetupLink = (path) => `/admin/ai?tab=integration-apps&return=${encodeURIComponent(path)}`

/** What a vendor's return says (?github=installed, ?slack=connected, ...), or null. */
export function returnNote(params) {
  const github = params.get('github')
  if (github === 'installed') return { tone: 'info', text: 'GitHub is connected.' }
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

/** The run under way or done, in words. */
export function runLine(run) {
  if (!run) return 'Starting its first run…'
  if (run.state === 'queued') return 'Its first run is about to start…'
  if (run.state === 'running') return 'Building your slates…'
  if (run.state === 'done' || run.state === 'partial') return 'Your slates are ready.'
  if (run.state === 'failed') return 'Its first run failed. See Runs in the project for what happened; it tries again on its next update.'
  return 'Its first run was skipped. See Runs in the project.'
}
export const runFinished = (run) => Boolean(run && ['done', 'partial', 'failed', 'skipped', 'cancelled'].includes(run.state))
