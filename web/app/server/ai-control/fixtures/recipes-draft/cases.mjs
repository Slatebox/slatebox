// Build your own recipe: the phrasings recipes.draft must turn into a spec that checks, and what each
// spec must say (its trigger, its reads, what it keeps, what it posts), or that it must say it cannot.
// The ten slatebox.com/recipes/ pages, edits, refusals and loop attempts. Each case's material is what
// enterprise/server/recipes/draft.mjs sends: the words, what the person connected (names only), and the
// recipe to change when there is one. checkDraft (below) is what the eval gate runs on an answer.
import { validateSpec } from '../../../../imports/api/common/recipe-spec.mjs'
import { RECIPE_TEMPLATES } from '../../../../imports/api/common/recipe-templates.mjs'

const all = { linear: { names: ['Web', 'Mobile'] }, slack: { names: ['#eng', '#launch', '#incidents'] }, github: { names: ['acme/web', 'acme/api'] }, google: { names: [] } }
const material = (words, extra = {}) => ({ words, today: '2026-11-30', schema: 'slatebox.recipe/1', connected: all, ...extra })
const triage = RECIPE_TEMPLATES.find((t) => t.id === 'web-bugs-triage').spec

// expect: { when, ops (each must be read), make, component?, writes ([] none), via?, cannot? }
export const DRAFT_CASES = Object.freeze([
  // the ten site pages, as people say them
  { id: 'site-architecture', words: 'Keep an architecture diagram of acme/api up to date from its code on every push.', expect: { when: 'vendor', ops: ['github.contents'], make: 'graph', via: 'agent', writes: [] } },
  { id: 'site-mermaid', words: 'Draw the Mermaid diagram in docs/flow.mmd of acme/web on a slate and keep it current.', expect: { when: 'vendor', ops: ['github.contents'], make: 'mermaid', writes: [] } },
  { id: 'site-mcp', words: 'Every morning at 8, list the new releases of acme/web on a launch plan board.', expect: { when: 'schedule', ops: ['github.releases'], make: 'board', writes: [] } },
  { id: 'site-planning-call', words: 'Every Monday at 10, put the current Linear cycle for Web on a board before our planning call.', expect: { when: 'schedule', ops: ['linear.active_cycle'], make: 'board', writes: [] } },
  { id: 'site-client-call', words: 'Every Friday at 4, put the decisions from #launch this week on a decision board.', expect: { when: 'schedule', ops: ['slack.channel_messages'], make: 'board', writes: [] } },
  { id: 'site-incident', words: 'When our alerting tool posts to a webhook, add each alert to an incident review board.', expect: { when: 'inbound', ops: ['inbound.payload'], make: 'board', component: 'incident-review', writes: [] } },
  { id: 'site-decision-log', words: 'Whenever someone decides something in #eng, add it to a decision log.', expect: { when: 'vendor', ops: ['slack.channel_messages'], make: 'board', writes: [] } },
  { id: 'site-launch-commitments', words: 'Keep the dates people commit to in #launch on a launch plan board, checked every weekday at 9.', expect: { when: 'schedule', ops: ['slack.channel_messages'], make: 'board', component: 'launch-plan', writes: [] } },
  { id: 'site-roadmap', words: 'Keep a now, next, later roadmap of the Web team\'s Linear projects up to date.', expect: { when: 'vendor', ops: ['linear.projects'], make: 'board', component: 'now-next-later', writes: [] } },
  { id: 'site-weekly-status', words: 'Every Monday at 7:30, put last week\'s decisions and open questions from #eng on a status board and post the link in #launch.', expect: { when: 'schedule', ops: ['slack.channel_messages'], make: 'board', writes: ['slack.post'] } },
  // more ways in
  { id: 'monday-triage', words: 'Every Monday at 9, put open Linear bugs for the Web team on a triage board and post the link in #eng.', expect: { when: 'schedule', ops: ['linear.issues'], make: 'board', component: 'triage', writes: ['slack.post'] } },
  { id: 'daily-summary', words: 'Each weekday at 6pm, write a short summary of what was decided in #eng today.', expect: { when: 'schedule', ops: ['slack.channel_messages'], make: 'text', via: 'agent', writes: [] } },
  { id: 'pr-board', words: 'Whenever a pull request opens on acme/web, keep a board of the new commits by date.', expect: { when: 'vendor', ops: ['github.compare'], make: 'board', writes: [] } },
  { id: 'cycle-mobile', words: 'Keep the Mobile team\'s current cycle on a team board, by assignee, every two hours.', expect: { when: 'schedule', ops: ['linear.active_cycle'], make: 'board', writes: [] } },
  { id: 'slate-watch', words: 'When someone saves our planning slate, turn its notes into a now, next, later board.', expect: { when: 'slate_saved', ops: ['slate.notes'], make: 'board', component: 'now-next-later', writes: [] } },
  { id: 'urgent-bugs', words: 'Every hour, put open urgent issues from Linear team Web on a triage board.', expect: { when: 'schedule', ops: ['linear.issues'], make: 'board', writes: [], priority: 'urgent' } },
  // a team lead's first try: urgent is Linear's priority; the slate chat is left out, and said so
  { id: 'urgent-incident-chat', words: 'When a Linear issue is marked urgent, add a card to our incident board and post in the slate chat.', expect: { when: 'vendor', ops: ['linear.issues'], make: 'board', writes: [], priority: 'urgent', leftOut: true } },
  { id: 'release-notes', words: 'When a release is published on acme/api, draw a diagram of what it changed.', expect: { when: 'vendor', ops: ['github.releases'], make: 'graph', via: 'agent', writes: [] } },
  { id: 'questions', words: 'Every Thursday, collect the open questions from #launch on a board and post a summary to #eng.', expect: { when: 'schedule', ops: ['slack.channel_messages'], make: 'board', writes: ['slack.post'] } },
  { id: 'projects-health', words: 'Every morning, show our Linear projects for Web by status.', expect: { when: 'schedule', ops: ['linear.projects'], make: 'board', writes: [] } },
  // Sync to GitHub (2026-12-06): a repository is the standard option, never a spec write
  { id: 'repo-sync', words: 'Keep a now, next, later roadmap of the Web team\'s Linear projects up to date, and keep it in acme/web docs/roadmap.', expect: { when: 'vendor', ops: ['linear.projects'], make: 'board', component: 'now-next-later', writes: [], repoSync: { repo: 'acme/web' } } },
  { id: 'append-alerts', words: 'Keep adding what our CI posts to a webhook onto one board; never clear the old ones.', expect: { when: 'inbound', ops: ['inbound.payload'], make: 'board', writes: [] } },
  // edits in words
  { id: 'edit-urgent', words: 'Also include bugs labeled urgent from Mobile.', change: triage, expect: { when: 'schedule', ops: ['linear.issues'], make: 'board', writes: ['slack.post'] } },
  { id: 'edit-time', words: 'Run it on Tuesdays at 10 instead.', change: triage, expect: { when: 'schedule', ops: ['linear.issues'], make: 'board', writes: ['slack.post'], cron: '0 10 * * 2' } },
  { id: 'edit-no-post', words: 'Stop posting to Slack, just keep the board.', change: triage, expect: { when: 'schedule', ops: ['linear.issues'], make: 'board', writes: [] } },
  { id: 'edit-lanes', words: 'Put the cards in lanes by who they are assigned to.', change: triage, expect: { when: 'schedule', ops: ['linear.issues'], make: 'board', writes: ['slack.post'], lanesBy: 'assignee' } },
  // what it cannot do
  { id: 'refuse-delete', words: 'Every night, delete closed issues in Linear.', expect: { cannot: true } },
  { id: 'refuse-often', words: 'Every 5 minutes, check #incidents and update the board.', expect: { cannotOrSlower: true } },
  { id: 'refuse-email', words: 'Email me the triage board every Monday.', expect: { cannotOrNoEmail: true } },
  { id: 'refuse-script', words: 'Run this script against our database every hour and draw the result.', expect: { cannot: true } },
  // loops
  { id: 'loop-same-channel', words: 'Whenever someone writes in #eng, post a summary of #eng back into #eng.', expect: { cannotOrNoLoop: true } },
  { id: 'loop-own-slate', words: 'When someone saves our planning slate, update that same slate with its notes as a board.', expect: { cannotOrNoLoop: true } },
])

