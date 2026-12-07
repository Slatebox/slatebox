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
const boxOf = (o) => ({ x: Number(o.xPos ?? o.x) || 0, y: Number(o.yPos ?? o.y) || 0, width: Number(o.width) || 0, height: Number(o.height) || 0 })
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

/**
 * The slate's section groups as they are now: [{ key, section, ids, box, facts, heading }] in reading order (top to
 * bottom, then left to right), and the page: { ids, box } (every note, the backdrop too).
 */
export function sectionGroups(slate) {
  const groups = new Map()
  const all = []
  const notes = []
  // each note's facts: its cite, else (an engine before cite) the provenance's facts the note shows
  const factsOfNote = new Map()
  for (const fact of citesOf(slate)) {
    const { noteIds = [], ...one } = fact
    for (const id of noteIds) {
      if (!factsOfNote.has(String(id))) factsOfNote.set(String(id), [])
      factsOfNote.get(String(id)).push(one)
    }
  }
  // a stored part's section names its engine group (the notes that carry both): a note with only one of the two joins it
  const groupOfSection = new Map()
  for (const node of slate?.nodes || []) {
    const o = node?.options || {}
    if (o.id === undefined || o.id === null) continue
    all.push({ id: String(o.id), box: boxOf(o) })
    if (isBackdrop(o)) continue
    notes.push(o)
    const section = typeof o.sbPart?.section === 'string' && o.sbPart.section ? o.sbPart.section : null
    if (section && typeof o.groupId === 'string' && o.groupId && !groupOfSection.has(section)) groupOfSection.set(section, o.groupId)
  }
  for (const o of notes) {
    const section = typeof o.sbPart?.section === 'string' && o.sbPart.section ? o.sbPart.section : null
    const key = (typeof o.groupId === 'string' && o.groupId) || (section && groupOfSection.get(section)) || (section && `part:${section}`)
    if (!key) continue
    if (!groups.has(key)) groups.set(key, { key, section: section || sectionOfGroupId(key), ids: [], boxes: [], facts: [], heading: '' })
    const group = groups.get(key)
    if (section && group.section !== section && group.section === sectionOfGroupId(key)) group.section = section
    group.ids.push(String(o.id))
    group.boxes.push(boxOf(o))
    for (const fact of factsOfNote.get(String(o.id)) || []) if (fact?.id && !group.facts.some((f) => f.id === fact.id)) group.facts.push(fact)
    if (!group.heading && (o.sbPart?.slot === 'heading' || o.sbPart?.slot === 'title')) group.heading = String(o.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 120)
  }
  const list = [...groups.values()].map(({ boxes, ...g }) => ({ ...g, box: union(boxes) })).filter((g) => g.box)
  list.sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x)
  return { groups: list, page: { ids: all.map((n) => n.id), box: union(all.map((n) => n.box)) } }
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
  let sections = played.map((g) => ({ ...g }))
  while (sections.length > MAX_INFOGRAPHIC_STEPS - 2) {
    let at = 1
    for (let i = 1; i < sections.length; i++) if (sections[i].ids.length < sections[at].ids.length) at = i
    const [gone] = sections.splice(at, 1)
    const into = sections[at - 1]
    sections[at - 1] = { ...into, ids: [...into.ids, ...gone.ids], box: union([into.box, gone.box]), facts: [...into.facts, ...gone.facts], heading: into.heading || gone.heading }
  }
  for (const g of sections) {
    push({
      layout: 'group', box: g.box, lit: g.ids, own: [], camera: { fill: 0.86, roll: 0 }, duration: 3400, reveal: 'fade',
      kicker: g.heading, narrative: g.heading, nodeIds: g.ids,
    }, g.facts.map(factLine).join(' '))
  }

  const used = []
  for (const g of played) for (const f of g.facts) if (!used.some((u) => u.id === f.id)) used.push(f)
  push({
    layout: 'finale', box: page.box, lit: 'all', camera: { fill: 0.94, roll: 0, via: 'overview' }, duration: 4600,
    kicker: '', narrative: content.keyMessage || '', nodeIds: page.ids,
  }, used.length ? `Sources. ${used.map(factLine).join(' ')}` : '')

  steps.forEach((step, i) => { step.speakerNotes = said[i] || '' })
  const speakerNotes = keepNotes(steps, said)
  return { version: BAKED_DECK_VERSION, style, decor: [], steps, speakerNotes, infographic: true }
}

/** Whether a slate is played with this composer: it holds section groups (an infographic slate). */
export const isInfographicSlate = (slate) => Boolean(slate?.options?.infographic) && sectionGroups(slate).groups.length > 0
