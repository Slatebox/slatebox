// What Ask Slatebox does with a facilitation or slate-control request (facilitation.mjs rows), and with
// a press on the card it shows. Pure: the page passes call(actionId, input), the registry action over
// DDP (the same action MCP, exec and /api/v1 run), and local hooks for what only the page can do (its
// own canvas undo, drawing a settings change it saved). Tests pass fakes and read what was called.
//
// startIntent(found, ctx) -> { reply, card }      found: matchChatIntent's answer
// pressCard(card, press, ctx) -> { reply, card }  press: { button, values? }
//
// The facts on an infographic slate (infographic.fact, infographic.relayout) run in infographic-facts.mjs.
//
// Rules kept here, not in the cards:
//  - destructive actions (delete the slate, restore a version, remove a comment, start a vote over the
//    one running) answer with a confirm card and call nothing until Confirm;
//  - person-only actions (slates.attest, evidence.send) are called only from the card's own button;
//  - a tool that is not connected (Linear, a compliance tool) answers with a connect card, never a dead end;
//  - an outward write (a sync to Linear) shows what it would change and runs only on Confirm;
//  - words the person did not type (ctx.typed false: an agent's starter, a library entry's add message, the voice
//    agent, a brief) never run anything by themselves: whatever would save at once waits on a Confirm card.

import { pressFactCard, startFact, startRelayout } from './infographic-facts.mjs'
import { keepsVersionsHere } from '../kept-versions-flag.mjs'
import { LEFT_OUT, REPLACED } from '../left-out.mjs'
import { hiddenNotice, unconfirmedNotice, questionsNotice, QUESTIONS_LEFT_OUT } from '../sign-off-words.mjs'
import { keptSince } from '../board-change-words.mjs'
import { lookText } from '../pr-ready-words.mjs'
import { KEEPER_RECIPE, namesKeeper } from '../sync-words.mjs'
import { repoSyncWhere, syncedWhere } from './facilitation-words.mjs'
import { searchFold } from '../search-fold.mjs'
import { namesAuthor, removalWords } from '../comment-removal-words.mjs'

const TRASH_DAYS = 30

// What runs as soon as it is said (no card in between): for words the person did not type, a Confirm card first.
const RUNS_AT_ONCE = new Set(['vote.start', 'timer.set', 'vote.reveal', 'vote.summarize', 'ideas.start', 'ideas.reveal', 'ideas.cluster',
  'comments.resolve', 'slate.copy', 'trash.restore', 'settings', 'undo', 'redo', 'recipes.pauseMine', 'recipes.run', 'recipes.saveToRepo',
  'infographic.fact', 'infographic.relayout'])
// The requests a Confirm card may run again (rerun), and the actions a Confirm card may call (action): nothing else,
// whatever a stored card says.
const RERUN_ON_CONFIRM = new Set([...RUNS_AT_ONCE, 'cards.sync'])
// A training report (trn_…) or after-action report (aar_…): sent with learn.evidence.send.
const REPORT_ID = /^(trn|aar)_[A-Za-z0-9]{16,40}$/
const CONFIRM_ACTIONS = new Set(['votes.start', 'versions.restore', 'slates.delete', 'comments.remove'])
const SAID_AS = {
  'vote.start': 'Start a dot vote', 'timer.set': 'Change the timer', 'vote.reveal': 'Reveal the votes', 'vote.summarize': 'Summarize the vote',
  'ideas.start': 'Start a private round', 'ideas.reveal': 'Reveal everyone\'s private ideas', 'ideas.cluster': 'Group the ideas into themes',
  'comments.resolve': 'Resolve the open comments', 'slate.copy': 'Make a copy of this slate', 'trash.restore': 'Restore a slate from the trash',
  settings: 'Change the slate settings', undo: 'Undo your last change', redo: 'Redo your last change',
  'recipes.pauseMine': 'Pause or resume your recipes', 'recipes.run': 'Run a recipe now', 'recipes.saveToRepo': 'Save to the repository now',
  'infographic.fact': 'Change a fact on this slate', 'infographic.relayout': 'Re-lay out this slate from its facts',
}
const writesAtOnce = (found) => RUNS_AT_ONCE.has(found.intent) && !(found.intent === 'trash.restore' && !found.params?.name)
  && !(found.intent === 'timer.set' && found.params?.action === 'start' && !found.params?.seconds)
  && !(found.intent === 'infographic.fact' && !found.params?.to && !found.params?.source)

/** A Confirm card for words the person did not type: Confirm runs the request as if they had said it. */
function outsideConfirm(found) {
  const said = SAID_AS[found.intent] || 'Do this'
  return {
    reply: `${said}? This came from outside your typing, so it waits for your click.`,
    card: { kind: 'confirm', intent: found.intent, tone: 'neutral', title: `${said}?`,
      words: 'This request came from a starter, a library entry or the voice agent, not from your typing. Nothing changes until you confirm.',
      confirmLabel: 'Go ahead', rerun: { intent: found.intent, params: found.params ?? {} } },
  }
}
const DAY = 24 * 60 * 60 * 1000

