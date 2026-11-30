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
// (layout 'fixed'): on the left a frame about the recipe and a frame of its runs (the latest few,
// the rest counted), on the right a frame per repository of the slates it keeps, in a grid whose
// columns are the ones that fit the whole best on a 16:10 screen. Frames group; there are no lines.
// Its layoutVersion changes when what it holds changes, and the recipe's own notes then move to
// their new places once (reconcile.mjs); a person's notes stay where they are.
import { APPLY_MODE_WORDS, PAUSE_REASON_WORDS, RUN_STATE_WORDS, SKIP_WORDS, STATE_WORDS, WRITE_WORDS, runsFor, runsWhen } from '../../common/recipes/words.mjs'
import { targetLine } from './permissions.mjs'
import { contentHash, fitZoom } from './reconcile.mjs'

export const STATUS_ROLE = 'status'
export const STATUS_LIMITS = Object.freeze({ slates: 40, runs: 5, cards: 3 })
const when = (at, tz = 'UTC') => (at ? new Date(at).toLocaleString('en-US', { timeZone: tz, dateStyle: 'medium', timeStyle: 'short' }) : null)
const short = (at, tz = 'UTC') => (at ? new Date(at).toLocaleString('en-US', { timeZone: tz, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : null)

// Geometry (slate points). A frame (reconcile.mjs) draws 24 around its members and 52 above them.
const G = Object.freeze({ left: 680, gap: 20, frameGap: 112, panelGap: 104, cell: { width: 300, height: 64 }, cellGap: 16 })
const half = (G.left - G.gap) / 2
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
 * The status slate's DesiredSet entry.
 *   slates   [{ name, shareId }] the recipe keeps
 *   cards    waiting approvals [{ kind, target }]
 *   runs     its latest runs, newest first (lastRun included); runCount all of them
 *   origin   the app's address, for links
 */
export function statusDesired({ instance, manifest, ownerFirstName = null, lastRun = null, runs = null, runCount = null, slates = [], cards = [], origin = '', tz = 'UTC' }) {
  const left = [] // [{ frame, text, rows: [[node...]] }]
  const node = (key, text, width, height, colors, extra = {}) => ({ key, text, size: { width, height }, colors, ...extra })

  // About: who, when, how its updates land, what is next
  const state = STATE_WORDS[instance.state] || instance.state
  const about = [[node('who', `${runsFor(manifest.agentName, ownerFirstName)}\n${manifest.label}: ${state}`, G.left, 84, { backgroundColor: '#1f2a44', foregroundColor: '#ffffff', fontSize: 22 }, { shape: 'roundedrectangle' })]]
  const cadence = runsWhen(instance.triggers)
  about.push([node('when', cadence ? `Runs ${cadence}, and when you click Run now.` : 'Runs when you click Run now.', G.left, 76, PLAIN)])
  const mode = node('mode', APPLY_MODE_WORDS[instance.applyMode === 'auto' ? 'auto' : 'suggest'], half, 76, PLAIN)
  about.push(instance.nextDueAt && instance.state === 'active' ? [mode, node('next', `Next run ${when(instance.nextDueAt, tz)}`, half, 76, PLAIN)] : [{ ...mode, size: { width: G.left, height: 64 } }])
  const paused = instance.state === 'paused' && instance.pausedReason ? PAUSE_REASON_WORDS[instance.pausedReason] || null : null
  if (paused) about.push([node('paused', paused, G.left, 56, BAD)])
  left.push({ frame: 'about', text: 'About this recipe', rows: about })

  // Runs: the last one, its problem, and the few before it (older ones counted, not drawn)
  const runRows = []
  if (lastRun) {
    const outcome = RUN_STATE_WORDS[lastRun.state] || lastRun.state
    const skip = lastRun.skippedReason ? ` (${SKIP_WORDS[lastRun.skippedReason] || lastRun.skippedReason})` : ''
    const last = node('last', `Last run ${when(lastRun.finishedAt || lastRun.created, tz)}: ${outcome}${skip}\n${notes(changedOf(lastRun))}`, lastRun.error ? half : G.left, skip ? 100 : 76, GOOD)
    runRows.push(lastRun.error ? [last, node('problem', `Last problem: ${lastRun.error.code}`, half, last.size.height, BAD)] : [last])
  } else runRows.push([node('last', 'Not run yet', G.left, 64, PLAIN)])
  const recent = (runs || []).slice(0, STATUS_LIMITS.runs)
  if (recent.length > 1) {
    const total = Math.max(runCount ?? recent.length, recent.length)
    const lines = ['Recent runs', ...recent.map((r) => runLine(r, tz))]
    if (total > recent.length) lines.push(`and ${total - recent.length} earlier ${total - recent.length === 1 ? 'run' : 'runs'} (listed in the project's Recipes tab)`)
    runRows.push([node('runs', lines.join('\n'), G.left, 28 + lines.length * 24, { ...PLAIN, fontSize: 16, textXAlign: 'left' })])
  }
  left.push({ frame: 'runs', text: 'Runs', rows: runRows })

  // Waiting for approval: the first few, the rest counted
  if (cards.length) {
    const shown = cards.slice(0, STATUS_LIMITS.cards)
    const rows = shown.map((card) => [node(`card:${card._id}`, `Waiting for your approval: ${WRITE_WORDS[card.kind] || card.kind}, ${targetLine(card.target)}. Approve or decline it in the project's Recipes tab.`, G.left, 80, ASK)])
    if (cards.length > shown.length) rows.push([node('cards-more', `${cards.length - shown.length} more waiting in the project's Recipes tab.`, G.left, 56, ASK)])
    left.push({ frame: 'waiting', text: 'Waiting for your approval', rows })
  }

  // The slates it keeps, a frame per repository (the ones with none first)
  const groups = new Map()
  for (const slate of slates.slice(0, STATUS_LIMITS.slates)) {
    const { repo, label } = slateGroup(slate.name)
    const key = repo || ''
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push({ slate, label })
  }
  const order = [...groups.keys()].sort((a, b) => Number(Boolean(a)) - Number(Boolean(b)))
  const right = order.map((repo) => ({
    frame: repo ? `kept:${repo}` : 'kept',
    text: repo ? `Slates it keeps · ${repo}` : 'Slates it keeps',
    items: groups.get(repo).map(({ slate, label }) => node(`slate:${slate.shareId}`, label.slice(0, 80), G.cell.width, G.cell.height, SLATE, { shape: 'rectangle', ...(origin && { link: `${origin}/canvas/${slate.shareId}` }) })),
  }))

  // Place it: left panel top-down; right panel in the columns that fit the whole best on 16:10
  const placeLeft = () => {
    const out = []
    let y = 0
    for (const section of left) {
      const members = []
      for (const row of section.rows) {
        let x = 0
        let tall = 0
        for (const n of row) {
          out.push({ ...n, at: { x, y } })
          members.push(n.key)
          x += n.size.width + G.gap
          tall = Math.max(tall, n.size.height)
        }
        y += tall + G.gap
      }
      section.members = members
      y += G.frameGap - G.gap
    }
    return { nodes: out, height: y - G.frameGap }
  }
  const placeRight = (columns, x0) => {
    const out = []
    let y = 0
    for (const group of right) {
      group.items.forEach((n, k) => out.push({ ...n, at: { x: x0 + (k % columns) * (G.cell.width + G.cellGap), y: y + Math.floor(k / columns) * (G.cell.height + G.cellGap) } }))
      group.members = group.items.map((n) => n.key)
      y += Math.ceil(group.items.length / columns) * (G.cell.height + G.cellGap) - G.cellGap + G.frameGap
    }
    return { nodes: out, width: columns * (G.cell.width + G.cellGap) - G.cellGap, height: right.length ? y - G.frameGap : 0 }
  }
  const leftPlaced = placeLeft()
  const x0 = G.left + G.panelGap
  let best = null
  const most = Math.max(1, Math.min(6, Math.max(0, ...right.map((g) => g.items.length))))
  for (let columns = 1; columns <= most; columns += 1) {
    const placed = placeRight(columns, x0)
    const box = { width: right.length ? x0 + placed.width : G.left, height: Math.max(leftPlaced.height, placed.height) + 52 + 24 }
    const zoom = fitZoom({ width: box.width + 48, height: box.height })
    if (!best || zoom > best.zoom + 1e-9) best = { zoom, columns, placed }
  }
  const nodes = [...leftPlaced.nodes, ...best.placed.nodes]
  const frames = [...left, ...right].filter((s) => s.members?.length).map((s) => ({ key: s.frame, text: s.text, members: s.members }))
  const layoutVersion = `status-2:${contentHash([nodes.map((n) => [n.key, n.at, n.size]), frames.map((f) => [f.key, f.members])])}`
  return {
    role: STATUS_ROLE,
    key: '',
    name: `${instance.name} status`.slice(0, 120),
    layoutVersion,
    graph: { nodes, edges: [], frames, layout: 'fixed' },
  }
}
