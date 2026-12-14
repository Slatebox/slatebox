// Make a course from a slate (owner 2026-12-10: Learn covers company training; "turn this into a training course").
// A slate the person can already open (a Living architecture view, an onboarding map, a process) becomes the course
// builder's source text: its frames and groups are the course's modules, its notes are what each module teaches, its
// lines say how the parts connect, and the slates its drill links open ("12 components ›") come along as modules of
// their own. Every note keeps its id: each line of the text starts with the note's own address on this app
// (/canvas/<shareId>?note=<id>), so a fact the agent cites points back at the real note, and the course's exhibits
// drill into the original slate (citeNoteFacts).
//
// Read only: nothing here writes, and a recipe-kept (locked) slate is read like any other and never changed. What the
// person cannot see stays out: the caller passes only slates the person may open (the canvas's own rule), and the
// notes the slate hides from them (a hidden note, one private to someone else) are skipped here.
//
// Pure: no Meteor, no stores. Tested in scripts/learn-course-from-slate.test.mjs.
import { notePos } from 'slateboxjs/operations'
import { slatePathOf } from '../../imports/api/common/drill-links.mjs'

export const SLATE_SOURCE_LIMITS = Object.freeze({
  // the whole text: what the builder's outline reads of a document (course-build.mjs BUILD_LIMITS.documentText)
  chars: 20_000,
  // notes read across the slate and its child slates
  notes: 240,
  // one note's words
  noteChars: 360,
  // the child slates its drill links open, and the notes read from each
  children: 8,
  childNotes: 40,
  // lines listed per module
  lines: 24,
  // modules the text names (the builder's outline holds 8 modules; the rest fold into the last)
  modules: 12,
  // notes within this many pixels of each other read as one row
  row: 40,
})

// Notes that are the paper under others (group-edit.mjs UNPLUGGED_ROLES): a frame or a card names a module; the rest
// are decoration and are never read.
const FRAME_ROLES = new Set(['frame', 'card', 'boundary', 'section'])
const DECOR_ROLES = new Set(['background', 'backdrop', 'art', 'hero', 'divider'])
const SHARE_ID = /^[A-Za-z0-9_-]{1,64}$/
// the source text's own instruction to the agent (never shown to a reader: withoutNoteAddresses drops it)
const CITE_LINE = 'Each note below starts with its own address in brackets: cite a fact by the address of the note that says it.'

const list = (value) => (Array.isArray(value) ? value : [])
const oneLine = (value, max) => String(value ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) // eslint-disable-line no-control-regex
const firstLine = (value, max) => oneLine(String(value ?? '').split('\n').map((l) => l.trim()).find(Boolean) || '', max).replace(/\s*›\s*$/, '')

/**
 * This server's address for note links and drill links (posture 2026-12-11, edges B10): settings.public.baseUrl, else
 * Meteor's own absolute URL. A self-hosted server without a baseUrl used to answer '', so the slates its notes drill into
 * were silently left out of a course built from a slate. → 'https://host' (no trailing slash) or ''
 */