const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`
const minutesOf = (seconds) => (seconds ? Math.max(1, Math.round(seconds / 60)) : null)
const noteText = (node) => String(node?.options?.text ?? '').replace(/\s+/g, ' ').trim()
const isNote = (node) => node?.options?.id && !node.options.isComment

/** The notes a person can pick from: id and words, comments left out. */
export function notePicks(nodes = []) {
  return nodes.filter(isNote).map((node) => ({ id: node.options.id, text: noteText(node).slice(0, 80) || 'Untitled note' }))
}

/** The note named by some of its words (exact first, then the only one that contains them), or null. */
export function findNote(nodes, words) {
  const want = String(words ?? '').trim().toLowerCase()
  if (!want) return null
  const notes = (nodes || []).filter(isNote)
  const exact = notes.filter((node) => noteText(node).toLowerCase() === want)
  if (exact.length === 1) return exact[0]
  const part = notes.filter((node) => searchFold(noteText(node)).includes(searchFold(want)))
  return part.length === 1 ? part[0] : null
}

const closest = (rows, words, nameOf) => {
  const want = String(words ?? '').trim().toLowerCase()
  if (!want) return null
  return rows.find((row) => nameOf(row).toLowerCase() === want)
    ?? (rows.filter((row) => searchFold(nameOf(row)).includes(searchFold(want))).length === 1 ? rows.find((row) => searchFold(nameOf(row)).includes(searchFold(want))) : null)
}

// A keeper's listed name without its parent's agent name in front ("Sync to GitHub: acme/api")
const ownPart = (r) => {
  const shown = r.displayName || r.name || ''
  const prefix = r.parentAgentName ? `${r.parentAgentName} · ` : ''
  return prefix && shown.startsWith(prefix) ? shown.slice(prefix.length) : shown
}

// A recipe by the words people use: its name as lists show it ("GitHub architect · Sync to GitHub: acme/api"),
// its own name, or, for Sync to GitHub, its old names too ("the diagram keeper", "diagrams as code").
export function recipeByWords(recipes, words) {
  const want = String(words ?? '').trim()
  if (!want) return null
  // A keeper's listed name starts with its parent's agent name: words naming only the parent ("github
  // architect") must not pick the keeper, so past an exact match it is found by its own part (ownPart).
  const exact = recipes.find((r) => (r.displayName || '').toLowerCase() === want.toLowerCase())
  const found = exact ?? closest(recipes, want, ownPart) ?? closest(recipes, want, (r) => r.storedName || r.name || '')
  if (found || !namesKeeper(want)) return found
  const keepers = recipes.filter((r) => r.recipeId === KEEPER_RECIPE)
  return keepers.length === 1 ? keepers[0] : null
}

// What a refused call says, in the chat's words.
function failure(error) {
  return { reply: error?.reason || error?.message || 'That did not work.', card: null, failed: true }
}
const codeOf = (error) => error?.error || error?.code || null

// A tool that is not connected: the connect card (U1's ConnectCard; it opens the person's own sign-in).
export function connectCard(cardId, name) {
  return { kind: 'connect', cardId, name, url: `/integrations?connect=${encodeURIComponent(cardId)}` }
}

const voteCard = (state = {}) => ({ kind: 'vote-timer', status: state.status ?? 'none', minutes: state.minutes ?? 5, timerMinutes: state.timerMinutes ?? null })
const roundCard = (state = {}) => ({ kind: 'private-round', status: state.status ?? 'none', prompt: state.prompt ?? '' })

// The settings a change saved, as said back, and the values Undo puts back.
const SETTING_WORDS = {
  showGrid: (on) => (on ? 'Turned the grid on.' : 'Turned the grid off.'),
  snapToObjects: (on) => (on ? 'Notes snap to objects now.' : 'Notes no longer snap to objects.'),
  mindMapMode: (on) => (on ? 'Mind map mode is on.' : 'Mind map mode is off.'),
  autoResize: (on) => (on ? 'Notes size to their words now.' : 'Notes keep their size now.'),
  followMe: (on) => (on ? 'Follow me is on: everyone here follows your view.' : 'Follow me is off.'),
  background: (value) => `Changed the background to ${value?.color}.`,
  defaultLineColor: (value) => `Changed the line color to ${value}.`,
}
/** A setting as the slate holds it now (Undo puts it back). */
export function settingNow(options = {}, key) {
  switch (key) {
    case 'showGrid': return Boolean(options.viewPort?.showGrid)
    case 'snapToObjects': return Boolean(options.viewPort?.snapToObjects)
    case 'mindMapMode': return Boolean(options.mindMapMode)
    case 'autoResize': return Boolean(options.autoResizeNodesBasedOnText)
    case 'followMe': return Boolean(options.followMe)
    case 'background': return { color: options.containerStyle?.backgroundColor || '#ffffff' }
    case 'defaultLineColor': return options.defaultLineColor || '#333333'
    default: return undefined
  }
}

async function saveSettings(ctx, changes, previous) {
  await ctx.call('slates.updateSettings', { shareId: ctx.shareId, ...changes })
  ctx.local?.applySettings?.(changes)
  const reply = Object.entries(changes).map(([key, value]) => SETTING_WORDS[key]?.(value) ?? 'Changed the setting.').join(' ')
  return { reply, card: { kind: 'settings-changed', changes, previous } }
}

// A version's day, in words ("yesterday at 3:04 PM").
function versionWords(version, now) {
  const at = new Date(version.created)
  if (Number.isNaN(at.getTime())) return 'an earlier version'
  const days = Math.floor((startOfDay(now) - startOfDay(at)) / DAY)
  const time = at.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  const day = days <= 0 ? 'today' : days === 1 ? 'yesterday' : at.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  return `${day} at ${time}`
}
const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()

// (who changed what on a board is told only where the slate has one: a version brings back what lies beside it)
const versionsIn = (out) => (out?.versions ?? []).map((version) => (out.changes ? { ...version, board: true } : version))

function restoreConfirm(ctx, version, now) {
  const when = versionWords(version, now)
  return {
    kind: 'confirm', intent: 'versions.restore', tone: 'danger',
    title: `Restore the version from ${when}?`,
    words: `${version.board ? 'The notes beside the board go back to how they were' : 'The slate\'s notes and settings go back to how they were'} ${when} (${plural(version.notes ?? 0, 'note')})${version.board ? ', and the board stays as it is' : ''}. The version there now is kept in the list, so you can come back to it.`,
    confirmLabel: 'Restore', action: { actionId: 'versions.restore', input: { shareId: ctx.shareId, versionId: version.versionId } },
    done: `Restored the version from ${when}.`,
  }
}

const deleteConfirm = (ctx) => ({
  kind: 'confirm', intent: 'slate.delete', tone: 'danger',
  title: `Delete ${ctx.slate?.name ? `"${ctx.slate.name}"` : 'this slate'}?`,
  words: `It goes to the trash with its sharing, comments and messages. You can restore it from the trash for ${TRASH_DAYS} days; after that it is deleted for good.`,
  confirmLabel: 'Delete', action: { actionId: 'slates.delete', input: { shareId: ctx.shareId } },
  done: `Deleted. It is in the trash for ${TRASH_DAYS} days: say "restore from trash" to bring it back.`,
  after: 'deleted',
})

async function recipesInProject(ctx) {
  if (!ctx.slate?.projectId) return []
  try {
    return (await ctx.call('recipes.list', { projectId: ctx.slate.projectId }))?.recipes ?? []
  } catch { return [] }
}

/**
 * The recipes that keep this slate, wherever their project is: the ones that sync it with a file in a
 * repository (recipes.syncedOn, the "Synced: …" chip) and the ones that keep notes on it (recipes.notesOn,
 * the "Kept up to date by …" chip). Both list only what this person may already see: syncedOn only recipes in
 * projects they have a role in, and a notesOn row is used only when it carries its projectId (given only to
 * people who can open that project; everyone who reads the slate sees just the chip's name).
 */
async function recipesKeepingSlate(ctx) {
  if (!ctx.shareId) return []
  const [synced, notes] = await Promise.all([
    ctx.call('recipes.syncedOn', { shareId: ctx.shareId }).then((out) => out?.synced ?? [], () => []),
    ctx.call('recipes.notesOn', { shareId: ctx.shareId }).then((out) => out?.recipes ?? [], () => []),
  ])
  const rows = []
  for (const s of Array.isArray(synced) ? synced : []) {
    if (!s?.instanceId || rows.some((r) => r.instanceId === s.instanceId)) continue
    rows.push({ instanceId: s.instanceId, name: s.name || '', state: s.state ?? null, stateText: null, keeps: true,
      synced: { repo: s.repo ?? null, path: s.path ?? null, commit: s.commit ?? null, pending: Boolean(s.pending), canSave: s.canSave === true } })
  }
  for (const n of Array.isArray(notes) ? notes : []) {
    if (!n?.instanceId || !n.projectId) continue
    const at = rows.find((r) => r.instanceId === n.instanceId)
    // Sync to GitHub belongs to a recipe (parentAgentName): chat knows it by its own part of the name
    const kin = { ...(n.recipeId && { recipeId: n.recipeId }), ...(n.parentAgentName && { parentAgentName: n.parentAgentName }) }
    if (at) {
      at.aliases = n.agentName ? [n.agentName] : []
      if (!at.name) at.name = n.name || ''
      Object.assign(at, kin)
      continue
    }
    rows.push({ instanceId: n.instanceId, name: n.name || '', state: n.state ?? null, stateText: null, keeps: true, aliases: n.agentName ? [n.agentName] : [], ...kin })
  }
  return rows
}

/** The recipes Ask Slatebox can name on this slate: its project's, then the ones elsewhere that keep it. */
async function recipesForSlate(ctx) {
  const [own, keepers] = await Promise.all([recipesInProject(ctx), recipesKeepingSlate(ctx)])
  // name: what lists show ("GitHub architect · Sync to GitHub: acme/api"); storedName: the instance's own name
  const rows = own.map((r) => ({ instanceId: r.instanceId, name: r.displayName || r.name, storedName: r.name, state: r.state, stateText: r.stateText ?? null,
    ...(r.displayName && { displayName: r.displayName }), ...(r.recipeId && { recipeId: r.recipeId }), ...(r.parentAgentName && { parentAgentName: r.parentAgentName }) }))
  for (const k of keepers) {
    const at = rows.find((r) => r.instanceId === k.instanceId)
    if (at) Object.assign(at, { keeps: true, ...(k.synced && { synced: k.synced }), ...(k.aliases?.length && { aliases: k.aliases }) })
    else rows.push({ ...k, elsewhere: true })
  }
  return rows
}

/** "diagram as code" ~ "Diagrams as code · Slatebox/slatebox": lower case, words only, no plural s. */
const nameWords = (text) => String(text ?? '').toLowerCase().replace(/[’']s\b/g, '').split(/[^a-z0-9]+/).filter(Boolean)
  .map((w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w))

/** The one recipe the words name: exactly, then the same words (plurals and punctuation aside), then words inside its name. */
export function closestRecipe(rows, words) {
  const named = recipeByWords(rows, words)
  if (named) return named
  const want = nameWords(words)
  if (!want.length) return null
  // a keeper by its own part of its listed name, never by its parent's agent name (sync-naming.mjs)
  const namesOf = (r) => [ownPart(r), r.storedName, ...(r.aliases || [])].filter(Boolean).map(nameWords)
  const one = (test) => {
    const hits = rows.filter((r) => namesOf(r).some(test))
    return hits.length === 1 ? hits[0] : null
  }
  return one((have) => have.join(' ') === want.join(' '))
    ?? one((have) => ` ${have.join(' ')} `.includes(` ${want.join(' ')} `))
    ?? one((have) => want.every((w) => have.includes(w)))
}

/** The recipe that keeps this slate, when it is the only one: the one that syncs it with a repository, else the only keeper. */
function keeperOfSlate(recipes) {
  const synced = recipes.filter((r) => r.synced)
  if (synced.length === 1) return synced[0]
  const keepers = recipes.filter((r) => r.keeps)
  return keepers.length === 1 ? keepers[0] : null
}

/** Where the recipes a chat looked through are: "in this slate's project", or also the ones keeping it from elsewhere. */
const recipesWhere = (recipes) => (recipes.some((r) => r.elsewhere) ? 'in this slate\'s project or keeping this slate' : 'in this slate\'s project')

/** The Sync to GitHub pull requests open in a project's recipes, one per pull request (recipes that share one name the first). */
export function pullRequestsWaiting(recipes) {
  const seen = new Set()
  const out = []
  for (const r of recipes || []) {
    const pr = r?.pullRequest
    if (pr?.state !== 'open' || !pr.url || seen.has(pr.url)) continue
    seen.add(pr.url)
    out.push({ instanceId: r.instanceId, name: r.name, pullRequest: pr })
  }
  return out.slice(0, 10)
}

async function recipeStatus(ctx, extra = {}, rows = null) {
  const mine = await ctx.call('recipes.mine', {})
  const recipes = (rows ?? await recipesForSlate(ctx)).map((r) => ({ instanceId: r.instanceId, name: r.name, state: r.state, stateText: r.stateText ?? null }))
  return { kind: 'recipe-status', paused: Boolean(mine?.paused), count: mine?.count ?? recipes.length, recipes, ...extra }
}

// ── Sync to GitHub (a recipe's slates kept in a repository) ─────────────────────────────────────
// The refusal's details (over DDP they sit under details.details: web/app/server/actions/ddp.mjs).
const detailsOf = (error) => error?.details?.details ?? error?.details ?? {}

/**
 * The recipe the words name, in this slate's project or among the recipes that keep this slate from
 * another project ("this recipe": the only one there; "this slate": the one that keeps it).
 * keeper: with no name, or a name no recipe here has, the one recipe that keeps this slate (never for a
 * request that writes at once; a form that turns something on waits for a pick when the project has several).
 */
async function recipeNamed(ctx, name, { here = false, keeper = 'none' } = {}) {
  const recipes = await recipesForSlate(ctx)
  let named = name ? closestRecipe(recipes, name) : null
  let guessed = false
  const own = recipes.filter((r) => !r.elsewhere)
  if (!name) {
    // "this slate" (or, for what it says, no name at all): the recipe that keeps the slate open now
    if (here || keeper === 'any') named = keeperOfSlate(recipes)
    // "this recipe": the only one in this slate's project, else the only one that keeps this slate
    if (!named && own.length === 1) named = own[0]
    if (!named && !own.length && keeper !== 'none') named = keeperOfSlate(recipes)
  } else if (!named && keeper === 'any') {
    // a name no recipe here has ("the diagrams"): the one recipe that keeps this slate, said in the reply
    named = keeperOfSlate(recipes)
    guessed = Boolean(named)
  }
  return { recipes, named, guessed }
}

// "each repository it reads", typed in the card's repository field
const EACH_READ = /^(?:@read|each|every|each\s+repo(?:sitory)?(?:\s+it\s+reads)?|every\s+repo(?:sitory)?(?:\s+it\s+reads)?|the\s+repos?(?:itories)?\s+it\s+reads)$/i
const repoTyped = (text) => {
  const value = String(text ?? '').trim()
  return EACH_READ.test(value) ? '@read' : value
}

/** The repo-sync card: a form (on), a confirm (off) or what it says now (status). */
async function repoSyncCard(ctx, mode, named, recipes, said = {}) {
  const view = named ? await ctx.call('recipes.repoSyncStatus', { instanceId: named.instanceId }).catch(() => null) : null
  const sync = {
    repo: said.repo ?? (view?.repo && view.on ? view.repo : null) ?? (view?.perRepo ? '@read' : null),
    folder: said.folder ?? view?.folder ?? null,
    mode: view?.mode || 'pull_request',
    branch: view?.branch ?? null,
  }
  const check = mode === 'form' && named && sync.repo && sync.repo !== '@read'
    ? await ctx.call('recipes.checkRepoSync', { repo: sync.repo, writeMode: sync.mode, instanceId: named.instanceId, ...(sync.folder && { folder: sync.folder }), ...(sync.branch && { branch: sync.branch }) }).catch(() => null)
    : null
  // the file this recipe keeps this slate in step with (recipes.syncedOn), and whether this person may Save to repo now (editors)
  const synced = named?.synced ?? null
  return { kind: 'repo-sync', mode, instanceId: named?.instanceId ?? null, name: named?.name ?? null, recipes: named ? [] : recipes.slice(0, 20).map((r) => ({ instanceId: r.instanceId, name: r.name })), repoSync: sync, view, check, confirm: null, problems: [], error: null,
    ...(synced && { synced, canSave: synced.canSave === true }) }
}

/** What a refused Turn on sync says, and the card it leaves (a confirm to check, a fix to follow). */
function repoSyncRefused(error, card) {
  const code = codeOf(error)
  const d = detailsOf(error)
  if (code === 'confirm_public') return { reply: `${card.repoSync.repo} is public. Anyone on the internet will be able to read ${d.count ? plural(d.count, 'slate') : 'what this recipe keeps there'}${d.onlyClouds === true ? '' : `, including ${d.count ? 'ones' : 'slates'} only your team can see now`}.${typeof d.also === 'string' && d.also ? ` ${d.also}` : d.said ? ' It shows what runs in your cloud.' : ''} Tick the box to go ahead.`, card: { ...card, confirm: { kind: 'public', count: d.count ?? 0, ...(typeof d.said === 'string' && { said: d.said }) } } }
  if (code === 'confirm_default_branch') return { reply: 'Changes go straight to the default branch with no review. Anyone watching it sees each update. Tick the box to go ahead, or use a pull request.', card: { ...card, confirm: { kind: 'default_branch' } } }
  if (code === 'github_not_installed') return { reply: 'Connect GitHub first: the Slatebox GitHub App needs access to that repository.', card: { ...card, error: { code, words: 'Give the Slatebox GitHub App access to the repository.', url: d.connectUrl || null } } }
  if (code === 'github_app_missing') return { reply: 'GitHub is not set up on this server yet. An admin sets up the Slatebox GitHub App in Admin › AI control › Integration apps.', card: { ...card, error: { code, words: 'An admin sets up the Slatebox GitHub App first.', url: '/admin/ai?tab=integration-apps' } } }
  if (code === 'mode_conflict') return { reply: String(error?.reason || error?.message || 'Another recipe already syncs to that branch another way. Pick the same way, or another branch.'), card: { ...card, error: { code, words: 'Pick the same way, or another branch.' } } }
  if (code === 'app_cannot_write') return { reply: 'Accept Slatebox\'s updated permissions on GitHub, then try again.', card: { ...card, error: { code, words: 'Accept Slatebox\'s updated permissions on GitHub.', url: d.fixUrl || null } } }
  if (code === 'folder_taken') return { reply: `${d.by?.name ? `"${d.by.name}"` : 'Another recipe'} already syncs to that folder. Pick another folder.`, card: { ...card, error: { code, words: 'Pick another folder.' } } }
  if (code === 'bad_repo_sync') return { reply: 'Some of it needs fixing.', card: { ...card, problems: Array.isArray(d.problems) ? d.problems.map(String).slice(0, 8) : [] } }
  return { ...failure(error), card }
}

// The newest signed-off version of this slate, or null.
async function latestSignOff(ctx) {
  const listed = await ctx.call('attestations.list', { shareId: ctx.shareId })
  return listed?.attestations?.[0] ?? null
}

// The card a person signs off with. Where the save log cannot tell whether they changed the slate, it offers
// their own statement, as Mark as reviewed does (sign-off-words.mjs).
async function signOffCard(ctx, fields = {}) {
  const listed = await Promise.resolve(ctx.call('attestations.list', { shareId: ctx.shareId, limit: 1 })).catch(() => null)
  const current = listed?.current
  return { kind: 'sign-off', note: '', ...(current?.ownChange === 'unconfirmed' && current.statement && { statement: current.statement }), ...(hiddenNotice(current) && { stillHidden: hiddenNotice(current) }), ...(questionsNotice(current) && { leftOut: questionsNotice(current) }), ...fields }
}

/** Answer a matched request: a reply, with the card it shows (or none). */
export async function startIntent(found, ctx) {
  const p = found?.params ?? {}
  const now = ctx.now ? ctx.now() : new Date()
  if (ctx.typed === false && !ctx.confirmed && writesAtOnce(found)) return outsideConfirm(found)
  try {
    switch (found.intent) {
      case 'vote.start': {
        const input = { shareId: ctx.shareId, ...(p.seconds && { seconds: p.seconds }) }
        try {
          await ctx.call('votes.start', input)
        } catch (error) {
          if (codeOf(error) !== 'vote_in_progress') throw error
          return {
            reply: 'A vote is already running on this slate.',
            card: { kind: 'confirm', intent: 'vote.start', tone: 'danger', title: 'Start a new vote?', words: 'The vote running now ends, and everyone\'s dots on it go.', confirmLabel: 'Start a new vote',
              action: { actionId: 'votes.start', input: { ...input, replace: true } }, done: 'Started a new vote.', next: voteCard({ status: 'open', minutes: minutesOf(p.seconds) ?? 5, timerMinutes: minutesOf(p.seconds) }) },
          }
        }
        const minutes = minutesOf(p.seconds)
        return { reply: `Started a dot vote${minutes ? ` with a ${minutes}-minute timer` : ''}. Everyone here has 3 dots.`, card: voteCard({ status: 'open', minutes: minutes ?? 5, timerMinutes: minutes }) }
      }
      case 'timer.set': {
        if (p.action === 'start' && !p.seconds) return { reply: 'How long should the timer run?', card: voteCard({ status: 'unknown' }) }
        await ctx.call('timer.set', { shareId: ctx.shareId, action: p.action, ...(p.seconds && { seconds: p.seconds }) })
        const said = { start: `Started a ${minutesOf(p.seconds)}-minute timer everyone here sees.`, pause: 'Paused the timer.', resume: 'The timer is running again.', reset: 'Reset the timer.' }[p.action]
        return { reply: said, card: voteCard({ status: 'unknown', timerMinutes: minutesOf(p.seconds) }) }
      }
      case 'vote.reveal':
        await ctx.call('votes.reveal', { shareId: ctx.shareId })
        return { reply: 'Revealed the votes: the dots show on the notes.', card: voteCard({ status: 'revealed' }) }
      case 'vote.summarize': {
        const out = await ctx.call('votes.summarize', { shareId: ctx.shareId })
        return { reply: out?.asked === false ? 'The summary is already on its way to the slate.' : 'Asked Slatebox for a summary of the vote. It lands on the slate as a note.', card: voteCard({ status: 'revealed' }) }
      }
      case 'ideas.start':
        await ctx.call('ideas.start', { shareId: ctx.shareId, ...(p.prompt && { prompt: p.prompt }) })
        return { reply: `Started a private round${p.prompt ? ` on "${p.prompt}"` : ''}. Everyone adds ideas only they see until you reveal them.`, card: roundCard({ status: 'open', prompt: p.prompt }) }
      case 'ideas.reveal':
        await ctx.call('ideas.reveal', { shareId: ctx.shareId })
        return { reply: 'Revealed the ideas as notes on the slate.', card: roundCard({ status: 'revealed' }) }
      case 'ideas.cluster':
        await ctx.call('ideas.cluster', { shareId: ctx.shareId })
        return { reply: 'Asked Slatebox to group the ideas into themes. The grouping comes as a suggestion to keep or discard.', card: roundCard({ status: 'revealed' }) }
      case 'comments.add': {
        const picks = notePicks(ctx.slate?.nodes)
        const named = p.noteWords ? findNote(ctx.slate?.nodes, p.noteWords) : null
        const selected = named?.options?.id ?? (p.noteWords ? null : ctx.selection?.noteId ?? null)
        const reply = selected ? 'Check the comment, then post it.' : p.noteWords ? `Which note? I couldn't find one that says "${p.noteWords}".` : 'Pick the note to comment on, then post it.'
        return { reply, card: { kind: 'comment', noteId: selected, notes: picks.slice(0, 40), text: p.text } }
      }
      case 'comments.list':
        return await commentsCard(ctx)
      case 'comments.remove': {
        const list = await commentsCard(ctx)
        if (!list.card) return list
        const inNote = p.noteWords ? findNote(ctx.slate?.nodes, p.noteWords)?.options?.id ?? null : null
        const all = list.card.notes.flatMap((n) => (p.noteWords && n.noteId !== inNote ? [] : n.comments))
        const found = all.filter((c) => (p.whose === 'me' ? c.yours : !p.whose || namesAuthor(p.whose, c.author)))
        if (found.length === 1 && mayGo(found[0])) return removeQuestion(ctx, found[0])
        // the list doesn't say which comments are the agent's own, so a comment under its name gets a sentence true either way
        if (found.length === 1 && found[0].author === 'Slatebox agent') return { reply: 'If that is the Slatebox agent\'s own reply, whoever may edit this slate can delete it in the note\'s comments.', card: null }
        if (found.length === 1) return { reply: 'Only its author can remove that comment, or someone who holds "Remove comments" in this slate\'s team.', card: null }
        return { reply: found.length ? 'Which one? Press Remove beside it.' : 'I couldn\'t find that comment. These are the comments on this slate.', card: list.card }
      }
      case 'comments.resolve': {
        const listed = await ctx.call('comments.list', { shareId: ctx.shareId })
        const open = (listed?.comments ?? []).filter((c) => !c.resolved)
        let notes = [...new Set(open.map((c) => c.noteId))]
        if (p.noteWords) {
          const note = findNote(ctx.slate?.nodes, p.noteWords)
          notes = note ? notes.filter((id) => id === note.options.id) : []
        }
        if (!notes.length) return { reply: 'There are no open comments to resolve.', card: null }
        for (const noteId of notes) await ctx.call('comments.resolve', { shareId: ctx.shareId, noteId, resolved: true })
        const count = open.filter((c) => notes.includes(c.noteId)).length
        return { reply: `Resolved ${plural(count, 'comment')} on ${plural(notes.length, 'note')}.`, card: { kind: 'comments-resolved', notes } }
      }
      case 'versions.list': {
        const NONE = { reply: 'There are no board changes to show on this slate.', card: null }
        let out = null
        try { out = await ctx.call('versions.list', { shareId: ctx.shareId, limit: 10 }) } catch (error) {
          if (!p.changes || !['forbidden', 'workshop_slate'].includes(error?.error ?? error?.code)) throw error
          return NONE
        }
        const versions = versionsIn(out)
        // a slate with boards says who changed what on them; its versions, if any, are asked for by name
        if (out?.changes && (p.changes || !versions.length)) {
          if (!out.changes.length) return { reply: `No changes to show yet. ${keptSince(out.changesSince)}`, card: null }
          return { reply: ['The latest changes, newest first:', ...out.changes.map((one) => `- ${one.text}, ${versionWords({ created: one.at }, now)}`)].join('\n'), card: null }
        }
        if (p.changes) return NONE
        if (!versions.length) return { reply: `This slate has no earlier versions yet. ${keepsVersionsHere()
          ? 'Slatebox saves versions while a slate is worked on, for three days. In a class, the teacher sees them.'
          : 'A version is kept when you undo or redo, and when all or most of the notes are removed at once, for three days.'}`, card: null }
        return { reply: 'Pick a version to restore. You are asked before anything changes.', card: { kind: 'versions', versions: versions.map((v) => ({ ...v, words: versionWords(v, now) })) } }
      }
      case 'versions.restore': {
        const out = await ctx.call('versions.list', { shareId: ctx.shareId, limit: 50 })
        const versions = versionsIn(out)
        const yesterday = startOfDay(now) - DAY
        const pick = p.which === 'yesterday'
          ? versions.find((v) => { const t = startOfDay(new Date(v.created)); return t === yesterday })
          : p.which === 'today' ? versions.find((v) => startOfDay(new Date(v.created)) === startOfDay(now)) : versions[0]
        if (!pick) {
          if (!versions.length) return { reply: 'This slate has no earlier versions yet.', card: null }
          return { reply: `There is no version from ${p.which === 'yesterday' ? 'yesterday' : 'then'}. Pick one of these.`, card: { kind: 'versions', versions: versions.slice(0, 10).map((v) => ({ ...v, words: versionWords(v, now) })) } }
        }
        return { reply: 'Restoring replaces what is on the slate now. Confirm to go ahead.', card: restoreConfirm(ctx, pick, now) }
      }
      case 'slate.copy': {
        const out = await ctx.call('slates.copy', { shareId: ctx.shareId, ...(p.name && { name: p.name }) })
        return { reply: 'Made a private copy of this slate.', card: { kind: 'link', label: 'Open the copy', href: `/canvas/${out.shareId}` } }
      }
      case 'slate.delete':
        return { reply: 'Deleting moves the slate to the trash. Confirm to go ahead.', card: deleteConfirm(ctx) }
      case 'trash.restore': {
        const out = await ctx.call('trash.list', {})
        const slates = out?.slates ?? []
        if (!slates.length) return { reply: 'Your trash is empty.', card: null }
        const named = p.name ? closest(slates, p.name, (s) => s.name || '') : null
        if (named) {
          await ctx.call('trash.restore', { shareId: named.shareId })
          return { reply: `Restored "${named.name}" from the trash.`, card: { kind: 'link', label: 'Open it', href: `/canvas/${named.shareId}` } }
        }
        return { reply: 'Pick the slate to bring back from the trash.', card: { kind: 'trash', slates: slates.slice(0, 20).map((s) => ({ shareId: s.shareId, name: s.name || 'Untitled slate', purgeAt: s.purgeAt })) } }
      }
      case 'project.move': {
        const out = await ctx.call('projects.list', {})
        const projects = (out?.projects ?? []).filter((x) => ['owner', 'manager', 'editor', undefined].includes(x.role)).map((x) => ({ projectId: x.projectId, name: x.name, kind: x.kind }))
        if (!projects.length) return { reply: 'You have no projects to move it into yet. Make one from your dashboard.', card: null }
        const named = p.projectWords ? closest(projects, p.projectWords, (x) => x.name || '') : null
        return {
          reply: named ? `Move this slate into ${named.name}? Everyone in it can open the slate at their role there.` : p.projectWords ? `There is no project called "${p.projectWords}". Pick one.` : 'Pick the project to move this slate into.',
          card: { kind: 'project-picker', projects: projects.slice(0, 30), selected: named?.projectId ?? null },
        }
      }
      case 'cards.sync': {
        const status = await ctx.call('linear.status', {}).catch(() => null)
        if (!status?.connected) return { reply: 'Connect Linear first. Then say "sync with Linear" again.', card: connectCard('linear', 'Linear') }
        // An outward write: what it would change first (dryRun saves nothing), then the person's Confirm syncs.
        if (!ctx.confirmed) {
          const plan = await ctx.call('cards.sync', { shareId: ctx.shareId, dryRun: true })
          const pushed = plan?.pushed ?? 0, pulled = plan?.pulled ?? 0, conflicts = plan?.conflicts ?? 0
          if (!pushed && !pulled && !conflicts) return { reply: 'This board and Linear already match. Nothing to sync.', card: null }
          return {
            reply: 'Syncing changes issues in Linear. Confirm to go ahead.',
            card: { kind: 'confirm', intent: 'cards.sync', tone: 'neutral', title: 'Sync with Linear?',
              words: `${plural(pushed, 'issue')} change${pushed === 1 ? 's' : ''} status in Linear and ${plural(pulled, 'card')} move${pulled === 1 ? 's' : ''} here${conflicts ? `; ${plural(conflicts, 'conflict')} (both moved: the later change wins)` : ''}.`,
              confirmLabel: 'Sync', rerun: { intent: 'cards.sync', params: {} } },
          }
        }
        const out = await ctx.call('cards.sync', { shareId: ctx.shareId })
        return { reply: `Synced with Linear: ${plural(out.pushed ?? 0, 'card')} moved its issue, ${plural(out.pulled ?? 0, 'issue')} moved its card${out.conflicts ? `, ${plural(out.conflicts, 'conflict')} (the later change won)` : ''}.`, card: null }
      }
      case 'cards.bind': {
        const status = await ctx.call('linear.status', {}).catch(() => null)
        if (!status?.connected) return { reply: 'Connect Linear first. Then bind your cards.', card: connectCard('linear', 'Linear') }
        return { reply: 'Name the card and the Linear issue, or make a new issue from the card.', card: { kind: 'linear-bind', card: p.card ?? '', issue: p.issue ?? '', team: '', create: !p.issue && Boolean(p.card) } }
      }
      case 'signoff':
        return { reply: 'Signing off records that you reviewed this version. Only your click signs it.', card: await signOffCard(ctx) }
      case 'evidence.training':
        return await trainingEvidenceCard(ctx, p)
      case 'evidence.send': {
        const latest = await latestSignOff(ctx)
        if (!latest) return { reply: 'Sign off this slate first: a compliance tool takes a signed-off version.', card: await signOffCard(ctx, { then: { intent: 'evidence.send', destination: p.destination } }) }
        return await evidenceCard(ctx, latest, p.destination)
      }
      case 'settings': {
        const previous = Object.fromEntries(Object.keys(p.changes).map((key) => [key, settingNow(ctx.slate?.options, key)]))
        return await saveSettings(ctx, p.changes, previous)
      }
      case 'undo': {
        const out = ctx.local?.undo?.()
        return { reply: out === false ? 'There is nothing of yours to undo.' : 'Undid your last change.', card: { kind: 'undo-redo', last: 'undo' } }
      }
      case 'redo': {
        const out = ctx.local?.redo?.()
        return { reply: out === false ? 'There is nothing to redo.' : 'Redid it.', card: { kind: 'undo-redo', last: 'redo' } }
      }
      case 'recipes.pauseMine': {
        await ctx.call('recipes.pauseMine', { paused: p.paused })
        return { reply: p.paused ? 'Paused every recipe that runs for you. Nothing runs until you resume them.' : 'Your recipes run again.', card: await recipeStatus(ctx) }
      }
      case 'recipes.run': {
        // its name, fuzzily, here or among the recipes that keep this slate from another project (never a guess: it runs at once)
        const recipes = await recipesForSlate(ctx)
        const named = closestRecipe(recipes, p.name)
        if (!named) return { reply: recipes.length ? `There is no recipe called "${p.name}" ${recipesWhere(recipes)}. Pick one.` : 'This slate\'s project has no recipes yet. Say "make a recipe" to set one up.', card: recipes.length ? await recipeStatus(ctx, {}, recipes) : null }
        await ctx.call('recipes.run', { instanceId: named.instanceId, reason: 'Asked in Ask Slatebox' })
        return { reply: `Running "${named.name}" now. Its changes come as suggestions to keep.`, card: await recipeStatus(ctx, { running: named.instanceId }, recipes) }
      }
      case 'recipes.pullRequestsWaiting': {
        if (!ctx.slate?.projectId) return { reply: 'Open a slate in a project with recipes, then ask again.', card: null }
        const waiting = pullRequestsWaiting(await recipesInProject(ctx))
        if (!waiting.length) return { reply: 'Nothing to merge. No pull request from Slatebox is waiting for you in this project.', card: null }
        const [first] = waiting
        const reply = waiting.length === 1
          ? lookText(first.pullRequest) ? `Yes: pull request #${first.pullRequest.number} in ${first.pullRequest.repo} is waiting for you. ${lookText(first.pullRequest)}` : `Yes: pull request #${first.pullRequest.number} in ${first.pullRequest.repo} is waiting for you. Review and merge it on GitHub.`
          : `Yes: ${waiting.length} pull requests are waiting for you. Review and merge them on GitHub.`
        return { reply, card: { kind: 'repo-sync', mode: 'waiting', instanceId: null, name: null, recipes: [], waiting } }
      }
      case 'recipes.repoSync':
      case 'recipes.repoSyncOff':
      case 'recipes.repoSyncStatus': {
        const mode = found.intent === 'recipes.repoSync' ? 'form' : found.intent === 'recipes.repoSyncOff' ? 'off' : 'status'
        // what it says (status) and stopping it (a confirm first) name the recipe that keeps this slate when the words name none here
        const { recipes, named, guessed } = await recipeNamed(ctx, p.name, { here: p.here === true, keeper: mode === 'form' ? 'form' : 'any' })
        if (!recipes.length) return { reply: ctx.slate?.projectId ? 'This slate\'s project has no recipes yet. Say "make a recipe" to set one up.' : 'Open a slate in a project with recipes, then ask again.', card: null }
        const card = await repoSyncCard(ctx, mode, named, recipes, { repo: p.repo ?? null, folder: p.folder ?? null })
        if (!named) return { reply: p.name ? `There is no recipe called "${p.name}" ${recipesWhere(recipes)}. Pick one.` : 'Which recipe? Pick one.', card }
        const lead = guessed ? `No recipe here is called "${p.name}", so here is the one that keeps this slate. ` : ''
        // a recipe that keeps this slate in step with a file (Diagrams as code) without Sync to GitHub on
        const keptInFile = !card.view?.on && card.synced
        if (mode === 'off') {
          if (keptInFile) return { reply: `${lead}"${named.name}" keeps this slate in step with ${syncedWhere(card.synced)}. It stops when you pause or delete the recipe in its project's Recipes tab.`, card: { ...card, mode: 'status' } }
          if (!card.view?.on) return { reply: `${lead}"${named.name}" is not synced to a repository.`, card: { ...card, mode: 'status' } }
          return { reply: `${lead}Stop syncing "${named.name}" to ${repoSyncWhere(card.view)}? The files already in the repository stay.`, card }
        }
        if (mode === 'status') {
          if (card.view?.on) return { reply: `${lead}"${named.name}" syncs to ${repoSyncWhere(card.view)}.`, card }
          if (keptInFile) return { reply: `${lead}"${named.name}" keeps this slate in step with ${syncedWhere(card.synced)}.`, card }
          return { reply: `${lead}"${named.name}" is not synced to a repository. Say "sync ${named.name} to our repo" to set it up.`, card }
        }
        return { reply: `Sync "${named.name}" to a GitHub repository? Check where it goes, then press Turn on sync.`, card }
      }
      case 'recipes.saveToRepo': {
        // "save this slate to the repo now": the recipe that syncs this slate
        if (!p.name && ctx.shareId) {
          const synced = (await ctx.call('recipes.syncedOn', { shareId: ctx.shareId }).catch(() => null))?.synced ?? []
          const row = synced.find((s) => s.canSave !== false)
          if (row) {
            await ctx.call('recipes.saveNow', { instanceId: row.instanceId, shareId: ctx.shareId })
            return { reply: `Saving this slate to ${row.repo || 'its repository'} now. It shows in the recipe's Runs.`, card: await recipeStatus(ctx) }
          }
        }
        const { recipes, named } = await recipeNamed(ctx, p.name)
        if (!named) return { reply: recipes.length ? (p.name ? `There is no recipe called "${p.name}" ${recipesWhere(recipes)}. Pick one.` : 'Which recipe? Say its name.') : 'This slate\'s project has no recipes yet.', card: recipes.length ? await recipeStatus(ctx, {}, recipes) : null }
        await ctx.call('recipes.saveNow', { instanceId: named.instanceId })
        return { reply: `Saving "${named.name}" to its repository now. It shows in its Runs.`, card: await recipeStatus(ctx, {}, recipes) }
      }
      case 'recipes.list': {
        const card = await recipeStatus(ctx)
        return { reply: card.paused ? `Your recipes are paused (${plural(card.count, 'recipe')}).` : `${plural(card.count, 'recipe')} ${card.count === 1 ? 'runs' : 'run'} for you.`, card }
      }
      case 'library.submit':
        // an infographic is public at once, any other slate waits for an administrator (the library's own rule)
        if ([1, 2].includes(ctx.slate?.options?.infographic?.v)) return { reply: 'Publish this infographic to the shared library? It is public as soon as you publish it: anyone can find, use and change it (CC BY 4.0).', card: { kind: 'publish', title: ctx.slate?.name || '', summary: '', audience: 'everyone', withPresentation: false, atOnce: true } }
        return { reply: 'Send this slate for review to the shared library? Once approved anyone can find, use and change it (CC BY 4.0).', card: { kind: 'publish', title: ctx.slate?.name || '', summary: '', audience: 'everyone', withPresentation: false } }
      case 'brand.apply': {
        const out = await ctx.call('brand.apply', { shareId: ctx.shareId, mode: 'preview' })
        if (!out?.operations?.length) return { reply: out?.reason || 'This slate already wears your brand kit.', card: null }
        return { reply: 'Here is your brand kit on this slate. Keep it, or discard it to leave the slate as it is.', card: { kind: 'brand-preview', operations: out.operations, summary: out.summary, revision: out.revision } }
      }
      case 'infographic.fact':
        return await startFact(p, ctx)
      case 'infographic.relayout':
        return await startRelayout(ctx)
      default:
        return { reply: 'That is not something I can do here yet.', card: null }
    }
  } catch (error) {
    if (codeOf(error) === 'linear_not_connected') return { reply: 'Connect Linear again first.', card: connectCard('linear', 'Linear') }
    return failure(error)
  }
}

