// Present for an infographic slate (infographics-as-native-slates spec §2.8, I1): an infographic is an ordinary slate,
// so it plays from what is on the slate, never from a hidden record. The deck saved with it (the library content's
// `deck`, one framing per section group, brought along by a copy) plays as any kept deck does; without one, this
// composes the same shape from the slate's section groups as they are now, moved, restyled or added to:
//
// cover (the whole page) → one camera flight per section group, top to bottom and left to right → finale (the whole
// page again, with every source). A section group is the notes sharing a groupId (`<prefix>-<sectionId>`, the engine's
// group: double-click enters it), or sharing a stored part's section. The page's backdrop (role backdrop, or role
// background with part slot backdrop) is framed with the page and never a step of its own. Speaker notes come from the
// facts the notes carry (cite; model.mjs citesOf, which reads the provenance's facts for notes stored before the engine
// kept cite), each number with its source. The theme's presentStyle is the deck's style (its camera
// motion, never its look), read from the provenance when the slate has it.
//
// The deck is a played deck of the slate's own notes (presentationBake.mjs, version 5): nothing is restyled or added.
import { notePos } from 'slateboxjs/operations'
import { BAKED_DECK_VERSION } from './presentationBake.mjs'
import { cleanStyleRef } from './presentationStyles.mjs'
import { keepNotes } from '../../../api/common/speaker-notes.mjs'
import { styleFor } from '../../../api/common/infographics/compile.mjs'
import { citesOf, recordView } from '../../../api/common/infographics/model.mjs'

/** The most steps an infographic deck plays (the smallest groups merge into the step before when there are more). */
export const MAX_INFOGRAPHIC_STEPS = 16
/** Section groups never played as a step of their own (the page's title and footer are on the cover and finale). */
const FRAMED_WITH_PAGE = new Set(['title', 'footer', 'legend', 'sources', 'credit'])

const union = (boxes) => {
  const list = boxes.filter((b) => b && b.width > 0 && b.height > 0)
  if (!list.length) return null
  const x = Math.min(...list.map((b) => b.x))
  const y = Math.min(...list.map((b) => b.y))
  return { x, y, width: Math.max(...list.map((b) => b.x + b.width)) - x, height: Math.max(...list.map((b) => b.y + b.height)) - y }
}
const boxOf = (o) => ({ ...notePos(o, 0), width: Number(o.width) || 0, height: Number(o.height) || 0 })
const isBackdrop = (o) => o.sbRole === 'backdrop' || o.role === 'backdrop' || (o.sbRole === 'background' && o.sbPart?.slot === 'backdrop')
/** A slate's infographic provenance (v2) or record (v1), read only for its look's present style and its title. */
const provenanceOf = (slate) => {
  const view = recordView(slate)
  return view ? { styleId: view.styleId, content: view.content || {} } : null
}

/** One fact as a speaker says it: the number, what it is, and where it is from. */
export function factLine(fact) {
  if (!fact) return ''
  const source = fact.source || {}
  let from
  if (fact.status === 'computed' || source.kind === 'computed') from = `Worked out: ${source.method || 'from other figures'}.`
  else if (fact.status === 'changed') from = 'Changed since its source was given: check it before you present it.'
  else if (fact.status === 'unsourced' || source.kind === 'none' || (!source.title && !source.ref)) from = fact.approved ? 'No source; the author approved it.' : 'No source yet: needs your OK before you present it.'
  else from = `Source: ${[source.title, source.ref && source.ref !== source.title ? source.ref : null].filter(Boolean).join(', ') || source.kind}.`
  return `${fact.display}: ${fact.text}. ${from}`
}

/** A group's section name from its id (`<prefix>-<sectionId>`): what follows the last dash. */
const sectionOfGroupId = (groupId) => (/-{1,2}([A-Za-z0-9_]+)$/.exec(groupId)?.[1] ?? groupId)

