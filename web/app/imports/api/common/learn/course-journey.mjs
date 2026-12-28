// Course camera journeys (owner, 2026-12-05: "before we go to the video right away, seems like there is more to pan and
// zoom around on these slides? that should be of course up to the slatebox agent when creating the course too"). A
// course is one living slate, and the learner moves through it as a guided journey: an overview of the whole course,
// zooming into an era, panning along its timeline of moments, pushing into a paper or a quote for a detail, pulling back
// to show how it connects, and only then the question. Pure: the compiler (course-compile.mjs) plans the beats, the
// quality gate (course-quality.mjs journeyItems) measures them, the presenter (livePresenter.mjs, learn mode) plays them.
//
// A tour stop may carry `beats`, an ordered list; a stop without them plays one implicit rest beat (decks compiled
// before camera 2 play exactly as they did). Exactly one beat is the stop's REST: today's framing, where its boards take
// answers, its gate holds Next and the matte may show. Beats before it are the approach, beats after it (after: true)
// the follow-through, behind the gate.
//
//   Beat { id, move, reason, box, rest?, after?, region?, path?: [box], through?: box, fill?, focus?: [box], dim?,
//          deep?, duration?, phone?: false }
//   move    overview | zoom | pan | push | pull | hold | drill
//   reason  context | compare | follow | detail | connect | arrive   (required: a move earns its place)
//   focus   the boxes that stay lit (every note whose middle is in one of them); everything else at `dim`. No focus:
//           every note lit (the rest of a stop, an overview of the whole course).
//
// A script step may write its own journey (journey.before / journey.after: preset names or { move, target, reason }),
// aimed at named regions (course-regions.mjs); without one, defaultJourney() picks one. A script sets `camera: 2` to
// have journeys at all: a version published before keeps its tour as it was.
import { framed, grown, holdsMiddle, iou, regionKey, regionMap, unionOf } from './course-regions.mjs'

export const JOURNEY_MOVES = Object.freeze(['overview', 'zoom', 'pan', 'push', 'pull', 'hold', 'drill'])
export const JOURNEY_REASONS = Object.freeze(['context', 'compare', 'follow', 'detail', 'connect', 'arrive'])
/** The presets an author (or the agent) names: what each does, and the reason it carries. */
export const JOURNEY_PRESETS = Object.freeze({
  overview: 'frame the whole course map (context)',
  'enter-era': 'out over the spine, then in to the era\'s frame (arrive)',
  walk: 'pan along the era\'s rail from the last moment to this one (follow)',
  inspect: 'push into the moment\'s paper or quote (detail)',
  connect: 'pull back to the moment and the moments it builds on, the threads lit (connect)',
  compare: 'hold on the before and after, lighting each in turn (compare)',
  'question-in-context': 'pull back to the question and the moment it tests together (connect)',
  'reveal-in-context': 'after the answer: pull back to where the truth lives, the moment or the era\'s rail (connect)',
})
/** The targets a move aims at, relative to its step (and the forms naming another region). */
export const JOURNEY_TARGETS = Object.freeze(['course', 'spine', 'era', 'rail', 'pin', 'moment', 'specimen', 'quote', 'beforeAfter', 'cluster', 'station'])
const NAMED_TARGET = /^(era|moment|pin|thread):[A-Za-z0-9][A-Za-z0-9_-]{0,63}$|^pins:[A-Za-z0-9_-]+(,[A-Za-z0-9_-]+){1,5}$/
export const JOURNEY_LIMITS = Object.freeze({ before: 3, after: 2, autoMs: 6000, pressRatio: 1.8, cutShare: 0.35, durationMin: 600, durationMax: 4000, scaleStep: 8, pushStep: 60, same: 0.8 })
/** How much of the screen a move's frame fills (a push comes closest). */
export const MOVE_FILL = Object.freeze({ overview: 0.94, zoom: 0.88, pan: 0.86, push: 0.8, pull: 0.9 })
/** How much of the screen a push into a moment's paper or code fills: it is read there, its sheet's edge is the margin. */
export const PAPER_FILL = 0.94
/** Moves a phone plays (v1: the rest and push-ins; a phone frames its own column, so wide moves are skipped there). */
export const PHONE_MOVES = Object.freeze(['push', 'hold'])
const DIM = 0.3
const BUILDS_ON_MAX = 3

const plain = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v)
const text = (v) => (typeof v === 'string' ? v.trim() : '')
const wordCount = (v) => (text(v).match(/\S+/g) || []).length

// ---- the script's own fields ---------------------------------------------------------------------------------------