const mayGo = (comment) => Boolean(comment?.yours || comment?.removable)

/** The question before a comment goes: nothing is removed until Confirm. */
function removeQuestion(ctx, comment) {
  const own = comment?.yours !== false
  const { title, message } = own ? { title: 'Remove your comment?', message: 'It is removed for everyone. This cannot be undone.' } : removalWords(comment.author)
  return { reply: 'Removing a comment cannot be undone. Confirm to go ahead.', card: { kind: 'confirm', intent: 'comments.remove', tone: 'danger', title, words: message, confirmLabel: 'Remove',
    action: { actionId: 'comments.remove', input: { shareId: ctx.shareId, commentId: comment.commentId } }, done: own ? 'Removed your comment.' : 'Removed the comment.' } }
}

async function commentsCard(ctx) {
  const listed = await ctx.call('comments.list', { shareId: ctx.shareId })
  const comments = listed?.comments ?? []
  if (!comments.length) return { reply: 'There are no comments on this slate.', card: null }
  // whether they hold "Remove comments" in the slate's team (the page asks the server); it is asked again at the removal
  const others = comments.some((c) => !c.yours) && await Promise.resolve(ctx.removesOthers?.()).then((yes) => yes === true, () => false)
  const byNote = new Map()
  const names = new Map(notePicks(ctx.slate?.nodes).map((n) => [n.id, n.text]))
  for (const c of comments) {
    if (!byNote.has(c.noteId)) byNote.set(c.noteId, { noteId: c.noteId, noteText: c.noteGone ? c.noteWords || 'A note' : names.get(c.noteId) ?? 'A note', ...(c.noteGone && { gone: true }), comments: [] })
    byNote.get(c.noteId).comments.push({ commentId: c.commentId, author: c.author, text: c.text, yours: Boolean(c.yours), ...((others || c.removable) && !c.yours && { removable: true }), resolved: Boolean(c.resolved) })
  }
  const open = comments.filter((c) => !c.resolved).length
  return { reply: `${plural(comments.length, 'comment')} on this slate, ${open} open.`, card: { kind: 'comments', notes: [...byNote.values()] } }
}