// A layered poster is one editable section. Its labels are separate notes, in the
// illustrator's reading order (which can go up stairs or clockwise). Use their
// current positions to keep a heading with its explanation. Never group the notes
// on the actual slate or let a page-sized piece of art dictate the camera box.
function posterStops(group, notes, factsOfNote) {
  const art = notes.filter(o => o.sbPart?.slot === 'art')
  const labels = notes.filter(o => o.sbPart?.slot === 'key' && String(o.text ?? '').trim() && o.width > 0 && o.height > 0)
    .sort((a, b) => a.sbPart.index - b.sbPart.index)
  // Native posters have up to 32 lines. Bound the proximity pass even for imports.
  if (!art.length || labels.length < 2 || labels.length > 128) return [group]

  const runs = []
  const number = o => /^\d{1,2}[.)]?$/.test(String(o.text).trim())
  const heading = o => o.fontWeight >= 600 && o.fontSize >= 30
  const ordinal = (o, i) => number(o) && labels[i + 1] && Math.abs(boxOf(o).y - boxOf(labels[i + 1]).y) < o.height
  labels.forEach((label, i) => {
    const run = runs.at(-1)
    const prev = run?.at(-1)
    if (prev && run.length < 7 && !ordinal(label, i)) {
      const a = boxOf(prev), b = boxOf(label)
      const gap = b.y - a.y - a.height
      const aligned = Math.min(a.x + a.width, b.x + b.width) > Math.max(a.x, b.x)
      const continues = aligned && gap >= -a.height * 0.5 && gap <= Math.max(25, a.height * 0.6)
      const newHeading = heading(label) && (gap > 12 || prev.fontWeight < 600 || a.height > 48 && label.fontSize > prev.fontSize * 1.3)
      if ((run.length === 1 && ordinal(prev, i - 1)) || (continues && !newHeading)) {
        run.push(label)
        return
      }
    }
    runs.push([label])
  })

  // A chart can put all its values first, then their explanations. Attach
  // loose values and headings to the closest block, even across columns.
  const bounds = run => union(run.map(boxOf))
  for (const run of [...runs]) {
    if (runs.length <= 2 || run.length !== 1 || !runs.includes(run)) continue
    const a = bounds(run)
    let best, distance = Infinity
    for (const other of runs) {
      if (other === run || other.length >= 8) continue
      const b = bounds(other)
      const dx = Math.abs(a.x + a.width / 2 - b.x - b.width / 2)
      const dy = Math.abs(a.y + a.height / 2 - b.y - b.height / 2)
      const gapX = Math.max(0, dx - (a.width + b.width) / 2)
      const gapY = Math.max(0, dy - (a.height + b.height) / 2)
      if (gapY > 100 || (gapX > 220 && dy > 80) || (gapX > 15 && gapY > 38)) continue
      // A large visual sample opposite its caption belongs on the same stop.
      const sameRow = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
      const across = sameRow > 0.6 * Math.min(a.height, b.height)
      const score = (across ? gapX * 0.25 : gapX) + gapY * 2 + (dx + dy) * 0.15
      if (score < distance) { best = other; distance = score }
    }
    if (!best) continue
    runs.splice(runs.indexOf(run), 1)
    best.push(run[0])
    best.sort((a, b) => a.sbPart.index - b.sbPart.index)
  }

  // Keep the supplied order for equally sized labels (e.g. stations on a loop).
  runs.sort((a, b) => a[0].sbPart.index - b[0].sbPart.index)
  return runs.map((run, index) => {
    const ids = run.map(o => String(o.id))
    const focus = bounds(run)
    const lead = run.find(o => !number(o) && heading(o)) || run.find(o => !number(o)) || run[0]
    const facts = ids.flatMap(id => factsOfNote.get(id) || [])
    // Include a margin for the illustration on both sides of the label, and
    // enough height to avoid a very deep zoom on a single short word.
    const padX = Math.max(0, (group.box.width * 0.44 - focus.width) / 2, group.box.width * 0.08)
    const padY = Math.max(0, (group.box.height * 0.2 - focus.height) / 2, group.box.height * 0.025)
    const x = Math.max(group.box.x, focus.x - padX)
    const y = Math.max(group.box.y, focus.y - padY)
    const width = Math.min(group.box.x + group.box.width, focus.x + focus.width + padX) - x
    const height = Math.min(group.box.y + group.box.height, focus.y + focus.height + padY) - y
    return { ...group, key: group.key + '-' + index, ids, facts, box: { x, y, width, height },
      heading: String(lead.text).trim().slice(0, 120), art: art.map(o => String(o.id)) }
  })
}

/**
 * The slate's section groups as they are now: [{ key, section, ids, box, facts, heading }] in reading order (top to
 * bottom, then left to right), and the page: { ids, box } (every note, the backdrop too).
 */
export function sectionGroups(slate) {
  const groups = new Map()
  // each note's facts: its cite, else (an engine before cite) the provenance's facts the note shows
  const factsOfNote = new Map()
  citesOf(slate).forEach(({ noteIds = [], ...fact }) => noteIds.forEach((id) => {
    if (!factsOfNote.has(String(id))) factsOfNote.set(String(id), [])
    factsOfNote.get(String(id)).push(fact)
  }))
  const sectionOf = (o) => (typeof o.sbPart?.section === 'string' && o.sbPart.section ? o.sbPart.section : null)
  const all = (slate?.nodes || []).map((node) => node?.options || {}).filter((o) => o.id !== undefined && o.id !== null)
  const notes = all.filter((o) => !isBackdrop(o))
  // a stored part's section names its engine group (the notes that carry both): a note with only one of the two joins it
  const groupOfSection = new Map()
  notes.forEach((o) => {
    const section = sectionOf(o)
    if (section && typeof o.groupId === 'string' && o.groupId && !groupOfSection.has(section)) groupOfSection.set(section, o.groupId)
  })
  notes.forEach((o) => {
    const section = sectionOf(o)
    const key = (typeof o.groupId === 'string' && o.groupId) || (section && groupOfSection.get(section)) || (section && `part:${section}`)
    if (!key) return
    if (!groups.has(key)) groups.set(key, { key, section: section || sectionOfGroupId(key), ids: [], boxes: [], facts: [], heading: '' })
    const group = groups.get(key)
    if (section && group.section !== section && group.section === sectionOfGroupId(key)) group.section = section
    group.ids.push(String(o.id))
    group.boxes.push(boxOf(o))
    ;(factsOfNote.get(String(o.id)) || []).forEach((fact) => { if (fact?.id && !group.facts.some((f) => f.id === fact.id)) group.facts.push(fact) })
    if (!group.heading && (o.sbPart?.slot === 'heading' || o.sbPart?.slot === 'title')) group.heading = String(o.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 120)
  })
  const list = [...groups.values()].map(({ boxes, ...g }) => ({ ...g, box: union(boxes) })).filter((g) => g.box)
  list.sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x)
  const byId = new Map(notes.map(o => [String(o.id), o]))
  const stops = list.flatMap(g => posterStops(g, g.ids.map(id => byId.get(id)), factsOfNote))
  return { groups: stops, page: { ids: all.map((o) => String(o.id)), box: union(all.map(boxOf)) } }
}

