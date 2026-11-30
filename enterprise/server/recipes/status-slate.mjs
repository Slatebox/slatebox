// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// "<recipe> status": a real slate in the project, kept by the runtime, that says what the recipe
// is doing in Slatebox's own words: who it runs for, whether it is on, its last run and the few
// before it, its next run, when it runs (its own triggers) and whether its updates are saved on
// their own or wait as suggestions, the slates it keeps (link notes, grouped by repository),
// changes outside Slatebox waiting for approval, and the last problem. Built as a DesiredSet entry,
// so it is reconciled like any recipe slate (a person may add notes to it; the runtime only ever
// touches its own).
//
// It reads at fit-to-screen on a laptop however much the recipe keeps (owner 2026-11-30: 31 notes
// in one row, each with a line to one hub, read as nothing at all). The runtime lays it out itself
// (layout 'fixed'): on the left a frame about the recipe, a frame of its runs (the latest few, the
// rest counted) and the approvals waiting (the first few, the rest counted); on the right the slates
// it keeps, a frame per repository, the frames and each frame's grid in the columns that fit the
// whole best on a 16:10 screen. Frames group; there are no lines. Every place on the left is a fixed
// slot (a problem, a pause, an approval coming or going moves nothing else), and the right side
// changes only when the slates it keeps change. Each run the recipe's own notes go to their places
// (reconcile.mjs): a note a person moved, edited or locked, and a person's own notes, stay put.
import { APPLY_MODE_WORDS, PAUSE_REASON_WORDS, RUN_STATE_WORDS, SKIP_WORDS, STATE_WORDS, WRITE_WORDS, runsFor, runsWhen } from '../../common/recipes/words.mjs'
import { targetLine } from './permissions.mjs'
import { fitZoom } from './reconcile.mjs'

