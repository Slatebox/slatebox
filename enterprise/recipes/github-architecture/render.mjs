// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// G1's models as the slates the project keeps beside the architecture views (views.mjs): by key,
// never by place, so a run says what should be there and reconcile changes only what differs.
//   service-map      one slate across two or more repositories: a frame per repository, a layered
//                    diagram by tier (ways in, services, queues, stores, outside), connections labeled
//                    with their protocol; each part drawn by its role (roles.mjs: shape, colors, icon)
//                    and the people using it when the map has a way in
//   api/<repo>       a frame per tag or resource with its endpoints (each linking to its file and
//                    line on GitHub), and a column of the services that call it; drawn only for a
//                    repository with endpoints (run.mjs: a library's would be empty, 2026-12-02);
//                    a grid the run keeps whole (keepGrid)
//   changes          a lane board: This week, Last week, Earlier (24 cards; older ones on the archive)
import { boardText } from '../../common/recipes/board-text.mjs'
import { blobUrl, commitUrl, iconCredits, IMPACT, isTool, KIND_COLORS, roleLook, roleOf, shortSha, TIERS } from '../_github-code/look.mjs'

// The roles people reach first: the map's users point at those nothing else calls.
const ENTRY_ROLES = new Set(['frontend', 'mobile', 'cdn', 'gateway'])
/** The legend of a slate, with the icons' credit when it shows any. */
const withCredits = (notes, nodes) => {
  const credit = iconCredits(nodes)
  return credit ? [...notes, credit] : notes
}

const DAY = 86400000
// Links name the default branch, not a commit: a push changes a note's link only when that note's own
// file or line moved.
const refOf = (m) => m.branch || m.sha
export const BOARD_CARDS = 24
const ARCHIVE_NOTES = 200

// The legend names the commit, never a time: a run that changes nothing changes no note.
function legend(models) {
  return models.map((m) => ({ key: `legend:${m.repo}`, text: `Synced from ${m.repo} @ ${shortSha(m.sha)}`, ...(m.sha && { link: { url: commitUrl(m.repo, m.sha) } }), anchor: 'legend' }))
}

export function serviceMap(models, { deploys = {}, now = Date.now() } = {}) {
  const nodes = []
  const edges = []
  const frames = []
  const notes = legend(models)
  for (const m of models) {
    const members = []
    const called = new Set(m.serviceEdges.map((e) => e.to))
    const entries = []
    for (const s of m.services) {
      members.push(s.key)
      const role = roleOf(s)
      if (ENTRY_ROLES.has(role) && !called.has(s.key) && !isTool(s)) entries.push(s.key)
      nodes.push({ key: s.key, text: s.label, ...roleLook(role, { service: s }), group: TIERS[s.kind] ?? 1, ...(s.file && refOf(m) && { link: { url: blobUrl(m.repo, refOf(m), s.file) } }) })
    }
    for (const e of m.serviceEdges) edges.push({ from: e.from, to: e.to, ...(e.protocol && { label: e.protocol }) })
    if (members.length) frames.push({ key: `repo:${m.repo}`, text: m.repo, members })
    // The people using it, outside the repository's frame, pointing at its ways in.
    if (entries.length) {
      nodes.push({ key: `actor:${m.repo}`, text: 'Users', ...roleLook('actor'), group: 0 })
      for (const to of entries) edges.push({ from: `actor:${m.repo}`, to })
    }
    for (const w of m.warnings.filter((x) => /^Helm/.test(x))) notes.push({ key: `warn:${m.repo}:${w.slice(0, 60)}`, text: w, anchor: 'legend' })
  }
  if (!nodes.length) notes.push({ key: 'empty', text: 'No services found yet: the map is drawn from docker-compose, Kubernetes, Terraform, Helm and serverless files.', anchor: 'top-left' })
  for (const [env, d] of Object.entries(deploys).sort()) notes.push({ key: `deploy:${env}`, text: `Deployed ${d.version} to ${env}${d.service ? ` (${d.service})` : ''} · ${new Date(d.at).toISOString().slice(0, 10)}`, anchor: 'legend' })
  return { role: 'service-map', key: 'service-map', name: 'Service map', graph: { nodes, edges, frames, layout: 'layered' }, notes: withCredits(notes, nodes) }
}