/** What a step's buildsOn names: [{ id, label? }] (a plain id is { id }). */
export function buildsOnList(step) {
  return (Array.isArray(step?.buildsOn) ? step.buildsOn : []).map((b) => (typeof b === 'string' ? { id: b } : plain(b) ? { id: String(b.id || ''), ...(text(b.label) && { label: text(b.label) }) } : null)).filter((b) => b?.id)
}

/**
 * The journey fields of a script, checked: camera (2 or absent), each step's journey (presets, moves, targets and
 * reasons by name, at most JOURNEY_LIMITS.before / after) and each exhibit's buildsOn (other exhibits, short labels).
 * `bad(code, message, stepId)` collects problems as validateScript does.
 */
export function journeyProblems(script, bad) {
  if (script.camera !== undefined && script.camera !== 2) bad('camera', 'camera is 2 (camera journeys across the slate) or left out.')
  const steps = Array.isArray(script.steps) ? script.steps.filter(plain) : []
  const exhibits = new Set(steps.filter((s) => s.kind === 'exhibit').map((s) => s.id))
  for (const step of steps) {
    const where = String(step.id || 'a step')
    if (step.buildsOn !== undefined) {
      const list = buildsOnList(step)
      if (step.kind !== 'exhibit') bad('builds_on', `${where}: only an exhibit builds on other moments (buildsOn).`, step.id)
      else if (!Array.isArray(step.buildsOn) || list.length !== step.buildsOn.length || list.length > BUILDS_ON_MAX) bad('builds_on', `${where}: buildsOn lists 1 to ${BUILDS_ON_MAX} exhibits, each an id or { id, label }.`, step.id)
      else {
        for (const b of list) {
          if (b.id === step.id || !exhibits.has(b.id)) bad('builds_on', `${where}: buildsOn names ${b.id}, which is not another exhibit of this course.`, step.id)
          if (b.label && (wordCount(b.label) > 4 || b.label.length > 40)) bad('builds_on', `${where}: a thread's label is 4 words or fewer.`, step.id)
        }
      }
    }
    if (step.journey === undefined) continue
    const j = step.journey
    if (!plain(j)) { bad('journey', `${where}: journey is { before?, after?, skip? }.`, step.id); continue }
    for (const key of Object.keys(j)) if (!['before', 'after', 'skip'].includes(key)) bad('journey', `${where}: journey has before, after or skip, not ${key}.`, step.id)
    if (j.skip !== undefined && j.skip !== true) bad('journey', `${where}: journey.skip is true or left out.`, step.id)
    for (const part of ['before', 'after']) {
      if (j[part] === undefined) continue
      const max = JOURNEY_LIMITS[part]
      if (!Array.isArray(j[part]) || j[part].length > max) { bad('journey', `${where}: journey.${part} lists at most ${max} moves.`, step.id); continue }
      for (const move of j[part]) moveProblem(move, part, where, step, bad)
    }
  }
}

function moveProblem(move, part, where, step, bad) {
  if (typeof move === 'string') {
    if (!Object.hasOwn(JOURNEY_PRESETS, move)) bad('journey', `${where}: journey.${part} names ${move}, which is not a preset (${Object.keys(JOURNEY_PRESETS).join(', ')}).`, step.id)
    if (part === 'before' && move === 'reveal-in-context') bad('journey', `${where}: reveal-in-context plays after the answer (journey.after).`, step.id)
    return
  }
  if (!plain(move)) { bad('journey', `${where}: each move is a preset name or { move, target, reason }.`, step.id); return }
  if (!JOURNEY_MOVES.includes(move.move) || move.move === 'drill') bad('journey', `${where}: a move is one of ${JOURNEY_MOVES.filter((m) => m !== 'drill').join(', ')}.`, step.id)
  if (!JOURNEY_REASONS.includes(move.reason)) bad('journey', `${where}: every move says why it moves (reason: ${JOURNEY_REASONS.join(', ')}).`, step.id)
  if (move.move !== 'hold' && !(JOURNEY_TARGETS.includes(move.target) || NAMED_TARGET.test(String(move.target || '')))) bad('journey', `${where}: journey target '${move.target}' is not a region (${JOURNEY_TARGETS.join(', ')}, era:<id>, moment:<id>, pin:<id>, thread:<id>, pins:<id>,<id>).`, step.id)
  if (move.duration !== undefined && !(Number.isFinite(move.duration) && move.duration >= JOURNEY_LIMITS.durationMin && move.duration <= JOURNEY_LIMITS.durationMax)) bad('journey', `${where}: a move's duration is ${JOURNEY_LIMITS.durationMin} to ${JOURNEY_LIMITS.durationMax} ms.`, step.id)
}

