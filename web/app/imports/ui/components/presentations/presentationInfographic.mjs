// Present for infographics (owner AppA, A6): an infographic slate plays section by section.
// See docs/infographics-contract.md §6.
//
// cover (the whole page) → one camera flight per section with a build per mark (bars, the ring's
// arc, segments and funnel bands come in one after another; steps and events reveal in order) →
// bigNumber per stat item → compare for comparison → trace for process, timeline and funnel →
// finale (the whole page again, sources). Speaker notes come from the fact sheet, each number with
// its source. The theme's presentStyle is the deck's style (its camera motion, never its look).
//
// The deck is a played deck of the slate's own notes (presentationBake.mjs, version 5): the
// infographic is already designed, so nothing is restyled and nothing is added. Each step frames a
// box on the canvas, lights the section's notes, and reveals its marks (`own`) once the camera
// lands, in build order (livePresenter.mjs reveal).
import { BAKED_DECK_VERSION } from './presentationBake.mjs'
import { cleanStyleRef } from './presentationStyles.mjs'
import { keepNotes } from '../../../api/common/speaker-notes.mjs'
import { KINDS } from '../../../api/common/infographics/components/index.mjs'
import { bindingOf, factMap, factsOf, readRecord } from '../../../api/common/infographics/model.mjs'
import { themeFor } from '../../../api/common/infographics/compile.mjs'

/** The most steps an infographic deck plays (KPI steps merge into one when there are more). */
export const MAX_INFOGRAPHIC_STEPS = 16

const union = (boxes) => {
  const list = boxes.filter(Boolean)
  if (!list.length) return null
  const x = Math.min(...list.map((b) => b.x))
  const y = Math.min(...list.map((b) => b.y))
  return { x, y, width: Math.max(...list.map((b) => b.x + b.width)) - x, height: Math.max(...list.map((b) => b.y + b.height)) - y }
}
const boxOfOptions = (o) => ({ x: Number(o.xPos ?? o.x) || 0, y: Number(o.yPos ?? o.y) || 0, width: Number(o.width) || 0, height: Number(o.height) || 0 })
const fromRecordBox = (b) => (b ? { x: b.x, y: b.y, width: b.w, height: b.h } : null)

/** One fact as a speaker says it: the number, what it is, and where it is from. */
export function factLine(fact) {
  if (!fact) return ''
  const source = fact.source || {}
  let from
  if (fact.status === 'computed' || source.kind === 'computed') from = `Worked out: ${source.method || 'from other figures'}.`
  else if (fact.status === 'unsourced' || source.kind === 'none') from = fact.approved ? 'No source; the author approved it.' : 'No source yet: needs your OK before you present it.'
  else from = `Source: ${[source.title, source.ref && source.ref !== source.title ? source.ref : null].filter(Boolean).join(', ') || source.kind}.`
  return `${fact.display}: ${fact.text}. ${from}`
}

/** The slate's infographic notes by section: sectionId → [{ id, slot, index, box }]. */
function notesBySection(record, slate) {
  const out = new Map()
  for (const node of slate?.nodes || []) {
    const o = node?.options || {}
    const binding = bindingOf(record, o)
    if (!binding) continue
    if (!out.has(binding.sectionId)) out.set(binding.sectionId, [])
    out.get(binding.sectionId).push({ id: String(o.id), slot: binding.slot, index: binding.index, box: boxOfOptions(o) })
  }
  return out
}

/** The sections in the order the page shows them (top to bottom, left to right). */
function sectionOrder(record, content) {
  const placed = Object.entries(record.sections || {})
  const kindOf = new Map((content.sections || []).map((s) => [s.id, s]))
  return placed
    .map(([id, s]) => ({ id, box: s.box, section: kindOf.get(id) || { id, kind: id === 'title' ? 'title' : id === 'footer' ? 'footer' : null, data: {} } }))
    .filter((s) => s.section.kind)
    .sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x)
}

/**
 * → the deck the presenter plays (version 5: steps with layout, box, lit, own, camera, reveal,
 * duration, kicker, narrative, nodeIds, speakerNotes) and its speakerNotes (speaker-notes.mjs
 * keepNotes: one entry per step that has words), or null when the slate holds no infographic.
 * options: { style } a presentation style ref to play in (default the theme's presentStyle).
 */
