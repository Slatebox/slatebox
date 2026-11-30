// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The closed table of reads a recipe built from words may make. Each is read-only and goes through
// the run's budgeted ctx.vendor (the session a recipe gets has no writes: perform asks for a writable
// one only after a person's yes), or the recipe's own project (ctx.slates). Nothing here reaches a
// write method: each op names the read calls it uses, and only those. Every answer is normalized to
// items { key, label, link, at, status, assignee, label_name, project, channel, date, owner, due, kind, text }
// so the make step lays any of them out the same way.
import { channelLedgers } from '../_slack-ledger/channels.mjs'
import { channelLabel } from '../_slack-ledger/config.mjs'
import { checkRenderInput } from '../_shared/render-input.mjs'
import { https, plain } from '../_shared/text.mjs'
import { PRIORITIES } from '/imports/api/common/recipe-spec.mjs'

export const READ_LIMITS = Object.freeze({ items: 400, text: 20000, rows: 200 })
const DAY = 86400000

const since = (ctx, read) => {
  if (!read.since) return null
  if (read.since === 'last_run') return Number(ctx.instance.cursor?.lastRunAt) || null
  return ctx.now() - Number.parseInt(read.since, 10) * DAY
}
const after = (at, floor) => !floor || (at && Date.parse(at) >= floor)
const picks = (ctx, read) => (Array.isArray(ctx.instance.config?.[read.slot]) ? ctx.instance.config[read.slot] : [])
// a Google file slot holds what the Google Picker chose ({ id, name }); every other slot holds ids
const fileIds = (ctx, read) => picks(ctx, read).map((f) => (typeof f === 'string' ? f : f?.id)).filter(Boolean)
const day = (at) => (at ? new Date(at).toISOString().slice(0, 10) : null)
const item = (fields) => ({ key: String(fields.key).slice(0, 120), label: plain(fields.label ?? fields.key, 200), ...Object.fromEntries(Object.entries(fields).filter(([k, v]) => k !== 'key' && k !== 'label' && v !== null && v !== undefined && v !== '')) })