/**
 * → the deck the presenter plays (version 5: steps with layout, box, lit, own, camera, reveal, duration, kicker,
 * narrative, nodeIds, speakerNotes) and its speakerNotes, or null when the slate has no section groups.
 * options: { style } a presentation style ref to play in (default the theme's presentStyle); { deck } a deck saved with
 * the slate (the library content's) to play as it is.
 * `record` is not read (kept for callers written before: the slate is the infographic).
 */
export function composeInfographicDeck(_record, slate, options = {}) {
  if (options.deck && Array.isArray(options.deck.steps) && options.deck.steps.length) return options.deck
  const { groups, page } = sectionGroups(slate)
  const played = groups.filter((g) => !FRAMED_WITH_PAGE.has(g.section))
  if (!played.length || !page.box) return null
  const look = provenanceOf(slate)
  let presentStyle = null
  try { presentStyle = look?.styleId ? styleFor(look.styleId)?.presentStyle : null } catch { presentStyle = null }
  const style = cleanStyleRef(options.style || presentStyle || 'editorial')
  const content = look?.content || {}
  const steps = []
  const said = []
  const push = (step, speak) => {
    steps.push({ own: [], hide: [], reveal: 'fade', ...step })
    said.push(speak || '')
  }

  push({
    layout: 'cover', box: page.box, lit: 'all', camera: { fill: 0.94, roll: 0 }, duration: 4200,
    kicker: content.kicker || '', narrative: content.keyMessage || '', nodeIds: page.ids,
  }, [content.title || slate?.options?.name, content.keyMessage].filter(Boolean).join('. ').replace(/\.\./g, '.'))

  // More groups than a deck plays: the smallest join the step before them.
  const sections = played.map((g) => ({ ...g }))
  while (sections.length > MAX_INFOGRAPHIC_STEPS - 2) {
    const at = sections.reduce((best, g, i) => (i > 0 && g.ids.length < sections[best].ids.length ? i : best), 1)
    const [gone] = sections.splice(at, 1)
    const into = sections[at - 1]
    sections[at - 1] = { ...into, ids: [...into.ids, ...gone.ids], box: union([into.box, gone.box]), facts: [...into.facts, ...gone.facts], heading: into.heading || gone.heading }
  }
  sections.forEach((g) => push({
    layout: 'group', box: g.box, lit: g.ids, own: [],
    camera: { fill: 0.86, roll: 0 }, duration: g.art ? 4800 : 3400, reveal: 'fade',
    kicker: g.heading, narrative: g.heading, nodeIds: g.ids,
  }, g.facts.map(factLine).join(' ')))

  const used = played.flatMap((g) => g.facts).filter((f, i, list) => list.findIndex((u) => u.id === f.id) === i)
  push({
    layout: 'finale', box: page.box, lit: 'all', camera: { fill: 0.94, roll: 0, via: 'overview' }, duration: 4600,
    kicker: '', narrative: content.keyMessage || '', nodeIds: page.ids,
  }, used.length ? `Sources. ${used.map(factLine).join(' ')}` : '')

  // Keep the artwork visible without counting a full-page shape as a lit row
  // (that would light every label). The overview and each caption fit as a unit.
  const decor = [...new Set(played.flatMap(group => group.art || []))]
  steps.forEach((step, i) => {
    step.speakerNotes = said[i] || ''
    if (decor.length) step.camera.fitFrame = true
  })
  const speakerNotes = keepNotes(steps, said)
  return { version: BAKED_DECK_VERSION, style, decor, steps, speakerNotes, infographic: true }
}

/** Whether a slate is played with this composer: it holds section groups (an infographic slate). */
export const isInfographicSlate = (slate) => Boolean(slate?.options?.infographic) && sectionGroups(slate).groups.length > 0