export const STATUS_ROLE = 'status'
export const STATUS_LIMITS = Object.freeze({ slates: 40, runs: 5, cards: 3, label: 52 })
const when = (at, tz = 'UTC') => (at ? new Date(at).toLocaleString('en-US', { timeZone: tz, dateStyle: 'medium', timeStyle: 'short' }) : null)
const short = (at, tz = 'UTC') => (at ? new Date(at).toLocaleString('en-US', { timeZone: tz, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : null)

// Geometry (slate points). A frame (reconcile.mjs) draws 24 around its members and 52 above them.
const G = Object.freeze({ left: 680, gap: 20, frameGap: 112, panelGap: 104, cell: { width: 300, height: 64 }, cellGap: 16 })
const half = (G.left - G.gap) / 2
// The left side's fixed slots: each note's height, whatever it says (a frame's place never depends on
// what the one above it holds, so short-lived status moves nothing).
const H = Object.freeze({ who: 84, when: 76, mode: 76, last: 100, runs: 28 + (1 + STATUS_LIMITS.runs + 1) * 24, card: 80, more: 56 })
const PLAIN = { backgroundColor: '#ffffff', foregroundColor: '#1f2a44', borderColor: '#c9d2de', fontSize: 18 }
const GOOD = { backgroundColor: '#e7f4ea', foregroundColor: '#123d1d', fontSize: 18 }
const BAD = { backgroundColor: '#fde2e1', foregroundColor: '#5c1a16', fontSize: 18 }
const ASK = { backgroundColor: '#fff4ce', foregroundColor: '#3d3418', fontSize: 16 }
const SLATE = { backgroundColor: '#23aad6', foregroundColor: '#000000', fontSize: 16 }

const TRIGGER_RUN_WORDS = Object.freeze({ schedule: 'on schedule', manual: 'Run now', recipe_event: 'after another recipe', inbound: 'by a webhook', slate_saved: 'after a slate edit' })
const triggerWords = (trigger) => {
  if (!trigger?.kind) return null
  if (trigger.kind === 'vendor') return trigger.event === 'github.push' && trigger.repo ? `push to ${trigger.repo}` : 'on a change'
  return TRIGGER_RUN_WORDS[trigger.kind] || null
}
const changedOf = (run) => (run?.stats?.added || 0) + (run?.stats?.updated || 0) + (run?.stats?.removed || 0)
const notes = (n) => `${n} note${n === 1 ? '' : 's'} changed`

/** "Nov 30, 9:18 PM · Done · 4 notes changed · push to acme/api" */
export function runLine(run, tz = 'UTC') {
  const outcome = RUN_STATE_WORDS[run.state] || run.state
  return [short(run.finishedAt || run.created, tz), outcome, run.state === 'skipped' ? null : notes(changedOf(run)), triggerWords(run.trigger)].filter(Boolean).join(' · ')
}

/**
 * A kept slate's repository and short name, from names like "Modules — acme/api › web" (repository
 * acme/api, "Modules › web"); a name with no repository in it is its own short name.
 */
export function slateGroup(name) {
  const text = String(name || 'Untitled slate')
  const m = text.match(/^(.*?)\s+—\s+([\w.-]+\/[\w.-]+)(?:\s+›\s+(.+))?$/)
  if (!m) return { repo: null, label: text }
  return { repo: m[2], label: m[3] ? `${m[1]} › ${m[3]}` : m[1] }
}

/**
 * A slate's short name as it fits its note (two lines at 16 points): a long path keeps its start
 * ("Modules › ") and its end, the deepest folders, with an ellipsis between.
 */
export function fitLabel(label, max = STATUS_LIMITS.label) {
  const text = String(label).replace(/\s+/g, ' ').trim()
  if (text.length <= max) return text
  const cut = text.indexOf(' › ')
  const head = cut > 0 && cut + 3 < max / 2 ? text.slice(0, cut + 3) : ''
  return `${head}…${text.slice(-(max - head.length - 1)).trimStart()}`
}

/**
 * The status slate's DesiredSet entry.
 *   slates     [{ name, shareId }] the recipe keeps; slateCount all of them (more are counted)
 *   cards      waiting approvals [{ kind, target }]; cardCount all of them (more are counted)
 *   runs       its latest runs, newest first (lastRun included); runCount all of them
 *   origin     the app's address, for links
 */
export function statusDesired({ instance, manifest, ownerFirstName = null, lastRun = null, runs = null, runCount = null, slates = [], slateCount = null, cards = [], cardCount = null, origin = '', tz = 'UTC' }) {
  const node = (key, text, width, height, colors, extra = {}) => ({ key, text, size: { width, height }, colors, ...extra })
  const nodes = []
  const frames = []
  const put = (n, x, y) => nodes.push({ ...n, at: { x, y } })

  // Left, top to bottom: about, runs, approvals. Each frame starts where the one above ends at its
  // fullest, so what one holds never moves the next.
  let y = 0
  const section = (frame, text, rows, slotHeight) => {
    const members = []
    let rowY = y
    for (const row of rows) {
      let x = 0
      for (const n of row) {
        put(n, x, rowY)
        members.push(n.key)
        x += n.size.width + G.gap
      }
      rowY += Math.max(...row.map((n) => n.size.height)) + G.gap
    }
    if (members.length) frames.push({ key: frame, text, members })
    y += slotHeight + G.frameGap
  }
  const rowsHeight = (heights) => heights.reduce((sum, h) => sum + h + G.gap, -G.gap)

  // About: who, when, how its updates land, what is next (or why it is paused)
  const state = STATE_WORDS[instance.state] || instance.state
  const cadence = runsWhen(instance.triggers)
  const paused = instance.state === 'paused' ? PAUSE_REASON_WORDS[instance.pausedReason] || 'Paused: it runs again once it is turned back on.' : null
  const next = paused
    ? node('next', paused, half, H.mode, BAD)
    : node('next', instance.state === 'active' && instance.nextDueAt ? `Next run ${when(instance.nextDueAt, tz)}` : instance.state === 'active' ? 'No run scheduled; it runs on a change or when you click Run now.' : 'No run scheduled while it is off.', half, H.mode, PLAIN)
  section('about', 'About this recipe', [
    [node('who', `${runsFor(manifest.agentName, ownerFirstName)}\n${manifest.label}: ${state}`, G.left, H.who, { backgroundColor: '#1f2a44', foregroundColor: '#ffffff', fontSize: 22 }, { shape: 'roundedrectangle' })],
    [node('when', cadence ? `Runs ${cadence}, and when you click Run now.` : 'Runs when you click Run now.', G.left, H.when, PLAIN)],
    [node('mode', APPLY_MODE_WORDS[instance.applyMode === 'auto' ? 'auto' : 'suggest'], half, H.mode, PLAIN), next],
  ], rowsHeight([H.who, H.when, H.mode]))

  // Runs: the last one (its problem in it), and the latest few in one list (older ones counted)
  const runRows = []
  if (lastRun) {
    const outcome = RUN_STATE_WORDS[lastRun.state] || lastRun.state
    const skip = lastRun.skippedReason ? ` (${SKIP_WORDS[lastRun.skippedReason] || lastRun.skippedReason})` : ''
    const problem = lastRun.error?.code ? `\nProblem: ${lastRun.error.code}` : ''
    runRows.push([node('last', `Last run ${when(lastRun.finishedAt || lastRun.created, tz)}: ${outcome}${skip}\n${notes(changedOf(lastRun))}${problem}`, G.left, H.last, problem || lastRun.state === 'failed' ? BAD : GOOD)])
  } else runRows.push([node('last', 'Not run yet', G.left, H.last, PLAIN)])
  const recent = (runs || []).slice(0, STATUS_LIMITS.runs)
  if (recent.length > 1) {
    const total = Math.max(runCount ?? recent.length, recent.length)
    const lines = ['Recent runs', ...recent.map((r) => runLine(r, tz))]
    if (total > recent.length) lines.push(`and ${total - recent.length} earlier ${total - recent.length === 1 ? 'run' : 'runs'} (listed in the project's Recipes tab)`)
    runRows.push([node('runs', lines.join('\n'), G.left, H.runs, { ...PLAIN, fontSize: 16, textXAlign: 'left' })])
  }
  section('runs', 'Runs', runRows, rowsHeight([H.last, H.runs]))

  // Waiting for approval: the first few, the rest counted (cardCount: all that wait)
  const waiting = Math.max(cardCount ?? cards.length, cards.length)
  const shown = cards.slice(0, STATUS_LIMITS.cards)
  const cardRows = shown.map((card) => [node(`card:${card._id}`, `Waiting for your approval: ${WRITE_WORDS[card.kind] || card.kind}, ${targetLine(card.target)}. Approve or decline it in the project's Recipes tab.`, G.left, H.card, ASK)])
  if (waiting > shown.length) cardRows.push([node('cards-more', `${waiting - shown.length} more waiting in the project's Recipes tab.`, G.left, H.more, ASK)])
  section('waiting', 'Waiting for your approval', cardRows, rowsHeight([...Array(STATUS_LIMITS.cards).fill(H.card), H.more]))
  const leftHeight = y - G.frameGap

  // Right: the slates it keeps, a frame per repository (the ones with none first), the rest counted
  const groups = new Map()
  for (const slate of slates.slice(0, STATUS_LIMITS.slates)) {
    const { repo, label } = slateGroup(slate.name)
    const key = repo || ''
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(node(`slate:${slate.shareId}`, fitLabel(label), G.cell.width, G.cell.height, SLATE, { shape: 'rectangle', ...(origin && { link: `${origin}/canvas/${slate.shareId}` }) }))
  }
  const order = [...groups.keys()].sort((a, b) => Number(Boolean(a)) - Number(Boolean(b)))
  const right = order.map((repo) => ({ key: repo ? `kept:${repo}` : 'kept', text: repo ? `Slates it keeps · ${repo}` : 'Slates it keeps', items: groups.get(repo) }))
  const more = Math.max(slateCount ?? slates.length, slates.length) - Math.min(slates.length, STATUS_LIMITS.slates)
  if (more > 0) {
    if (!right.length) right.push({ key: 'kept', text: 'Slates it keeps', items: [] })
    right[right.length - 1].items.push(node('slates-more', `${more} more ${more === 1 ? 'slate' : 'slates'} it keeps, in this project`, G.cell.width, G.cell.height, { ...PLAIN, fontSize: 16 }))
  }

  // Frames side by side and stacked (the shortest column next), each a grid of `cells` columns:
  // the pair that fits the whole best on 16:10 wins.
  const cellW = G.cell.width + G.cellGap
  const cellH = G.cell.height + G.cellGap
  const frameHeight = (group, cells) => Math.ceil(group.items.length / cells) * cellH - G.cellGap
  const arrange = (cells, columns) => {
    const width = cells * cellW - G.cellGap
    const tops = Array(columns).fill(0)
    const out = []
    for (const group of right) {
      const c = tops.indexOf(Math.min(...tops))
      out.push({ group, x: G.left + G.panelGap + c * (width + G.panelGap), y: tops[c] })
      tops[c] += frameHeight(group, cells) + G.frameGap
    }
    const used = tops.filter((t) => t > 0).length
    return { out, width: used * (width + G.panelGap) - G.panelGap, height: Math.max(0, ...tops) - G.frameGap }
  }
  let best = null
  const most = Math.min(6, Math.max(1, ...right.map((g) => g.items.length)))
  for (let columns = 1; columns <= Math.max(1, Math.min(3, right.length)); columns += 1) {
    for (let cells = 1; cells <= most; cells += 1) {
      const placed = arrange(cells, columns)
      const box = { width: right.length ? G.left + G.panelGap + placed.width + 48 : G.left + 48, height: Math.max(leftHeight, placed.height) + 52 + 24 }
      const zoom = fitZoom(box)
      if (!best || zoom > best.zoom + 1e-9) best = { zoom, cells, placed }
    }
  }
  for (const { group, x, y: top } of best.placed.out) {
    group.items.forEach((n, k) => put(n, x + (k % best.cells) * cellW, top + Math.floor(k / best.cells) * cellH))
    frames.push({ key: group.key, text: group.text, members: group.items.map((n) => n.key) })
  }
  return {
    role: STATUS_ROLE,
    key: '',
    name: `${instance.name} status`.slice(0, 120),
    graph: { nodes, edges: [], frames, layout: 'fixed' },
  }
}