/** The journey rules as plain lines for the course builder's prompt (the same tables the compiler and the gate use). */
export function journeyPromptText() {
  const presets = Object.entries(JOURNEY_PRESETS).map(([name, said]) => `${name}: ${said}`).join('; ')
  return `Courses are journeys across one slate: the learner pans and zooms through it, so the camera reveals context before a question, never cuts from box to box. On any step you may set journey.before and journey.after (at most ${JOURNEY_LIMITS.before} before, ${JOURNEY_LIMITS.after} after, after plays once the question is answered; a part you leave out keeps its default) using these presets: ${presets}. Every move must reveal context, compare, or follow a thread; never re-frame the same thing. Put a question in context before asking it. A guess (a prediction or an estimate) is a question too: it comes right after the moment that teaches its answer, never before it. On an exhibit, buildsOn names up to ${BUILDS_ON_MAX} earlier moments it builds on (the titles of earlier exhibits; a label of 4 words or fewer): they are drawn as threads between the moments. If unsure, leave journey out: the defaults use the canvas.`
}

// ---- planning a tour's beats -------------------------------------------------------------------------------------

/** A stop's beats (its implicit rest when it has none). */
export function beatsOf(stop) {
  return Array.isArray(stop?.beats) && stop.beats.length ? stop.beats : [{ id: 'rest', move: stop?.deep ? 'push' : 'zoom', reason: 'arrive', rest: true, box: stop?.box }]
}
/** The index of a stop's rest beat. */
export const restIndex = (beats) => Math.max(0, beats.findIndex((b) => b.rest))

/** Where a stop sits on its slate: its section, its exhibit and the regions around it. */
function placeOf(stop, R, scriptStep, exhibitOfPath) {
  const sections = [...R.values()].filter((r) => r.kind === 'section')
  const section = sections.find((r) => holdsMiddle(r.box, stop.box)) || null
  const head = section ? section.id.slice('section:'.length) : null
  const s = scriptStep.get(stop.id) || scriptStep.get(String(stop.id).split('~')[0]) || null
  let exhibit = null
  // a part drawn on its own (a station that stands alone, a loose video) belongs to no moment, whatever it reads for
  const own = R.get(`station:${regionKey(stop.id)}`) || R.get(`station:${String(stop.id).split('~')[0]}`) || R.get(`video:${stop.id}`) || R.get(`artifact:${stop.id}`)
  if (s?.kind === 'exhibit') exhibit = s.id
  else if (own) exhibit = own.of || null
  else if (s?.pathStepId && exhibitOfPath.has(s.pathStepId) && s.kind !== 'eraCheck' && s.kind !== 'chapter') exhibit = exhibitOfPath.get(s.pathStepId)
  return { section, head, s, exhibit, rail: head ? R.get(`rail:${head}`) || null : null }
}

/** A box framed with what lies around it (a pin alone is a dot), kept within `within` across where it can be. */
function pinView(pin, rail, within = null) {
  const b = framed(grown(pin.box, 120), { min: Math.min(rail ? rail.box.width : 4800, 4800) })
  if (!within || b.width >= within.width) return b
  const x = Math.min(Math.max(b.x, within.x), within.x + within.width - b.width)
  return { ...b, x }
}

/** Why an explicit move's target found nothing on the slate, in the author's words. */
const MISSING = Object.freeze({
  specimen: 'this moment has no paper', quote: 'this moment has no quote', beforeAfter: 'this moment has no before and after', cluster: 'this moment has no paper or quote',
  pin: 'its era has no rail (an era needs two moments)', rail: 'its era has no rail (an era needs two moments)', moment: 'this step stands under no moment', spine: 'the course has no map (a course on several slates)',
})
const missingWords = (target) => MISSING[target] || (String(target).startsWith('thread:') ? 'there is no thread between those moments (buildsOn)' : 'the slate has no such region')

/**
 * The beats of every stop of a compiled tour (script `camera: 2`), in place: each stop gets `beats` when it has more
 * than its rest (or its rest flies through the spine). `slates` carry their regions. → the problems: an explicit move
 * aimed at a region this slate does not have ({ code: 'journey_target', stepId, message }).
 */