export function serverOrigin({ baseUrl = '', absoluteUrl = '' } = {}) {
  const pick = [baseUrl, absoluteUrl].map((value) => String(value ?? '').trim()).find((value) => /^https?:\/\//i.test(value))
  return pick ? pick.replace(/\/+$/, '') : ''
}

/** The address of one note on this app: the slate, opened at that note. */
export function noteLink(origin, shareId, noteId) {
  const base = String(origin || '').replace(/\/+$/, '')
  return `${base}/canvas/${shareId}?note=${encodeURIComponent(noteId)}`
}

/** The note an address names, when it is a note of this app ({ shareId, noteId }), else null. */
export function noteOfLink(url, origin) {
  if (typeof url !== 'string' || !url) return null
  let at
  let home
  try {
    home = new URL(origin)
    at = new URL(url, home)
  } catch {
    return null
  }
  if (at.origin !== home.origin) return null
  const path = at.pathname.match(/^\/canvas\/([A-Za-z0-9_-]{1,64})\/?$/)
  const noteId = at.searchParams.get('note')
  if (!path || !noteId) return null
  return { shareId: path[1], noteId }
}

/** The shareId a note's drill link opens on this app, else null (drill-links.mjs slatePathOf). */
export function drillShareIdOf(node, origin) {
  const path = slatePathOf(node?.options?.link, origin)
  const id = path?.match(/^\/canvas\/([A-Za-z0-9_-]{1,64})/)?.[1]
  return id && SHARE_ID.test(id) ? id : null
}

/**
 * Whether the person may see a note: not hidden, not private to someone else, not decoration. viewerId: the
 * person's user id (null for a guest).
 */
export function noteVisible(node, viewerId = null) {
  const o = node?.options || {}
  if (o.hidden === true || o.isHidden === true || node?.overlay === true) return false
  if (o.privateTo && o.privateTo !== viewerId) return false
  if (Array.isArray(o.visibleTo) && !o.visibleTo.includes(viewerId)) return false
  if (o.sbRole && DECOR_ROLES.has(o.sbRole)) return false
  return true
}

const boxOf = (node) => {
  const o = node?.options || {}
  const { x, y } = notePos({ ...node, ...o }, 0)
  return { x, y, w: Math.max(0, Number(o.width) || 0), h: Math.max(0, Number(o.height) || 0) }
}
const centerOf = (box) => ({ x: box.x + box.w / 2, y: box.y + box.h / 2 })
const inside = (point, box) => point.x > box.x && point.x < box.x + box.w && point.y > box.y && point.y < box.y + box.h
const readingOrder = (a, b) => (Math.abs(a.box.y - b.box.y) > SLATE_SOURCE_LIMITS.row ? a.box.y - b.box.y : a.box.x - b.box.x)

/**
 * One slate's notes the person may see, as modules: each frame (a note with a frame role, or one whose box holds two
 * or more other notes) is a module of the notes inside it (the smallest frame holding a note takes it), each group
 * (options.groupId) outside a frame is one, and the notes left over are the slate's own opening module. Modules and
 * the notes in each go top to bottom, left to right. → { modules: [{ title, notes: [note] }], lines: [{ from, to, label }] }
 *   note: { id, text, box, drill (a child shareId) | null }
 */
export function slateModules({ title = '', nodes = [], viewerId = null, origin = '' } = {}) {
  const seen = list(nodes).filter((n) => typeof n?.options?.id === 'string' && n.options.id && noteVisible(n, viewerId))
  const all = seen.map((n) => ({ id: n.options.id, raw: String(n.options.text ?? ''), text: oneLine(n.options.text, SLATE_SOURCE_LIMITS.noteChars), box: boxOf(n), role: n.options.sbRole || '', groupId: n.options.groupId || null, drill: drillShareIdOf(n, origin) }))
  // frames: by role, or a box that holds two or more other notes' centers
  const holds = (f) => all.filter((n) => n !== f && f.box.w > 0 && f.box.h > 0 && inside(centerOf(n.box), f.box) && n.box.w * n.box.h < f.box.w * f.box.h).length
  const frames = all.filter((n) => FRAME_ROLES.has(n.role) || holds(n) >= 2).sort((a, b) => a.box.w * a.box.h - b.box.w * b.box.h)
  const frameIds = new Set(frames.map((f) => f.id))
  const home = new Map()
  for (const n of all) {
    if (frameIds.has(n.id)) continue
    const frame = frames.find((f) => inside(centerOf(n.box), f.box))
    if (frame) home.set(n.id, `frame:${frame.id}`)
    else if (n.groupId) home.set(n.id, `group:${n.groupId}`)
  }
  // a frame inside a bigger frame still names its own module; a frame's own words are its module's title
  const modules = new Map()
  const open = (key, moduleTitle, box) => {
    if (!modules.has(key)) modules.set(key, { key, title: moduleTitle, box, notes: [] })
    return modules.get(key)
  }
  for (const f of frames) open(`frame:${f.id}`, firstLine(f.raw, 120), f.box).frame = f
  for (const n of all) {
    if (frameIds.has(n.id)) continue
    const key = home.get(n.id) || 'slate'
    const module = modules.get(key) || open(key, key === 'slate' ? oneLine(title, 120) : '', n.box)
    module.notes.push(n)
  }
  const out = []
  for (const m of modules.values()) {
    // a frame's own words beyond its title read as the module's first note
    const extra = m.frame && m.frame.raw.split('\n').map((l) => l.trim()).filter(Boolean).length > 1
    const notes = [...(extra ? [{ ...m.frame, text: oneLine(m.frame.raw, SLATE_SOURCE_LIMITS.noteChars) }] : []), ...m.notes.sort(readingOrder)]
    if (!notes.length && !m.frame) continue
    if (!notes.length && m.frame) notes.push(m.frame)
    const named = m.title || firstLine(notes.find((n) => n.text)?.raw, 120) || oneLine(title, 120) || 'The slate'
    out.push({ title: named, box: m.box, notes: notes.filter((n) => n.text), slate: m.key === 'slate' })
  }
  // the slate's loose notes open the course; then the modules in reading order
  out.sort((a, b) => (a.slate !== b.slate ? (a.slate ? -1 : 1) : readingOrder(a, b)))
  const ids = new Set(all.map((n) => n.id))
  const lines = []
  for (const n of seen) {
    for (const a of list(n.relationships?.associations)) {
      if (a?.parentId !== n.options.id || !ids.has(a.childId) || a.childId === a.parentId) continue
      lines.push({ from: a.parentId, to: a.childId, label: oneLine(a.label, 80) })
    }
  }
  return { modules: out.filter((m) => m.notes.length), lines }
}

/**
 * The course builder's source from a slate: { text, address } for builder.mjs outlineRequest (source) and the course
 * from resources' slate resource (resource-reader.mjs fromSlate), and the notes it read, by id, for citeNoteFacts.
 * slate:    { shareId, title, nodes, locked? } a slate the person may open
 * children: [{ shareId, title, nodes }] the slates its drill links open that the person may open too (the caller
 *           checked each; any other drill target is left out). Read one level down, the first `children` of them.
 * viewerId: the person (notes private to someone else stay out); origin: this app's address.
 * → { ok, shareId, text, address, title, modules: [{ title, shareId, noteIds }], notes: [{ id, shareId, link, module }],
 *     children: [{ shareId, title, from }], skipped: { children, notes }, truncated, words, locked }
 */
export function slateCourseSource({ slate, children = [], viewerId = null, origin = '' } = {}) {
  const shareId = SHARE_ID.test(String(slate?.shareId || '')) ? slate.shareId : null
  if (!shareId) return { ok: false, reason: 'not_found' }
  const caps = SLATE_SOURCE_LIMITS
  const title = oneLine(slate.title, 200) || 'Your slate'
  const address = `${String(origin || '').replace(/\/+$/, '')}/canvas/${shareId}`
  const head = [
    `Slate: ${title}`,
    `Address: ${address}`,
    CITE_LINE,
    '',
  ]
  const lines = [...head]
  const notes = []
  const modulesOut = []
  const skipped = { children: 0, notes: 0 }
  let used = head.join('\n').length
  let truncated = false
  let left = caps.notes
  const push = (line) => {
    if (truncated) return false
    if (used + line.length + 1 > caps.chars) { truncated = true; return false }
    lines.push(line)
    used += line.length + 1
    return true
  }
  const readOne = ({ shareId: sid, title: slateTitle, nodes }, { prefix = '', cap = left } = {}) => {
    const { modules, lines: links } = slateModules({ title: slateTitle, nodes, viewerId, origin })
    const textOf = new Map(modules.flatMap((m) => m.notes.map((n) => [n.id, n.raw || n.text])))
    const drills = []
    let taken = 0
    for (const m of modules) {
      if (truncated || taken >= cap || left <= 0) { skipped.notes += m.notes.length; continue }
      // past the module cap the rest fold into the last module named
      const folded = modulesOut.length >= caps.modules
      const record = folded ? modulesOut[modulesOut.length - 1] : { title: prefix && m.slate ? prefix : `${prefix ? `${prefix}: ` : ''}${m.title}`, shareId: sid, noteIds: [] }
      if (!folded && !push(`# ${record.title}`)) break
      for (const n of m.notes) {
        if (taken >= cap || left <= 0) { skipped.notes += 1; continue }
        const link = noteLink(origin, sid, n.id)
        if (!push(`[${link}] ${n.text}`)) { skipped.notes += 1; continue }
        record.noteIds.push(n.id)
        notes.push({ id: n.id, shareId: sid, link, module: record.title })
        taken += 1
        left -= 1
        if (n.drill) drills.push({ shareId: n.drill, from: n.id, text: n.raw || n.text })
      }
      const mine = new Set(m.notes.map((n) => n.id))
      const said = links.filter((l) => mine.has(l.from) && notes.some((x) => x.shareId === sid && x.id === l.from) && notes.some((x) => x.shareId === sid && x.id === l.to)).slice(0, caps.lines)
      // a line to a note in a later module is listed once both ends are read: with the later module
      const later = links.filter((l) => mine.has(l.to) && !mine.has(l.from) && notes.some((x) => x.shareId === sid && x.id === l.from) && notes.some((x) => x.shareId === sid && x.id === l.to)).slice(0, caps.lines)
      const both = [...said, ...later.filter((l) => !said.includes(l))].slice(0, caps.lines)
      if (both.length) {
        push('How these connect:')
        for (const l of both) push(`- "${firstLine(textOf.get(l.from), 80)}" -> "${firstLine(textOf.get(l.to), 80)}"${l.label ? ` (${l.label})` : ''}`)
      }
      if (!folded) modulesOut.push(record)
      push('')
    }
    return drills
  }
  const drills = readOne({ shareId, title, nodes: slate.nodes })
  // the child slates its drill links open: one level down, only those the caller passed (the person may open them)
  const byId = new Map(list(children).filter((c) => SHARE_ID.test(String(c?.shareId || '')) && c.shareId !== shareId).map((c) => [c.shareId, c]))
  const childrenOut = []
  const wanted = [...new Map(drills.map((d) => [d.shareId, d])).values()]
  for (const d of wanted) {
    const child = byId.get(d.shareId)
    if (!child || childrenOut.length >= caps.children || truncated || left <= 0) { skipped.children += 1; continue }
    const childTitle = oneLine(child.title, 120) || 'A linked slate'
    childrenOut.push({ shareId: child.shareId, title: childTitle, from: d.from })
    push(`Opened from "${firstLine(d.text, 80)}": the slate "${childTitle}" (${String(origin || '').replace(/\/+$/, '')}/canvas/${child.shareId})`)
    readOne({ shareId: child.shareId, title: childTitle, nodes: child.nodes }, { prefix: childTitle, cap: caps.childNotes })
  }
  const text = lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()
  if (!notes.length) return { ok: false, reason: 'empty' }
  return {
    ok: true,
    shareId,
    text,
    address,
    title,
    modules: modulesOut,
    notes,
    children: childrenOut,
    skipped,
    truncated,
    words: (text.replace(/\[[^\]]*\]/g, ' ').match(/\S+/g) || []).length,
    locked: Boolean(slate.locked),
  }
}