export function apiSurface(m, { now = Date.now() } = {}) {
  const groups = new Map()
  for (const e of m.endpoints) (groups.get(e.group) || groups.set(e.group, []).get(e.group)).push(e)
  const nodes = []
  const frames = []
  for (const [group, list] of [...groups].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const members = []
    for (const e of list) {
      members.push(e.key)
      // endpoints: plain boxes in the service color, no icon (an API has many)
      nodes.push({ key: e.key, text: `${e.method} ${e.path}`, shape: 'rectangle', colors: KIND_COLORS.service, ...(e.file && refOf(m) && { link: { url: blobUrl(m.repo, refOf(m), e.file, e.line) } }) })
    }
    frames.push({ key: `group:${m.repo}:${group}`, text: group, members })
  }
  // Consumers: services that call a service built from the module holding the endpoints.
  const edges = []
  const consumers = []
  const owning = new Set(m.services.filter((s) => s.module && m.endpoints.some((e) => e.module === s.module)).map((s) => s.key))
  for (const se of m.serviceEdges) {
    if (!owning.has(se.to)) continue
    const caller = m.services.find((s) => s.key === se.from)
    if (!caller) continue
    const key = `consumer:${caller.key}`
    if (!consumers.includes(key)) {
      consumers.push(key)
      nodes.push({ key, text: caller.label, ...roleLook(roleOf(caller)) })
    }
    for (const f of frames) edges.push({ from: key, to: f.key })
  }
  if (consumers.length) frames.push({ key: `consumers:${m.repo}`, text: 'Consumers', members: consumers })
  const notes = legend([m])
  // keepGrid: laid out whole every run (reconcile R2), every route in its group's frame and the frames
  // clear of each other, whatever was added or dragged (owner 2026-12-03)
  return { role: 'api', key: m.repo, name: `API surface — ${m.repo}`, graph: { nodes, edges, frames, layout: 'grid', keepGrid: true }, notes: withCredits(notes, nodes) }
}

/** The lane a change goes in, by age. */
const laneOf = (at, now) => (now - at < 7 * DAY ? 'this-week' : now - at < 14 * DAY ? 'last-week' : 'earlier')

/** The "What changed" board and its archive, from the ledger's change rows (newest first). */
export function changeBoards(rows, { now = Date.now() } = {}) {
  const sorted = [...rows].sort((a, b) => b.data.at - a.data.at || (a.key < b.key ? -1 : 1))
  const onBoard = sorted.slice(0, BOARD_CARDS)
  const older = sorted.slice(BOARD_CARDS, BOARD_CARDS + ARCHIVE_NOTES)
  const board = {
    role: 'changes',
    key: 'changes',
    name: 'What changed',
    boards: [{
      key: 'changes',
      component: 'team-board',
      title: 'What changed',
      lanes: [{ key: 'this-week', label: 'This week' }, { key: 'last-week', label: 'Last week' }, { key: 'earlier', label: 'Earlier' }],
      // a card takes 80 characters: a label stored before that cap (a long merged title) is cut here, on read
      cards: onBoard.map((r) => ({ key: r.key, label: boardText(r.data.label), lane: laneOf(r.data.at, now), ...(r.data.link && { link: { url: r.data.link } }), fields: { repo: r.data.repo } })),
    }],
  }
  const archive = {
    role: 'changes-archive',
    key: 'changes-archive',
    name: 'What changed — archive',
    graph: { nodes: older.map((r) => ({ key: r.key, text: `${new Date(r.data.at).toISOString().slice(0, 10)} · ${r.data.label}`, shape: 'rectangle', colors: IMPACT.blast, ...(r.data.link && { link: { url: r.data.link } }) })), edges: [], layout: 'grid' },
    notes: [{ key: 'about', text: 'Older changes move here from the What changed board.', anchor: 'top-left' }],
  }
  return older.length ? [board, archive] : [board]
}