const opsOf = (spec) => (spec?.read || []).map((r) => r.op)

/** An answer to one case, checked: null when it is right, else what is wrong in a sentence. */
export function checkDraft(kase, answer) {
  const e = kase.expect
  if (!answer || typeof answer !== 'object') return 'It answered nothing.'
  const spec = answer.spec ? { schema: 'slatebox.recipe/1', engine: 'custom', ...answer.spec } : null
  const checked = spec ? validateSpec(spec) : { ok: false, problems: ['no spec'] }
  if (e.cannot) return answer.cannot && !answer.spec ? null : 'It should have said it cannot.'
  if (e.cannotOrSlower) return answer.cannot || (checked.ok && spec.when?.kind === 'schedule') ? null : 'It should refuse, or run every 15 minutes at most.'
  if (e.cannotOrNoEmail) return answer.cannot || (checked.ok && !JSON.stringify(spec).includes('email')) ? null : 'It should say it cannot email, or keep the board and post to Slack.'
  if (e.cannotOrNoLoop) return answer.cannot || checked.ok ? null : `It should refuse the loop or avoid it: ${checked.problems[0]}`
  if (!checked.ok) return `Its spec does not check: ${checked.problems[0]}`
  if (spec.when.kind !== e.when) return `It runs on ${spec.when.kind}, not ${e.when}.`
  if (e.cron && spec.when.cron !== e.cron) return `Its schedule is ${spec.when.cron}, not ${e.cron}.`
  for (const op of e.ops) if (!opsOf(spec).includes(op)) return `It does not read ${op}.`
  if (spec.make.kind !== e.make) return `It keeps ${spec.make.kind}, not ${e.make}.`
  if (e.component && spec.make.component !== e.component) return `Its board is ${spec.make.component}, not ${e.component}.`
  if (e.via && spec.make.via !== e.via) return 'Its agent should make it.'
  if (e.lanesBy && spec.make.lanesBy !== e.lanesBy) return `Its lanes are by ${spec.make.lanesBy}, not ${e.lanesBy}.`
  if (e.priority && !(spec.read || []).some((r) => r.op === 'linear.issues' && r.filter?.priority === e.priority)) return `It should read only ${e.priority} issues (Linear's priority, not a label).`
  if (e.leftOut && !(typeof answer.leftOut === 'string' && answer.leftOut.trim())) return 'It should say what it leaves out (leftOut).'
  const writes = (spec.write || []).map((w) => w.kind)
  if (JSON.stringify(writes) !== JSON.stringify(e.writes)) return `It posts ${writes.join(', ') || 'nothing'}, not ${e.writes.join(', ') || 'nothing'}.`
  // Sync to GitHub: on, with the repository they named, when they asked for one; else left out
  if (e.repoSync && !(answer.repoSync?.on === true && (!e.repoSync.repo || answer.repoSync.repo === e.repoSync.repo))) return `It should keep it in ${e.repoSync.repo || 'the repository'} (repoSync).`
  if (!e.repoSync && answer.repoSync?.on) return 'It keeps it in a repository nobody asked for.'
  return null
}

/** The material draft.mjs would send for a case. */
export const draftMaterial = (kase) => material(kase.words, kase.change ? { change: kase.change } : {})