export function planJourneys(script, tour, slates) {
  const bySlate = new Map(slates.map((s) => [s.key, regionMap(s.regions || [])]))
  const scriptStep = new Map((script.steps || []).map((s) => [s.id, s]))
  const exhibitOfPath = new Map()
  for (const s of script.steps || []) if (s.kind === 'exhibit' && !exhibitOfPath.has(s.pathStepId)) exhibitOfPath.set(s.pathStepId, s.id)
  const seen = new Set() // exhibits already visited, in tour order
  let frame = null // the box the camera rests on last
  let focus = null // and what it lit there
  let lastExhibit = null // { id, head } of the last exhibit visited
  const firstMomentEra = (script.steps || []).find((s) => s.kind === 'exhibit')?.era || null
  const problems = []
  tour.steps.forEach((stop, i) => {
    const R = bySlate.get(stop.slate) || new Map()
    const place = placeOf(stop, R, scriptStep, exhibitOfPath)
    // a question standing on its own after a moment of its era tests that moment: it is framed with it
    if (!place.exhibit && INTERACTIVE.has(stop.kind) && stop.kind !== 'eraCheck' && lastExhibit && lastExhibit.head === place.head) place.exhibit = lastExhibit.id
    const ctx = { stop, i, R, place, prev: tour.steps[i - 1] || null, next: tour.steps[i + 1] || null, frame, focus, seen, lastExhibit, scriptStep, firstMomentEra, slates, problems }
    const own = place.s && place.s.id === stop.id ? place.s.journey : undefined
    // a journey written for one part keeps the defaults for the other (an agent that adds a connect after a moment
    // still walks to it: the canvas items would otherwise fail on a walk the author never meant to remove)
    const fallback = own?.skip || (own?.before && own?.after) ? null : defaultJourney(ctx)
    const plan = own?.skip ? { before: [], after: [] } : own ? { before: own.before || fallback.before, after: own.after || fallback.after } : fallback
    const beats = resolveBeats(plan, ctx)
    if (beats.length > 1 || beats[0].through) stop.beats = beats
    frame = beats[beats.length - 1].box
    focus = beats[beats.length - 1].focus || null
    if (place.s?.kind === 'exhibit' && place.s.id === stop.id) { seen.add(place.s.id); lastExhibit = { id: place.s.id, head: place.head } }
  })
  return problems
}

/**
 * A lesson longer than one page (course-compile.mjs roomCell: a stop's `pages`) goes on page by page right after its rest,
 * before anything else its journey shows: one beat a page, read as closely as the first. In place: `pages` becomes beats.
 */
export function turnPages(tour) {
  for (const stop of tour.steps) {
    const { pages, ...rest } = stop
    if (!pages) continue
    delete stop.pages
    if (!pages.length) continue
    const beats = rest.beats || [{ id: 'rest', move: 'zoom', reason: 'arrive', rest: true, box: rest.box }]
    const at = restIndex(beats)
    const turned = pages.map((box, i) => ({ id: `page-${i + 2}`, move: 'pan', reason: 'detail', page: true, box, fill: stop.camera?.fill ?? PAPER_FILL, after: true, phone: false }))
    stop.beats = [...beats.slice(0, at + 1), ...turned, ...beats.slice(at + 1)]
  }
  return tour
}

const INTERACTIVE = new Set(['poll', 'confidence', 'predict', 'check', 'reflect', 'eraCheck', 'timeline', 'estimate', 'spectrum', 'rank', 'tree', 'pipeline'])
const REVEALS = new Set(['timeline', 'estimate', 'predict'])

/**
 * The journey a stop takes when its step writes none (the grammar): the course opens on its cover and pulls back over
 * the whole map; an era is entered out over the spine; a moment is walked to along its era's rail, its paper or quote
 * pushed into, and pulled back from to the moments it builds on; a question is framed with the moment it tests, and an
 * estimate, a prediction or a timeline pulls back to where the truth lives once answered; an era check opens over its
 * rail; the finale over the whole course. → { before: [move], after: [move] } (moves as JOURNEY_PRESETS names or specs)
 */