// A part's word on a card, by its kind.
const KIND_WORD = Object.freeze({ container: 'container', component: 'part', store: 'data store', external: 'outside system', person: 'users', system: 'system' })

/**
 * The change cards a spec diff makes (spec-diff.mjs specDiff), in plain words, each linking to its
 * commit: one card per box added, removed, renamed or moved, per line added or dropped and per new
 * import cycle between parts. A box's own lines and parts go on its card (a new compose service is one
 * card, a new SDK one card). Merged pull requests get a card only when the architecture changed. An
 * empty diff makes no card.
 */
export function changeRows(repo, sha, delta, { at, before, after, merged = [] }) {
  if (!delta || delta.empty) return []
  const el = (spec) => new Map((spec?.elements || []).map((e) => [e.key, e]))
  const was = el(before)
  const now = el(after)
  const name = (key) => now.get(key)?.name ?? was.get(key)?.name ?? key.split(':').pop()
  const link = sha ? commitUrl(repo, sha) : null
  const rows = []
  // the ledger keeps the longer words (the archive shows them); the board cuts each to a card's 80 (changeBoards)
  const add = (id, label) => rows.push({ key: `chg:${repo}:${shortSha(sha)}:${id}`, kind: 'change', data: { label: boardText(label, 200), at, repo, link }, sourceRef: link })
  const born = new Set(delta.added.elements.map((e) => e.key))
  const gone = new Set(delta.removed.elements.map((e) => e.key))
  for (const e of delta.added.elements) {
    if (e.kind === 'system' || (e.parent && born.has(e.parent))) continue
    const label = e.kind === 'component' ? `New part of ${name(e.parent)}: ${e.name}` : e.kind === 'external' ? `Now uses ${e.name}` : `New ${KIND_WORD[e.kind] || 'box'}: ${e.name}${e.tech ? ` [${e.tech}]` : ''}`
    add(`add:${e.key}`, label)
  }
  for (const e of delta.removed.elements) {
    if (e.kind === 'system' || (e.parent && gone.has(e.parent))) continue
    add(`rem:${e.key}`, e.kind === 'external' ? `No longer uses ${e.name}` : `Removed ${KIND_WORD[e.kind] || 'box'}: ${e.name}`)
  }
  for (const r of delta.renamed) add(`ren:${r.key}`, `Renamed ${r.from} → ${r.to}`)
  for (const m of delta.moved) add(`mov:${m.key}`, `${name(m.key)} moved from ${m.from ? name(m.from) : 'the top'} to ${m.to ? name(m.to) : 'the top'}`)
  const ends = (f, set) => set.has(f.from) || set.has(f.to)
  for (const f of delta.added.flows) if (!ends(f, born)) add(`flow+:${f.from}->${f.to}`, `New link: ${name(f.from)} → ${name(f.to)}${f.intent ? ` (${f.intent})` : ''}`)
  for (const f of delta.removed.flows) if (!ends(f, gone)) add(`flow-:${f.from}->${f.to}`, `Dropped link: ${name(f.from)} → ${name(f.to)}`)
  for (const c of delta.newCycles) add(`cyc:${c.join('|')}`, `Import cycle between parts: ${[...c, c[0]].map(name).join(' → ')}`)
  if (rows.length) for (const pr of merged) rows.push({ key: `chg:${repo}:pr:${pr.number}`, kind: 'change', data: { label: boardText(`Merged #${pr.number}${pr.title ? ` ${pr.title}` : ''}`, 200), at, repo, link: `https://github.com/${repo}/pull/${pr.number}` }, sourceRef: `https://github.com/${repo}/pull/${pr.number}` })
  return rows
}