/**
 * "Send our security training evidence to Sprinto": the Send card, with the first control the tool lists that matches
 * a suggested one filled in. Nothing is made or signed before the click: the person's Send makes the team's training
 * report (learn.evidence.training, signed by them) and sends it (learn.evidence.send). "Send the tabletop after-action
 * report to Drata": the newest after-action report the person may read (their teams' and their own), as it was signed.
 */
async function trainingEvidenceCard(ctx, p) {
  let report = null
  try {
    if (p.kind === 'exercise') {
      report = (await ctx.call('learn.evidence.list', { kind: 'exercise' }))?.reports?.[0]
      if (!report) return { reply: 'There is no after-action report to send yet. End the exercise, then sign off its report with the findings and action items.', card: null }
    }
  } catch (error) { return failure(error) }
  const out = await evidenceCard(ctx, { attestationId: report?.reportId ?? null }, p.destination)
  if (out.card?.kind !== 'evidence') return out
  const kind = report ? 'exercise' : 'training'
  let target = ''
  let controls = (report?.suggestedControls || []).map((c) => `${c.framework} ${c.code}`)
  const found = await ctx.call('learn.evidence.controls', { ...(report ? { reportId: report.reportId } : { kind }), ...(out.card.destination && { destination: out.card.destination }) }).catch(() => null)
  if (out.card.destination) target = found?.targets?.[0]?.id || ''
  if (!controls.length) controls = (found?.suggestedControls || []).map((c) => `${c.framework} ${c.code}`)
  const toControl = target ? ', to the control your tool lists for it' : ''
  if (!report) {
    return {
      reply: `Your team's security training evidence for the last 12 months goes as its PDF report${toControl}. Your click on Send makes the report, signs it as you and sends it. Nothing is made or sent before that.`,
      card: { ...out.card, attestationId: null, target, report: { make: 'training', kind, title: 'Your team\'s security training', line: 'the last 12 months', controls } },
    }
  }
  const s = report.summary || {}
  const line = `${plural(s.participants ?? 0, 'person', 'people')} took part, ${plural(s.findings ?? 0, 'finding')}, ${plural(s.actionItems ?? 0, 'action item')}`
  return {
    reply: `The after-action report for ${report.title} was signed off by ${report.signedBy || 'its facilitator'} (${line}). It goes as its PDF report${toControl}. Only your click sends it.`,
    card: { ...out.card, target, report: { reportId: report.reportId, kind, title: report.title, line, controls } },
  }
}