export function defaultJourney(ctx) {
  const { stop, place, prev, next, R, seen } = ctx
  const before = []
  const after = []
  const kind = stop.kind
  const s = place.s
  if (stop.id === '~overview') after.push('overview')
  else if (kind === 'finale') before.push('overview')
  else if (kind === 'exhibit' && s) {
    // walked to along the rail, unless the camera already shows the room (an answer just revealed beside it)
    const room = R.get(`moment:${s.id}`)?.box
    const shown = room && ctx.frame && holdsMiddle(ctx.frame, room) && ctx.frame.width < room.width * 2.5
    if (R.get(`pin:${s.id}`) && place.rail && !shown) before.push('walk')
    const detail = R.get(`specimen:${s.id}`) || R.get(`quote:${s.id}`)
    // (the stop after it reads the same paper: not twice; it reads another source of this moment: both are read)
    const read = next && next.kind === 'artifact' ? R.get(`artifact:${next.id}`) : null
    const own = R.get(`specimen:${s.id}`)
    const reads = read?.of === s.id && (!own || ['x', 'y', 'width', 'height'].every((side) => own.box[side] === read.box[side]))
    if (detail && !reads) after.push('inspect')
    if (buildsOnList(s).some((b) => R.get(`pin:${b.id}`) || R.get(`mark:${b.id}`))) after.push('connect')
  } else if (kind === 'eraCheck' && stop.id === s?.id) {
    before.push('question-in-context')
  } else if (INTERACTIVE.has(kind) && s && stop.id === s.id) {
    const taught = place.exhibit && seen.has(place.exhibit)
    // a second question in a row under the same moment already stands in its context
    const prevOf = prev ? R.get(`station:${regionKey(prev.id)}`)?.of : null
    const sameRoom = Boolean(prevOf) && prevOf === place.exhibit
    if (taught && !sameRoom && R.get(`moment:${place.exhibit}`)) before.push('question-in-context')
    else if (!place.exhibit && isOpening(ctx) && !(prev && INTERACTIVE.has(prev.kind))) before.push('question-in-context')
    if (REVEALS.has(kind) && stop.gate) after.push('reveal-in-context')
  }
  return { before, after }
}

/** Whether a stop sits in the course's opening (before any era of moments): it has no moment of its own. */
const isOpening = (ctx) => ctx.place.s?.era && ctx.place.s.era !== ctx.firstMomentEra && !ctx.seen.size

const regionBox = (R, id) => R.get(id)?.box || null

/** A target named relative to the stop, as a box (null when the slate has no such region). */
export function targetBox(target, ctx) {
  const { R, place, stop } = ctx
  const e = place.exhibit
  switch (target) {
    case 'course': return regionBox(R, 'course')
    case 'spine': return regionBox(R, 'spine')
    case 'era': return place.section?.box || null
    case 'rail': return place.rail?.box || null
    case 'pin': return e ? regionBox(R, `pin:${e}`) : null
    case 'moment': return e ? regionBox(R, `moment:${e}`) : null
    case 'specimen': return e ? regionBox(R, `specimen:${e}`) : null
    case 'quote': return e ? regionBox(R, `quote:${e}`) : null
    case 'beforeAfter': return e ? regionBox(R, `beforeAfter:${e}`) : null
    case 'cluster': return e ? unionOf([regionBox(R, `specimen:${e}`), regionBox(R, `quote:${e}`)]) : null
    case 'station': return regionBox(R, `station:${regionKey(stop.id)}`) || regionBox(R, `check:${stop.id}`) || stop.box
    default: break
  }
  const t = String(target || '')
  if (t.startsWith('era:')) return [...R.values()].find((r) => r.kind === 'section' && r.era === t.slice(4))?.box || regionBox(R, t)
  if (t.startsWith('moment:') || t.startsWith('pin:')) return regionBox(R, t)
  if (t.startsWith('thread:')) return e ? (regionBox(R, `thread:${e}>${t.slice(7)}`) || regionBox(R, `thread:${t.slice(7)}>${e}`)) : null
  if (t.startsWith('pins:')) return unionOf(t.slice(5).split(',').map((id) => regionBox(R, `pin:${id}`) || regionBox(R, `mark:${id}`)))
  return null
}