/** op → { calls: the session methods it uses, read(ctx, read) → { items, complete } } */
export const READS = Object.freeze({
  'linear.issues': {
    calls: ['teamIssues'],
    async read(ctx, r) {
      const { issues, complete } = await ctx.vendor.linear.teamIssues(picks(ctx, r), { state: r.filter?.state || 'open', label: r.filter?.label || null, priority: PRIORITIES[r.filter?.priority] || null })
      const floor = since(ctx, r)
      const assignee = r.filter?.assignee ? r.filter.assignee.trim().toLowerCase() : null
      const items = issues.filter((i) => after(i.updatedAt, floor) && (!assignee || String(i.assignee || '').toLowerCase() === assignee)).map((i) => item({
        key: i.identifier, label: `${i.identifier} ${i.title}`, link: https(i.url), at: i.updatedAt, status: i.state?.name || i.state?.type, assignee: i.assignee, owner: i.assignee,
        label_name: i.labels?.[0], project: i.project, due: i.due, date: day(i.updatedAt), kind: 'issue',
      }))
      return { items, complete }
    },
  },
  'linear.projects': {
    calls: ['projects'],
    async read(ctx, r) {
      const { projects, complete } = await ctx.vendor.linear.projects(picks(ctx, r))
      const floor = since(ctx, r)
      return { items: projects.filter((p) => after(p.updatedAt, floor)).map((p) => item({ key: p.id, label: p.name, link: https(p.url), at: p.updatedAt, status: p.state, owner: p.lead, assignee: p.lead, due: p.targetDate, project: p.name, date: day(p.updatedAt), kind: 'project', text: p.lastUpdate?.excerpt })), complete }
    },
  },
  'linear.active_cycle': {
    calls: ['activeCycle'],
    async read(ctx, r) {
      const [team] = picks(ctx, r)
      if (!team) return { items: [], complete: true }
      const { cycle, complete } = await ctx.vendor.linear.activeCycle(team)
      return { items: (cycle?.issues || []).map((i) => item({ key: i.identifier, label: `${i.identifier} ${i.title}`, link: https(i.url), status: i.state?.name, assignee: i.assignee, owner: i.assignee, project: cycle.name || `Cycle ${cycle.number}`, kind: 'issue' })), complete }
    },
  },
  'github.releases': {
    calls: ['releases'],
    async read(ctx, r) {
      const floor = since(ctx, r)
      const items = []
      for (const repo of picks(ctx, r).slice(0, 5)) {
        for (const rel of await ctx.vendor.github.releases(repo)) if (after(rel.publishedAt, floor)) items.push(item({ key: `${repo}@${rel.tag}`, label: `${rel.name}`, link: https(rel.url), at: rel.publishedAt, date: day(rel.publishedAt), project: repo, status: rel.prerelease ? 'Prerelease' : 'Released', kind: 'release' }))
      }
      return { items, complete: true }
    },
  },
  'github.compare': {
    calls: ['head', 'compare'],
    async read(ctx, r) {
      const items = []
      const seen = { ...(ctx.instance.cursor?.compare || {}) }
      for (const repo of picks(ctx, r).slice(0, 3)) {
        const head = await ctx.vendor.github.head(repo)
        const base = seen[repo]
        if (base && base !== head.sha) {
          const { commits } = await ctx.vendor.github.compare(repo, base, head.sha, { newest: true })
          for (const c of commits.filter((x) => x.parents <= 1)) items.push(item({ key: c.sha.slice(0, 12), label: c.message.split('\n')[0], project: repo, kind: 'commit', text: c.message.slice(0, 500) }))
        } else if (!base) ctx.log('info', 'first_look', `${repo}: this first run remembers where the branch is; the next one lists what is new.`)
        seen[repo] = head.sha
      }
      ctx.setCursor({ compare: seen })
      return { items, complete: true }
    },
  },
  'github.contents': {
    calls: ['head', 'contents'],
    async read(ctx, r) {
      const [repo] = picks(ctx, r)
      if (!repo) return { items: [], complete: true }
      const head = await ctx.vendor.github.head(repo)
      const content = await ctx.vendor.github.contents(repo, r.path, head.sha)
      if (content === null) {
        ctx.log('warn', 'no_file', `${repo} has no file ${r.path} on its default branch.`)
        return { items: [], complete: true }
      }
      return { items: [item({ key: r.path, label: r.path, project: repo, kind: 'file', text: String(content).slice(0, READ_LIMITS.text) })], complete: true }
    },
  },
  // Served from the channel ledger every Slack recipe shares: folded by search, never a live history call.
  'slack.channel_messages': {
    calls: ['isMember', 'channelInfo', 'ledger', 'claimFold', 'foldState', 'inbox', 'backfill', 'names'],
    async read(ctx, r) {
      const read = await channelLedgers(ctx, { channels: picks(ctx, r), fold: ctx.run.mode === 'preview' ? false : 'search', config: ctx.instance.config })
      const floor = since(ctx, r)
      const people = [...new Set(read.channels.flatMap((c) => c.rows.flatMap((row) => [row.data.owner, ...(row.data.decidedBy || []), row.data.askedBy]).filter(Boolean)))]
      const names = people.length && ctx.vendor.slack.names ? await ctx.vendor.slack.names(people) : new Map()
      const who = (id) => (id ? names.get?.(id) || null : null)
      const items = []
      for (const channel of read.channels) {
        for (const row of channel.rows) {
          if (!['decision', 'commitment', 'question'].includes(row.kind)) continue
          const at = row.at ? new Date(row.at).toISOString() : null
          if (!after(at, floor)) continue
          const d = row.data || {}
          const status = row.kind === 'decision' ? (d.status === 'reversed' ? 'Reversed' : 'Decided') : row.kind === 'commitment' ? (d.done ? 'Done' : 'Open') : d.answered ? 'Answered' : 'Open question'
          items.push(item({ key: String(row.key).replace(/[^A-Za-z0-9._:/-]+/g, '-'), label: d.title || d.what || d.text || d.quote || row.kind, link: https(d.permalink), at, date: d.day || day(at), channel: channelLabel(channel), status, owner: who(d.owner || d.decidedBy?.[0] || d.askedBy), assignee: who(d.owner), due: d.due, kind: row.kind }))
        }
      }
      return { items, complete: !read.partial }
    },
  },
  'google.sheet_values': {
    calls: ['sheetValues'],
    async read(ctx, r) {
      const [fileId] = fileIds(ctx, r)
      if (!fileId) return { items: [], complete: true }
      const rows = await ctx.vendor.google.sheetValues(fileId, r.range || 'A1:Z201')
      const [head = [], ...body] = rows
      const col = (...names) => head.findIndex((h) => names.includes(String(h).trim().toLowerCase()))
      const at = { status: col('status', 'state', 'stage'), owner: col('owner', 'assignee', 'who'), due: col('due', 'due date', 'date') }
      return {
        items: body.slice(0, READ_LIMITS.rows).filter((row) => row.some(Boolean)).map((row, i) => item({
          key: `row-${i + 2}`, label: row[0] || `Row ${i + 2}`, status: at.status >= 0 ? row[at.status] : null, owner: at.owner >= 0 ? row[at.owner] : null, assignee: at.owner >= 0 ? row[at.owner] : null,
          due: at.due >= 0 && /^\d{4}-\d{2}-\d{2}$/.test(row[at.due] || '') ? row[at.due] : null, kind: 'row', text: row.join(' · ').slice(0, 500),
        })),
        complete: body.length <= READ_LIMITS.rows,
      }
    },
  },
  'google.document': {
    calls: ['document'],
    async read(ctx, r) {
      const [fileId] = fileIds(ctx, r)
      if (!fileId) return { items: [], complete: true }
      const doc = await ctx.vendor.google.document(fileId)
      const blocks = (doc.blocks || []).filter((b) => b.type === 'paragraph' && b.text?.trim())
      let section = null
      const items = blocks.map((b, i) => {
        if (/^HEADING_/.test(b.style)) section = b.text
        return item({ key: b.headingId || `p-${i}`, label: b.text.slice(0, 200), kind: /^HEADING_/.test(b.style) ? 'heading' : 'paragraph', project: section, text: b.text.slice(0, 2000) })
      })
      return { items, complete: true }
    },
  },
  // What the person's own systems posted to the recipe's signed webhook, checked the way webhook-render checks it.
  'inbound.payload': {
    calls: [],
    async read(ctx) {
      const input = ctx.run.trigger?.input
      if (input === undefined || input === null) return { items: [], complete: true, payload: null }
      const checked = checkRenderInput(input, { text: true })
      const d = checked.data
      const items = d.board ? d.board.cards.map((c) => item({ key: c.key, label: c.label, status: c.lane, owner: c.owner, due: c.due, link: https(c.link), kind: 'card' }))
        : d.graph ? d.graph.nodes.map((n) => item({ key: n.key, label: n.label || n.key, project: n.group, link: https(n.link), kind: 'node' }))
          : [item({ key: checked.key, label: checked.title || checked.key, kind: checked.format, text: String(d.text || d.mermaid || '').slice(0, READ_LIMITS.text) })]
      return { items, complete: true, payload: checked }
    },
  },
  event: {
    calls: [],
    async read(ctx) {
      const t = ctx.run.trigger || {}
      const data = t.data && typeof t.data === 'object' ? t.data : {}
      const lists = ['decisions', 'actions', 'openQuestions'].flatMap((kind) => (Array.isArray(data[kind]) ? data[kind] : []).map((x, i) => item({ key: `${kind}-${x.key || i}`, label: x.text || x.label || String(x), owner: x.owner, due: x.due, status: { decisions: 'Decided', actions: 'To do', openQuestions: 'Open question' }[kind], kind })))
      const items = lists.length ? lists : [item({ key: String(t.event || t.kind || 'event'), label: plain(data.title || data.summary || t.event || 'Event', 200), kind: 'event', text: plain(data.recap || data.summary || '', 2000) })]
      return { items, complete: true }
    },
  },
  // Notes on slates of the recipe's own project that a person picked (ctx.slates reads only those).
  'slate.notes': {
    calls: [],
    async read(ctx, r) {
      const items = []
      for (const shareId of picks(ctx, r).slice(0, 5)) {
        const read = await ctx.slates.read({ shareId })
        if (!read) continue
        for (const node of read.slate?.nodes || []) {
          const text = node?.options?.text
          if (!text || (read.metaNoteIds || []).includes(node.options.id)) continue
          items.push(item({ key: node.options.id, label: plain(text, 200), project: read.name, kind: 'note' }))
        }
      }
      return { items: items.slice(0, READ_LIMITS.items), complete: items.length <= READ_LIMITS.items }
    },
  },
})

/** Every read of a spec, in order, as named results: { [as]: items }, with the inbound payload when there is one. */
export async function readAll(ctx, spec) {
  const out = {}
  let payload = null
  let complete = true
  for (const r of spec.read) {
    const op = READS[r.op]
    if (!op) throw Object.assign(new Error(`A recipe cannot read ${r.op}.`), { status: 400, code: 'bad_spec' })
    const answer = await op.read(ctx, r)
    out[r.as] = (answer.items || []).slice(0, READ_LIMITS.items)
    if (answer.payload) payload = answer.payload
    if (answer.complete === false) complete = false
  }
  return { results: out, payload, complete }
}