export function composeInfographicDeck(record, slate, options = {}) {
  const rec = record || readRecord(slate)
  if (!rec?.content) return null
  const content = rec.content
  const facts = factMap(content)
  const notes = notesBySection(rec, slate)
  if (!notes.size) return null
  const theme = themeFor(rec.themeId)
  const style = cleanStyleRef(options.style || theme.presentStyle || 'editorial')
  const allIds = [...notes.values()].flat().map((n) => n.id)
  const frameBox = fromRecordBox(rec.frame?.box) || union([...notes.values()].flat().map((n) => n.box))
  const steps = []
  const said = []
  const push = (step, speak) => {
    steps.push({ own: [], hide: [], reveal: 'fade', ...step })
    said.push(speak || '')
  }

  // Cover: the whole page as designed.
  push({
    layout: 'cover', box: frameBox, lit: 'all', camera: { fill: 0.94, roll: 0 }, duration: 4200,
    kicker: content.kicker || '', narrative: content.keyMessage || '', nodeIds: allIds,
  }, [content.title, content.keyMessage].filter(Boolean).join('. ').replace(/\.\./g, '.'))

  for (const { id, box, section } of sectionOrder(rec, content)) {
    const kind = KINDS[section.kind]
    if (!kind || ['title', 'footer', 'legend'].includes(section.kind)) continue
    const own = notes.get(id) || []
    if (!own.length) continue
    const sectionBox = fromRecordBox(box) || union(own.map((n) => n.box))
    const ids = own.map((n) => n.id)
    const byKey = new Map(own.map((n) => [`${n.slot}-${n.index}`, n]))
    const parts = own.map((n) => ({ ...n }))
    const planned = kind.present ? kind.present(section, parts) : [{ layout: 'group', parts, build: [] }]
    const sectionFacts = factsOf(section).map((f) => facts.get(f)).filter(Boolean)
    planned.forEach((p, k) => {
      const lit = [...new Set([...(p.parts || []).map((n) => n.id), ...own.filter((n) => ['card', 'heading'].includes(n.slot)).map((n) => n.id)])]
      const build = (p.build || []).map((n) => byKey.get(`${n.slot}-${n.index}`)?.id).filter(Boolean)
      let stepBox = sectionBox
      let speak = sectionFacts.map(factLine).join(' ')
      let narrative = section.heading || ''
      if (p.layout === 'bigNumber') {
        const item = section.data?.items?.[p.number]
        const fact = item?.value ? facts.get(item.value.fact) : null
        stepBox = union((p.parts || []).map((n) => n.box)) || sectionBox
        narrative = fact ? `${fact.display} ${item.label}` : item?.label || narrative
        speak = fact ? factLine(fact) : ''
      }
      if (section.kind === 'hero') {
        const chips = [...notes.entries()].filter(([sid]) => (content.sections || []).find((s) => s.id === sid)?.kind === 'callout')
        const chipIds = chips.flatMap(([, list]) => list.map((n) => n.id))
        push({
          layout: 'hero', box: sectionBox, lit: [...ids, ...chipIds], own: chipIds, camera: { fill: 0.9, roll: 0 }, duration: 3600,
          kicker: '', narrative: '', nodeIds: [...ids, ...chipIds],
        }, chips.map(([sid]) => (content.sections || []).find((s) => s.id === sid)?.data?.text).filter(Boolean).join('. '))
        return
      }
      if (section.kind === 'callout') return
      push({
        layout: p.layout, box: stepBox, lit, own: build, camera: { fill: p.layout === 'bigNumber' ? 0.7 : 0.86, roll: 0 },
        duration: 3200 + Math.min(4, build.length) * 400, reveal: build.length > 1 ? 'stagger' : 'fade',
        kicker: k === 0 ? section.heading || '' : '', narrative, nodeIds: ids,
      }, speak)
    })
  }

  // More steps than a deck plays: the big numbers of a section become one step.
  while (steps.length > MAX_INFOGRAPHIC_STEPS - 1) {
    const at = steps.findIndex((s, i) => s.layout === 'bigNumber' && steps[i + 1]?.layout === 'bigNumber')
    if (at < 0) break
    const a = steps[at]
    const b = steps[at + 1]
    steps.splice(at, 2, { ...a, box: union([a.box, b.box]), lit: [...new Set([...a.lit, ...b.lit])], own: [...a.own, ...b.own], narrative: [a.narrative, b.narrative].join(' · ') })
    said.splice(at, 2, [said[at], said[at + 1]].filter(Boolean).join(' '))
  }
  steps.splice(MAX_INFOGRAPHIC_STEPS - 1)
  said.splice(MAX_INFOGRAPHIC_STEPS - 1)

  // Finale: the whole page again, with every source.
  const used = [...new Set((content.sections || []).flatMap(factsOf))].map((f) => facts.get(f)).filter(Boolean)
  push({
    layout: 'finale', box: frameBox, lit: 'all', camera: { fill: 0.94, roll: 0, via: 'overview' }, duration: 4600,
    kicker: '', narrative: content.keyMessage || '', nodeIds: allIds,
  }, used.length ? `Sources. ${used.map(factLine).join(' ')}` : '')

  steps.forEach((step, i) => { step.speakerNotes = said[i] || '' })
  const speakerNotes = keepNotes(steps, said)
  return { version: BAKED_DECK_VERSION, style, decor: [], steps, speakerNotes, infographic: true }
}

/** Whether a slate holds an infographic Present should play with this composer. */
export const isInfographicSlate = (slate) => Boolean(readRecord(slate))