/** A preset as the concrete moves it plays for this stop (none when the slate lacks what it needs). */
function expand(name, ctx, part) {
  const { R, place, stop, frame } = ctx
  const e = place.exhibit
  switch (name) {
    case 'overview': {
      const box = regionBox(R, 'course')
      return box ? [{ id: 'overview', move: 'overview', reason: part === 'before' && stop.kind === 'finale' ? 'connect' : 'context', box }] : []
    }
    case 'walk': {
      const pin = e && R.get(`pin:${e}`)
      if (!pin || !place.rail) return []
      const rail = place.rail
      const prior = ctx.lastExhibit?.head === place.head ? R.get(`pin:${ctx.lastExhibit.id}`) : null
      const head = { box: { x: rail.box.x, y: pin.box.y, width: pin.box.width, height: pin.box.height } }
      const from = pinView(prior || head, rail, place.section?.box)
      const to = pinView(pin, rail, place.section?.box)
      // lit: the timeline walked so far, up to and including this moment; the moments still ahead stay dim, so the pan
      // reads as following the thread to where the course now stands (the whole rail lit was the same frame every time)
      const walked = { x: rail.box.x, y: rail.box.y, width: Math.max(1, pin.box.x + pin.box.width - rail.box.x), height: rail.box.height }
      return [{ id: 'walk', move: 'pan', reason: 'follow', box: to, path: [from], focus: [walked], region: rail.id }]
    }
    case 'inspect': {
      const spec = e && (R.get(`specimen:${e}`) || R.get(`quote:${e}`))
      return spec ? [{ id: 'inspect', move: 'push', reason: 'detail', box: spec.box, fill: PAPER_FILL, focus: [spec.box], deep: true, region: spec.id }] : []
    }
    case 'connect': {
      const s = place.s
      const mine = e && (R.get(`pin:${e}`) || R.get(`mark:${e}`))
      if (!mine) return []
      const others = buildsOnList(s).map((b) => (mine.kind === 'pin' ? R.get(`pin:${b.id}`) : null) || R.get(`mark:${b.id}`)).filter(Boolean)
      if (!others.length) return []
      // two pins on one rail: framed together; else the marks on the spine with their thread
      const same = others.filter((o) => o.kind === mine.kind && o.era === mine.era)
      const ends = same.length === others.length ? [mine, ...others] : [R.get(`mark:${e}`), ...others.map((o) => R.get(`mark:${o.id.split(':')[1]}`) || o)].filter(Boolean)
      const threads = ends.slice(1).map((o) => R.get(`thread:${e}>${o.id.split(':')[1]}`) || R.get(`thread:${o.id.split(':')[1]}>${e}`)).filter(Boolean)
      const box = framed(grown(unionOf([...ends.map((r) => r.box), ...threads.map((t) => t.box)]), 200), { min: 3000 })
      return [{ id: 'connect', move: 'pull', reason: 'connect', box, focus: ends.map((r) => r.box), region: ends[0].id }]
    }
    case 'compare': {
      const ba = e && R.get(`beforeAfter:${e}`)
      return ba && frame ? [{ id: 'compare', move: 'hold', reason: 'compare', box: frame, focus: [ba.box], region: ba.id }] : []
    }
    case 'question-in-context': {
      const station = targetBox('station', ctx)
      // an era check over the era's rail: the moments it asks about, and the check
      if (stop.kind === 'eraCheck' && place.rail) return [{ id: 'context', move: 'pull', reason: 'context', box: unionOf([place.rail.box, station]), focus: [place.rail.box, station], region: place.rail.id }]
      if (stop.kind === 'eraCheck') {
        // an era of one moment has no rail: its moment beside the check
        const moments = [...R.values()].filter((r) => r.kind === 'moment' && place.section && holdsMiddle(place.section.box, r.box))
        return moments.length ? [{ id: 'context', move: 'pull', reason: 'context', box: unionOf([...moments.map((m) => m.box), station]), focus: [...moments.map((m) => m.box), station], region: moments[0].id }] : []
      }
      if (e && R.get(`moment:${e}`)) {
        return [{ id: 'context', move: 'pull', reason: 'connect', box: unionOf([R.get(`moment:${e}`).box, station]), focus: [R.get(`moment:${e}`).box, station], region: `moment:${e}` }]
      }
      // the course's opening questions stand on the road ahead: the next era's plaque and the spine's first stretch
      const plaque = [...R.values()].find((r) => r.kind === 'plaque')
      const spine = regionBox(R, 'spine')
      if (!plaque || !spine) return []
      const road = { x: Math.min(station.x, plaque.box.x), y: spine.y, width: Math.max(station.x + station.width, plaque.box.x + plaque.box.width) - Math.min(station.x, plaque.box.x), height: spine.height }
      return [{ id: 'context', move: 'pull', reason: 'context', box: unionOf([station, plaque.box, road]), focus: [station, plaque.box, road], region: plaque.id }]
    }
    case 'reveal-in-context': {
      const truth = stop.kind === 'timeline' ? place.rail?.box : (e ? regionBox(R, `moment:${e}`) : null)
      const station = targetBox('station', ctx)
      if (!truth) return []
      return [{ id: 'reveal', move: 'pull', reason: 'connect', box: unionOf([truth, station]), focus: [truth, station], region: stop.kind === 'timeline' ? place.rail.id : `moment:${e}` }]
    }
    case 'enter-era': return []
    default: return []
  }
}