/** The drill targets of a slate's notes the person may see (for the caller to check and read). → [shareId] */
export function drillTargets({ nodes = [], viewerId = null, origin = '' } = {}) {
  const out = []
  for (const n of list(nodes)) {
    if (!noteVisible(n, viewerId)) continue
    const id = drillShareIdOf(n, origin)
    if (id && !out.includes(id)) out.push(id)
  }
  return out.slice(0, SLATE_SOURCE_LIMITS.children * 2)
}

/**
 * The source's text as a person reads it (a published course's public source page, a check phrase, the words the
 * writer drafts from): no note addresses, no slate addresses and no instruction to the agent. A slate's address must
 * never reach a public page: a slate shared by link opens for anyone who has its address.
 */
export const withoutNoteAddresses = (text) => String(text ?? '')
  .replace(/^\[[^\]\s]+\]\s*/gm, '')
  .split('\n')
  .filter((line) => !/^Address: \S+$/.test(line.trim()) && line.trim() !== CITE_LINE)
  .map((line) => line.replace(/ \((?:https?:\/\/[^\s()]*)?\/canvas\/[A-Za-z0-9_-]{1,64}\)$/, ''))
  .join('\n')

/**
 * An outline's facts, each tied to the note it cites (builder.mjs propose with a slate): a fact whose source is the
 * address of a note the source read keeps it and gains { noteId, shareId }; one that names a note of this app the
 * source did not read (made up, or a note the person cannot see) loses its source. Other addresses stay as they are.
 * → { outline, cited (facts tied to a note), dropped (note addresses removed) }
 */
export function citeNoteFacts(outline, source, origin) {
  const known = new Map(list(source?.notes).map((n) => [`${n.shareId}/${n.id}`, n]))
  let cited = 0
  let dropped = 0
  const modules = list(outline?.modules).map((module) => ({
    ...module,
    steps: list(module.steps).map((step) => ({
      ...step,
      facts: list(step.facts).map((fact) => {
        const at = noteOfLink(fact?.source, origin)
        if (!at) return fact
        const note = known.get(`${at.shareId}/${at.noteId}`)
        if (!note) { dropped += 1; return { ...fact, source: null } }
        cited += 1
        return { ...fact, source: note.link, noteId: note.id, shareId: note.shareId }
      }),
    })),
  }))
  return { outline: { ...outline, modules }, cited, dropped }
}