async function evidenceCard(ctx, latest, destination) {
  const out = await ctx.call('evidence.destinations', {})
  const destinations = (out?.destinations ?? []).map((d) => ({ id: d.id, name: d.name, connected: Boolean(d.connected) }))
  if (!out?.enabled || !destinations.length) return { reply: 'This server does not send evidence to compliance tools.', card: null }
  const picked = destination ? destinations.find((d) => d.id === destination || d.name.toLowerCase() === destination) : null
  if (destination && !picked) return { reply: `This server cannot send to ${destination}. Pick one of these.`, card: { kind: 'evidence', attestationId: latest.attestationId, destinations, destination: null, target: '' } }
  if (picked && !picked.connected) return { reply: `Connect ${picked.name} first. Then say "send to ${picked.name}" again.`, card: connectCard(picked.id, picked.name) }
  return { reply: `The version you signed off ${latest.reviewedAt ? 'on ' + new Date(latest.reviewedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : ''} goes as its PDF report. Only your click sends it.`.replace(/ {2,}/g, ' '),
    card: { kind: 'evidence', attestationId: latest.attestationId, destinations, destination: picked?.id ?? null, target: '' } }
}

/**
 * A card an agent left for this person (pendingCards.list) as the chat card they act on: a sign-off, or a send
 * to a compliance tool. The person's own press runs slates.attest or evidence.send; Not now sets it aside.
 */
