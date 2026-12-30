// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The words people read about recipes: states, triggers, permissions, refusals. Sentence case,
// US spelling, "agent" rather than "AI". Browser-safe; the server's refusals use the same lines.

export const STATE_WORDS = Object.freeze({
  draft: 'Not turned on yet',
  active: 'On',
  paused: 'Paused',
  needs_sign_in: 'Needs you to sign in again',
  blocked_access: 'Stopped: the owner lost access',
  blocked_limit: 'Stopped: over its limits',
  failed: 'Stopped after failing',
})

export const RUN_STATE_WORDS = Object.freeze({
  queued: 'Waiting to run',
  running: 'Running',
  done: 'Done',
  partial: 'Done in part',
  failed: 'Failed',
  skipped: 'Skipped',
  cancelled: 'Canceled',
})

export const SKIP_WORDS = Object.freeze({
  paused: 'Recipes are paused here.',
  kill_switch: 'Recipes are turned off on this server or team.',
  no_change: 'Nothing changed since the last run.',
  debounced: 'Folded into a later run.',
  budget: 'Over its run limit for today.',
  blocked_access: 'The owner no longer has access to this project.',
  slate_changed: 'Someone was editing; it tries again on the next run.',
  hook_failed: 'A webhook it waits on did not answer.',
  hook_waits: 'A webhook has to approve it first, and the account of the person who added that webhook is paused.',
})

export const TRIGGER_WORDS = Object.freeze({
  vendor: 'When something changes',
  schedule: 'On a schedule',
  manual: 'When you run it',
  inbound: 'When a webhook calls it',
})

export const WRITE_WORDS = Object.freeze({
  'github.check_run': 'Add a check to pushes',
  'github.pr_comment': 'Comment on pull requests',
  'github.pull_request': 'Open pull requests on slatebox/ branches',
  'slack.post': 'Post in Slack channels',
  'google.write_sheet': 'Write to Google Sheets',
  'linear.update_item': 'Move Linear issues to another status',
  'linear.update_project': 'Change Linear projects\' target dates',
  'linear.comment': 'Comment on Linear issues',
})

export const PAUSE_REASON_WORDS = Object.freeze({
  person: 'Paused by a person',
  failures: 'Paused after 3 failed runs in a row',
  sign_in: 'Paused: sign in again to the integration',
  access: 'Paused: the owner lost access',
  permissions_changed: 'Paused: the integration\'s permissions changed',
  grant_revoked: 'Paused: a permission it used was taken back',
  connect_github: 'Paused: connect GitHub again',
  repo_access: 'Paused: the person it runs for can\'t open one of its repositories on GitHub',
  uninstalled: 'Paused: the app was removed from the integration',
  // the person it runs for is out of agent credits (enterprise/server/recipes/credits-pause.mjs); it resumes on its own
  credits: 'Paused: out of agent credits. Add your own key or top up.',
})

export const RECIPES_OFF = 'An admin turns recipes on in Admin › Recipes.'
export const RECIPES_OFF_TEAM = 'A team admin turned recipes off for this team.'

/** "GitHub architect · runs for Ana" */
export const runsFor = (agentName, firstName) => (firstName ? `${agentName} · runs for ${firstName}` : agentName)

/** "2 min ago · 3 notes changed" */
export function lastRunLine(run, now = Date.now()) {
  if (!run?.at) return 'Not run yet'
  const minutes = Math.max(0, Math.round((now - new Date(run.at).getTime()) / 60000))
  const when = minutes < 1 ? 'just now' : minutes < 60 ? `${minutes} min ago` : minutes < 1440 ? `${Math.round(minutes / 60)} h ago` : `${Math.round(minutes / 1440)} d ago`
  const n = run.changed ?? 0
  return `${when} · ${n} note${n === 1 ? '' : 's'} changed`
}

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const two = (n) => String(n).padStart(2, '0')

/** A five-field schedule in words: "every 15 minutes", "every day at 03:00", "every weekday at 18:00". */
export function scheduleWords(cron) {
  const parts = String(cron || '').trim().split(/\s+/)
  if (parts.length !== 5) return `on the schedule ${cron}`
  const [minute, hour, day, month, weekday] = parts
  const everyDay = day === '*' && month === '*'
  const step = /^\*\/(\d+)$/.exec(minute)
  if (step && hour === '*' && everyDay && weekday === '*') return `every ${step[1]} minutes`
  if (/^\d+$/.test(minute) && hour === '*' && everyDay && weekday === '*') return minute === '0' ? 'every hour' : `every hour at :${two(minute)}`
  const hourStep = /^\*\/(\d+)$/.exec(hour)
  if (/^\d+$/.test(minute) && hourStep && everyDay && weekday === '*') return `every ${hourStep[1]} hours`
  if (/^\d+$/.test(minute) && /^\d+$/.test(hour) && everyDay) {
    const at = `${two(hour)}:${two(minute)}`
    if (weekday === '*') return `every day at ${at}`
    if (weekday === '1-5') return `every weekday at ${at}`
    if (/^[0-7]$/.test(weekday)) return `every ${DAY_NAMES[Number(weekday)]} at ${at}`
  }
  return `on the schedule ${parts.join(' ')}`
}

const EVENT_WORDS = Object.freeze({
  'github.push': 'on every push to the default branch',
  'github.pull_request': 'on every pull request',
  'github.release': 'on every release',
})

/**
 * When an instance runs, from its own triggers: "on every push and every day at 03:00 (UTC)". A
 * schedule a person changed reads as they set it, in its time zone. null when it runs only when asked.
 */
export function runsWhen(triggers = []) {
  const parts = []
  for (const t of triggers || []) {
    if (t?.kind === 'schedule' && t.cron) parts.push(`${scheduleWords(t.cron)} (${t.tz || 'UTC'})`)
    else if (t?.kind === 'vendor' && EVENT_WORDS[t.event]) parts.push(EVENT_WORDS[t.event])
    else if (t?.kind === 'slate_saved') parts.push('after someone edits a synced slate')
    else if (t?.kind === 'recipe_event') parts.push('after another recipe changes a synced slate')
    else if (t?.kind === 'inbound') parts.push('when a webhook calls it')
  }
  const unique = [...new Set(parts)]
  if (!unique.length) return null
  return unique.length === 1 ? unique[0] : `${unique.slice(0, -1).join(', ')} and ${unique.at(-1)}`
}

/** How a recipe's updates land, as its status slate says it. */
export const APPLY_MODE_WORDS = Object.freeze({
  auto: 'Updates are saved on their own (each run is one undo).',
  suggest: 'Updates wait as suggestions for you to keep.',
})