/** An explicit move ({ move, target, reason, ... }) as a beat. */
function explicit(spec, ctx, n) {
  const box = spec.move === 'hold' ? ctx.frame : targetBox(spec.target, ctx)
  if (!box) return null
  const focusFrom = (list) => list.map((t) => targetBox(t, ctx)).filter(Boolean)
  const focus = Array.isArray(spec.focus) ? focusFrom(spec.focus) : spec.move === 'overview' || spec.move === 'hold' ? null : [box]
  return {
    id: `${spec.move}-${n}`, move: spec.move, reason: spec.reason, box, ...(focus?.length && { focus }),
    ...(spec.move === 'push' && { deep: true }), ...(Number.isFinite(spec.duration) && { duration: spec.duration }),
    ...(typeof spec.target === 'string' && { region: spec.target }),
  }
}

/**
 * A plan as the stop's beats: its approach, its rest (today's framing, or for an era's frame stop, flown out over the
 * spine and in), its follow-through. Moves that would re-frame what is already on screen are dropped; each part is held
 * to JOURNEY_LIMITS. → [Beat]
 */
export function resolveBeats(plan, ctx) {
  const { stop, R } = ctx
  const out = []
  let frame = ctx.frame
  let lit = ctx.focus || null
  let n = 0
  const take = (list, part) => {
    const kept = []
    for (const move of list) {
      const made = typeof move === 'string' ? expand(move, ctx, part) : [explicit(move, ctx, ++n)].filter(Boolean)
      if (typeof move !== 'string' && !made.length) ctx.problems?.push({ code: 'journey_target', stepId: stop.id, message: `step ${stop.id}: journey target '${move.target}': ${missingWords(move.target)}.` })
      for (const beat of made) {
        if (!beat?.box || repeats(beat, frame, lit)) continue
        kept.push(beat)
        frame = beat.box
        lit = beat.focus || null
      }
    }
    return kept.slice(0, JOURNEY_LIMITS[part])
  }
  const before = take(plan.before || [], 'before')
  // after an approach (the wider view), the rest is a push back in to the stop
  const rest = { id: 'rest', move: stop.deep || before.length ? 'push' : stop.kind === 'overview' ? 'overview' : 'zoom', reason: 'arrive', rest: true, box: stop.box }
  // an era's frame stop: out over the spine (where it sits in the whole course), then in to the era
  const plaque = stop.kind === 'frame' ? [...R.values()].find((r) => r.kind === 'plaque' && r.era === stop.era) : null
  const spine = regionBox(R, 'spine')
  if (plaque && spine && ctx.frame && !stop.drill) {
    rest.through = unionOf([ctx.frame, plaque.box, { x: Math.min(ctx.frame.x, stop.box.x), y: spine.y, width: Math.max(ctx.frame.x + ctx.frame.width, stop.box.x + stop.box.width) - Math.min(ctx.frame.x, stop.box.x), height: spine.height }])
    rest.reason = 'arrive'
  }
  frame = rest.box
  lit = null
  const after = take(plan.after || [], 'after').map((b) => ({ ...b, after: true }))
  const beats = [...before, rest, ...after]
  // unique ids within the stop
  const used = new Set()
  for (const b of beats) {
    let id = b.id
    for (let k = 2; used.has(id); k++) id = `${b.id}-${k}`
    used.add(id)
    b.id = id
    if (!b.rest && !PHONE_MOVES.includes(b.move)) b.phone = false
    if (b.focus && !b.focus.length) delete b.focus
    if (b.focus) b.dim = b.move === 'push' ? 0.18 : DIM
  }
  return beats
}

/** Whether a beat only re-frames what is on screen (its frame nearly the last one, the same lit as there). */
function repeats(beat, frame, lit) {
  if (!frame) return false
  if (beat.move === 'hold') return sameFocus(beat.focus, lit)
  return iou(beat.box, frame) >= JOURNEY_LIMITS.same && sameFocus(beat.focus, lit)
}
const sameFocus = (a, b) => JSON.stringify(a || null) === JSON.stringify(b || null)

// ---- a stop's beats as a deck keeps them --------------------------------------------------------------------------

// the camera's moves with the rest among them (a script writes up to three before it and two after), and a lesson's further
// pages, counted apart: pages hold words
const BEATS_MAX = 10
const PAGES_MAX = 30
const finiteN = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0)
const cleanBox = (b) => (b && typeof b === 'object' ? { x: finiteN(b.x), y: finiteN(b.y), width: Math.max(1, finiteN(b.width)), height: Math.max(1, finiteN(b.height)) } : null)
const BEAT_TOKEN = /^[A-Za-z0-9][A-Za-z0-9_.:>-]{0,95}$/