export async function cardForPending(pending, ctx) {
  const by = pending.by || 'An agent'
  try {
    if (pending.kind === 'signoff') return { reply: `${by} asked you to sign off this slate.`, card: await signOffCard(ctx, { note: pending.fields?.note || '', by, pendingId: pending.cardId }) }
    if (pending.kind === 'evidence') {
      const latest = await latestSignOff(ctx)
      if (!latest) return { reply: `${by} asked you to send this slate to a compliance tool. Sign it off first.`, card: await signOffCard(ctx, { by, pendingId: pending.cardId, then: { intent: 'evidence.send', destination: pending.fields?.destination ?? null } }) }
      const out = await evidenceCard(ctx, latest, pending.fields?.destination ?? null)
      return { reply: `${by} asked you to send this slate to a compliance tool. ${out.reply}`, card: out.card?.kind === 'evidence' ? { ...out.card, target: pending.fields?.target || '', by, pendingId: pending.cardId } : out.card }
    }
  } catch (error) { return failure(error) }
  return { reply: null, card: null }
}

/** A press on a card: what it did, and the card it leaves (or none). Cancel and Discard call nothing. */
export async function pressCard(card, press, ctx) {
  const { button, values = {} } = press || {}
  try {
    switch (card?.kind) {
      case 'confirm': {
        if (button !== 'confirm') return { reply: 'Nothing changed.', card: null, closed: true }
        // A request held for the click (words not typed, a sync to Linear): run now, as said, confirmed.
        if (card.rerun) {
          if (!RERUN_ON_CONFIRM.has(card.rerun.intent)) return { reply: 'That is not something I can do here.', card: null, closed: true }
          const out = await startIntent({ intent: card.rerun.intent, params: card.rerun.params ?? {} }, { ...ctx, typed: true, confirmed: true })
          return { ...out, closed: true }
        }
        // Only the destructive actions this file asks about (a stored card names nothing else).
        if (!CONFIRM_ACTIONS.has(card.action?.actionId) || card.action?.input?.shareId !== ctx.shareId) return { reply: 'That is not something I can do here.', card: null, closed: true }
        const out = await ctx.call(card.action.actionId, card.action.input)
        if (card.after === 'deleted') ctx.local?.leaveSlate?.()
        const said = (out?.warnings ?? []).filter((one) => one === LEFT_OUT || one === REPLACED)
        return { reply: [card.done, ...said].join(' '), card: card.next ?? null, closed: true }
      }
      case 'vote-timer': {
        if (button === 'start') {
          const seconds = values.minutes ? Math.round(Number(values.minutes) * 60) : null
          return await startIntent({ intent: 'vote.start', params: { seconds } }, ctx)
        }
        if (button === 'timer') return await startIntent({ intent: 'timer.set', params: { action: 'start', seconds: Math.round(Number(values.minutes || card.minutes || 5) * 60) } }, ctx)
        if (button === 'reveal') return await startIntent({ intent: 'vote.reveal', params: {} }, ctx)
        if (button === 'summarize') return await startIntent({ intent: 'vote.summarize', params: {} }, ctx)
        break
      }
      case 'private-round': {
        if (button === 'start') return await startIntent({ intent: 'ideas.start', params: { prompt: values.prompt || card.prompt || null } }, ctx)
        if (button === 'reveal') return await startIntent({ intent: 'ideas.reveal', params: {} }, ctx)
        if (button === 'cluster') return await startIntent({ intent: 'ideas.cluster', params: {} }, ctx)
        break
      }
      case 'comment': {
        if (button !== 'post') return { reply: 'Not posted.', card: null, closed: true }
        const noteId = values.noteId ?? card.noteId
        const text = String(values.text ?? card.text ?? '').trim()
        if (!noteId) return { reply: 'Pick a note first.', card }
        if (!text) return { reply: 'Write the comment first.', card }
        await ctx.call('comments.add', { shareId: ctx.shareId, noteId, text })
        return { reply: 'Posted your comment.', card: null, closed: true }
      }
      case 'comments': {
        if (button === 'resolve') {
          await ctx.call('comments.resolve', { shareId: ctx.shareId, noteId: values.noteId, resolved: true })
          return { reply: 'Resolved the comments on that note.', card: { ...card, notes: card.notes.map((n) => (n.noteId === values.noteId ? { ...n, comments: n.comments.map((c) => ({ ...c, resolved: true })) } : n)) } }
        }
        if (button === 'remove') {
          const comment = card.notes.flatMap((n) => n.comments).find((c) => c.commentId === values.commentId)
          return removeQuestion(ctx, comment ?? { commentId: values.commentId })
        }
        break
      }
      case 'versions': {
        if (button !== 'pick') break
        const version = card.versions.find((v) => v.versionId === values.versionId)
        if (!version) return { reply: 'Pick a version from the list.', card }
        return { reply: 'Restoring replaces what is on the slate now. Confirm to go ahead.', card: restoreConfirm(ctx, version, ctx.now ? ctx.now() : new Date()) }
      }
      case 'trash': {
        if (button !== 'restore') break
        const slate = card.slates.find((s) => s.shareId === values.shareId)
        await ctx.call('trash.restore', { shareId: values.shareId })
        return { reply: `Restored "${slate?.name ?? 'the slate'}" from the trash.`, card: { kind: 'link', label: 'Open it', href: `/canvas/${values.shareId}` }, closed: true }
      }
      case 'project-picker': {
        if (button !== 'move') return { reply: 'Not moved.', card: null, closed: true }
        const projectId = values.projectId ?? card.selected
        if (!projectId) return { reply: 'Pick a project first.', card }
        const name = card.projects.find((x) => x.projectId === projectId)?.name ?? 'the project'
        await ctx.call('projects.moveSlate', { shareId: ctx.shareId, projectId })
        return { reply: `Moved this slate into ${name}.`, card: null, closed: true }
      }
      case 'linear-bind': {
        if (button !== 'bind') return { reply: 'Not bound.', card: null, closed: true }
        const input = { shareId: ctx.shareId, card: values.card || card.card, vendor: 'linear',
          ...(values.create ?? card.create ? { create: true, title: values.card || card.card, ...((values.team || card.team) && { team: values.team || card.team }) } : { issue: values.issue || card.issue }) }
        if (!input.card) return { reply: 'Name the card first.', card }
        if (!input.create && !input.issue) return { reply: 'Name the Linear issue (ENG-212 or its link), or make a new one.', card }
        let out
        try {
          out = await ctx.call('cards.bind', input)
        } catch (error) {
          const words = codeOf(error) === 'card_changed' && (error.details?.details?.words ?? error.details?.words)
          if (!words) throw error
          return { ...failure(error), card: { ...card, ...values, card: words } }
        }
        const issue = out?.card?.identifier || input.issue
        return { reply: out?.card?.draft ? 'The new issue waits as a draft for a person to make it.' : `Bound the card to ${issue || 'a new Linear issue'}. Moving the card now moves the issue.`, card: null, closed: true }
      }
      case 'connect':
        return { reply: null, card, open: card.url }
      case 'sign-off': {
        if (button !== 'signoff') {
          if (card.pendingId) await ctx.call('pendingCards.resolve', { cardId: card.pendingId, outcome: 'dismissed' }).catch(() => null)
          return { reply: 'Not signed off.', card: null, closed: true }
        }
        const note = String(values.note ?? card.note ?? '').trim()
        if (!note) return { reply: 'Say what you reviewed, in a few words.', card }
        let out
        try {
          out = await ctx.call('slates.attest', { shareId: ctx.shareId, note, ...(card.statement && values.noChanges === true && { noChanges: true }), ...(card.leftOut && { withoutQuestions: true }) })
        } catch (error) {
          // The questions came onto the slate after this card did: it says so now, and the next press signs.
          if (codeOf(error) !== 'questions_left_out') throw error
          return { reply: `${QUESTIONS_LEFT_OUT} Press Sign off again if that's right.`, card: { ...card, note, leftOut: QUESTIONS_LEFT_OUT } }
        }
        if (card.pendingId) await ctx.call('pendingCards.resolve', { cardId: card.pendingId, outcome: 'done' }).catch(() => null)
        const unconfirmed = unconfirmedNotice(out?.attestation)
        const signed = { reply: `Signed off. Anyone with the link can check it.${unconfirmed ? ` ${unconfirmed}` : ''}`, card: out?.attestation?.verifyUrl ? { kind: 'link', label: 'See the sign-off', href: out.attestation.verifyUrl } : null, closed: true }
        if (card.then?.intent === 'evidence.send') {
          const next = await evidenceCard(ctx, out.attestation, card.then.destination)
          return { reply: `${signed.reply} ${next.reply}`, card: next.card, closed: true }
        }
        return signed
      }
      case 'evidence': {
        if (button !== 'send') {
          if (card.pendingId) await ctx.call('pendingCards.resolve', { cardId: card.pendingId, outcome: 'dismissed' }).catch(() => null)
          return { reply: 'Not sent.', card: null, closed: true }
        }
        const destination = values.destination ?? card.destination
        const target = String(values.target ?? card.target ?? '').trim()
        if (!destination) return { reply: 'Pick the compliance tool first.', card }
        const tool = card.destinations.find((d) => d.id === destination)
        if (tool && !tool.connected) return { reply: `Connect ${tool.name} first.`, card: connectCard(tool.id, tool.name) }
        if (!target) return { reply: `Say where it goes in ${tool?.name ?? 'the tool'}: a control's id or its link.`, card }
        // a training report is made (and signed) by this click; a training or after-action report goes through
        // learn.evidence.send, so the activity log keeps its hash (export.training_evidence)
        let { attestationId } = card
        if (card.report?.make === 'training') attestationId = (await ctx.call('learn.evidence.training', {}))?.report?.reportId
        const out = REPORT_ID.test(String(attestationId || ''))
          ? await ctx.call('learn.evidence.send', { reportId: attestationId, destination, target })
          : await ctx.call('evidence.send', { destination, attestationId, target })
        if (card.pendingId) await ctx.call('pendingCards.resolve', { cardId: card.pendingId, outcome: 'done' }).catch(() => null)
        return { reply: `Sent to ${out?.destinationName ?? tool?.name ?? destination}.`, card: out?.url ? { kind: 'link', label: `Open in ${out.destinationName ?? 'the tool'}`, href: out.url } : null, closed: true }
      }
      case 'settings-changed': {
        if (button !== 'undo') break
        const out = await saveSettings(ctx, card.previous, card.changes)
        return { reply: `Put it back. ${out.reply}`, card: null, closed: true }
      }
      case 'undo-redo': {
        if (button === 'undo') return await startIntent({ intent: 'undo', params: {} }, ctx)
        if (button === 'redo') return await startIntent({ intent: 'redo', params: {} }, ctx)
        break
      }
      case 'recipe-status': {
        if (button === 'run') {
          const recipe = card.recipes.find((r) => r.instanceId === values.instanceId)
          await ctx.call('recipes.run', { instanceId: values.instanceId, reason: 'Asked in Ask Slatebox' })
          return { reply: `Running "${recipe?.name ?? 'the recipe'}" now.`, card: { ...card, running: values.instanceId } }
        }
        if (button === 'pause') {
          await ctx.call('recipes.pause', { instanceId: values.instanceId })
          return { reply: 'Paused it.', card: { ...card, recipes: card.recipes.map((r) => (r.instanceId === values.instanceId ? { ...r, state: 'paused' } : r)) } }
        }
        if (button === 'pauseAll' || button === 'resumeAll') {
          const paused = button === 'pauseAll'
          await ctx.call('recipes.pauseMine', { paused })
          return { reply: paused ? 'Paused every recipe that runs for you.' : 'Your recipes run again.', card: { ...card, paused } }
        }
        break
      }
      case 'repo-sync': {
        if (button === 'cancel') return { reply: 'Nothing changed.', card: null, closed: true }
        if (button === 'pick') {
          const recipes = card.recipes ?? []
          const named = recipes.find((r) => r.instanceId === values.instanceId)
          if (!named) return { reply: 'Pick one of these recipes.', card }
          // the file it keeps this slate in step with, read again (never taken from the card)
          const keeps = (await recipesKeepingSlate(ctx)).find((r) => r.instanceId === named.instanceId)
          const picked = { instanceId: named.instanceId, name: named.name, ...(keeps?.synced && { synced: keeps.synced }) }
          return { reply: `"${named.name}": check where it goes.`, card: await repoSyncCard(ctx, card.mode, picked, recipes,{ repo: card.repoSync?.repo ?? null, folder: card.repoSync?.folder ?? null }) }
        }
        if (!card.instanceId) return { reply: 'Pick a recipe first.', card }
        if (button === 'check') {
          const repo = repoTyped(values.repo)
          if (!repo) return { reply: 'Say the repository, like acme/web.', card }
          if (repo === '@read') return { reply: 'Each repository it reads is checked when you turn it on.', card: { ...card, repoSync: { ...card.repoSync, repo } } }
          const check = await ctx.call('recipes.checkRepoSync', { repo, instanceId: card.instanceId, writeMode: values.mode || 'pull_request', ...(values.folder && { folder: values.folder }), ...(values.branch && { branch: values.branch }) })
          return { reply: check?.fix?.words || (check?.canWrite ? `Slatebox can write to ${repo}.` : `Slatebox can't write to ${repo} yet.`), card: { ...card, repoSync: { ...card.repoSync, repo, folder: values.folder || card.repoSync?.folder || null }, check } }
        }
        if (button === 'turnOn') {
          const sync = { on: true, repo: repoTyped(values.repo ?? card.repoSync?.repo), mode: values.mode || card.repoSync?.mode || 'pull_request',
            ...((values.folder ?? card.repoSync?.folder) && { folder: values.folder ?? card.repoSync.folder }), ...((values.branch ?? card.repoSync?.branch) && { branch: values.branch ?? card.repoSync.branch }) }
          if (!sync.repo) return { reply: 'Say the repository first, like acme/web.', card }
          const next = { ...card, repoSync: { ...card.repoSync, ...sync }, confirm: null, problems: [], error: null }
          try {
            // a tick counts only for what it was shown for: the same repository (and, for the default branch, still that way)
            const asked = card.confirm || null
            const samePlace = card.repoSync?.repo === sync.repo
            const out = await ctx.call('recipes.setRepoSync', { instanceId: card.instanceId, repoSync: sync,
              ...(values.confirmPublic === true && asked?.kind === 'public' && samePlace && { confirmPublic: true, ...(asked.said && { confirmSaid: asked.said }) }),
              ...(values.confirmDefaultBranch === true && asked?.kind === 'default_branch' && samePlace && sync.mode === 'default_branch' && { confirmDefaultBranch: true }) })
            const view = out?.repoSync ?? null
            const starts = view?.state === 'waiting' ? 'Its first sync starts once the recipe is on and has made its slates.' : 'Its first sync starts now.'
            return { reply: `"${card.name}" syncs to ${repoSyncWhere(view || sync)}. ${starts}`, card: { ...next, mode: 'status', view } }
          } catch (error) { return repoSyncRefused(error, next) }
        }
        if (button === 'turnOff') {
          const out = await ctx.call('recipes.setRepoSync', { instanceId: card.instanceId, repoSync: { on: false } })
          return { reply: `Stopped syncing "${card.name}". The files already in the repository stay.`, card: { ...card, mode: 'status', view: out?.repoSync ?? { ...(card.view || {}), on: false, state: 'off' } } }
        }
        if (button === 'saveNow') {
          await ctx.call('recipes.saveNow', { instanceId: card.instanceId })
          return { reply: `Saving "${card.name}" to its repository now.`, card }
        }
        break
      }
      case 'publish': {
        if (button !== 'submit') return { reply: 'Not sent.', card: null, closed: true }
        const title = String(values.title ?? card.title ?? '').trim()
        const summary = String(values.summary ?? card.summary ?? '').trim()
        if (!title) return { reply: 'Give it a title first.', card }
        const sent = await ctx.call('library.submit', { kind: 'slate', shareId: ctx.shareId, title, ...(summary && { summary }), withPresentation: Boolean(values.withPresentation ?? card.withPresentation) })
        return { reply: sent?.listing?.words || 'Sent for review. You hear back in the library when it is approved.', card: null, closed: true }
      }
      case 'fact-change':
        return await pressFactCard(card, press, ctx)
      case 'brand-preview': {
        if (button !== 'keep') return { reply: 'Discarded. The slate is as it was.', card: null, closed: true }
        await ctx.call('brand.apply', { shareId: ctx.shareId, mode: 'save', expectedRevision: card.revision })
        return { reply: 'Your brand kit is on this slate now.', card: null, closed: true }
      }
      default:
        break
    }
    return { reply: null, card }
  } catch (error) {
    if (codeOf(error) === 'linear_not_connected') return { reply: 'Connect Linear again first.', card: connectCard('linear', 'Linear') }
    return { ...failure(error), card }
  }
}