/**
 * A stop's beats from a stored deck (the course's tour as its presentation keeps it, server/methods/presentationDeck.mjs),
 * made safe: each with a known move and reason, boxes of numbers, exactly one rest; at most BEATS_MAX moves and PAGES_MAX
 * pages. No page is dropped, since its words would go with it: the last one kept is framed over all that are left. → beats, or null
 * (the stop then plays its implicit rest).
 */
export function cleanBeats(raw) {
  if (!Array.isArray(raw) || !raw.length) return null
  const out = []
  let moves = 0
  const pages = []
  for (const b of raw) {
    const page = b?.page === true && b.rest !== true
    if (!page && moves >= BEATS_MAX) continue
    if (!plain(b) || typeof b.id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,47}$/.test(b.id) || !JOURNEY_MOVES.includes(b.move) || !JOURNEY_REASONS.includes(b.reason)) return null
    const box = cleanBox(b.box)
    if (!box) return null
    if (page && pages.length >= PAGES_MAX) { const last = pages.at(-1); last.box = unionOf([last.box, box]); continue }
    out.push({
      id: b.id, move: b.move, reason: b.reason, box,
      ...(b.rest === true && { rest: true }), ...(b.page === true && { page: true }), ...(b.after === true && { after: true }),
      ...(typeof b.region === 'string' && BEAT_TOKEN.test(b.region) && { region: b.region }),
      ...(Array.isArray(b.path) && b.path.length && { path: b.path.slice(0, 4).map(cleanBox).filter(Boolean) }),
      ...(b.through && { through: cleanBox(b.through) }),
      ...(Number.isFinite(b.fill) && { fill: Math.min(1, Math.max(0.2, b.fill)) }),
      ...(Array.isArray(b.focus) && b.focus.length && { focus: b.focus.slice(0, 6).map(cleanBox).filter(Boolean) }),
      ...(Number.isFinite(b.dim) && { dim: Math.min(1, Math.max(0, b.dim)) }),
      ...(b.deep === true && { deep: true }),
      ...(Number.isFinite(b.duration) && { duration: Math.min(JOURNEY_LIMITS.durationMax, Math.max(JOURNEY_LIMITS.durationMin, Math.round(b.duration))) }),
      ...(b.phone === false && { phone: false }),
    })
    if (page) pages.push(out.at(-1))
    else moves += 1
  }
  if (out.filter((b) => b.rest).length !== 1 || new Set(out.map((b) => b.id)).size !== out.length) return null
  return out
}

// ---- playing: the pure answers the presenter asks ----------------------------------------------------------------

/** The beats a stop plays on this screen: a phone (v1) plays only its rest and push-ins. */
export function playedBeats(stop, { phone = false } = {}) {
  const all = beatsOf(stop)
  return phone ? all.filter((b) => b.rest || b.phone !== false) : all
}

/** A beat by id or role ('first', 'rest', 'last', a number) in a stop's beats → its index. Unknown ids land on the rest. */
export function beatIndex(beats, which = 'rest') {
  if (Number.isInteger(which)) return Math.max(0, Math.min(beats.length - 1, which))
  if (which === 'first') return 0
  if (which === 'last') return beats.length - 1
  const at = typeof which === 'string' ? beats.findIndex((b) => b.id === which) : -1
  return at >= 0 ? at : restIndex(beats)
}

/** How long a move takes (ms): its own duration (clamped), else by the move and how far it goes (screens travelled). */
export function beatDuration(beat, { screens = 1, zoom = 1 } = {}) {
  if (Number.isFinite(beat?.duration)) return Math.min(JOURNEY_LIMITS.durationMax, Math.max(JOURNEY_LIMITS.durationMin, beat.duration))
  const ratio = Math.abs(Math.log2(Math.max(zoom, 1 / zoom)))
  switch (beat?.move) {
    case 'hold': return 0
    case 'pan': return Math.min(3600, Math.max(900, 650 * screens))
    case 'push': return Math.min(2200, Math.max(900, 1000 + 220 * ratio + 120 * screens)) * 1.15
    default: return Math.min(2200, Math.max(1100, 1100 + 260 * ratio + 140 * screens))
  }
}

/** The nominal camera time of the moves before a stop's rest (ms), for the restraint check (a screen of travel each). */
export function approachMs(stop) {
  const beats = beatsOf(stop)
  return beats.slice(0, restIndex(beats)).reduce((sum, b) => sum + beatDuration(b, { screens: (b.path?.length || 0) + 1, zoom: 2 }), 0)
}

