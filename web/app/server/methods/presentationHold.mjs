// A sentence about one step changes that step alone (presentations.js). The agent plans the whole presentation anew and says which
// steps the person's words mean (`about`, as the presenter's bar counts them) and which of them go (`takenOut`); what its plan
// changes on any other step is put back here, by the step's lasting name, before anything is kept. Where they mean the whole
// presentation, only a step that is missing without a word is (wholeTo). Pure: no Meteor.
//
// The agent writes sections, and the steps are made of them (presentationCompose.mjs): a title in front and an ending behind, and a
// closer look (`deep`) out of a section's own `detail`. So a step has a part of the direction that it is made from (partsOf).
// Nothing is lost here: a step goes only where it is said to go, or where a new one shows its notes in its place.
import { cameFrom, placesInDirection } from '../../imports/api/common/presentation-lift.mjs'
import { newStepId, stepId } from '../../imports/api/common/step-ids.mjs'
import { seen } from './presentationReply.mjs'

const TITLE = ['title', 'kicker', 'subtitle', 'cover', 'named'], ENDING = ['closing', 'cta'], DIVE = 'dive', LOOK = ['layout', 'kicker', 'headline', 'quote', 'number']
const stepsOf = (row) => row?.viewpoints ?? []
const without = (from, keys) => Object.fromEntries(Object.entries(from ?? {}).filter(([key]) => !keys.includes(key)))
const only = (from, keys) => Object.fromEntries(Object.entries(from ?? {}).filter(([key]) => keys.includes(key)))
const notesOf = (step) => [step?.nodeIds ?? []].flat().map(String)
const share = (a, b) => { const has = new Set(notesOf(b)); return notesOf(a).filter((id) => has.has(id)).length }
const isDeep = (step) => Boolean(step?.deep) || /\.deep~*$/.test(stepId(step))
/** A closer look at one note that Slatebox put in itself (presentationPushIns.mjs): the agent has none of these, and names no other notes for one. */
const isOurs = (section) => section?.layout === 'focus' && section.alternates?.length > 0

/** What each step is made from: { part: 'title' | 'ending' | 'section' | 'detail' | '', place: the direction's step, or -1 }. */
export function partsOf(row) {
  const steps = stepsOf(row), places = placesInDirection({ viewpoints: steps, direction: row?.direction })
  let last = -1
  return steps.map((step, at) => {
    if (isDeep(step)) return { part: 'detail', place: last }
    if (['title', 'cover'].includes(step.layout)) return { part: 'title', place: -1 }
    if (step.layout === 'finale') return { part: 'ending', place: -1 }
    last = places[at]
    return { part: places[at] >= 0 ? 'section' : '', place: places[at] }
  })
}

/** Every step for the agent, as the bar counts them: [number, what of its plan it is, its notes where it is a segment]. */
export const stepList = (row) => partsOf(row).map(({ part }, at, all) => {
  const of = part === 'detail' ? `detail of the segment at step ${all.findLastIndex((one, k) => k < at && one.part === 'section')}` : part === 'section' || !part ? 'segment' : part
  return of === 'segment' ? [at, of, notesOf(stepsOf(row)[at]).slice(0, 12)] : [at, of]
})

/** The steps the agent says are meant, as numbers of steps there are, or null for the whole presentation: also where it lists all between the title and the ending. */
export function stepsMeant(raw, count) {
  const about = Array.isArray(raw?.about) ? [...new Set(raw.about)] : []
  const between = Array.from({ length: Math.max(count - 2, 0) }, (_, k) => k + 1), all = between.length > 2 && between.every((at) => about.includes(at))
  return about.length && !all && about.every((at) => Number.isInteger(at) && at >= 0 && at < count) ? about.sort((a, b) => a - b) : null
}

/** The steps a direction makes, for each of its sections: { title, ending, of: [[its step, its closer look], …] } */
function playedBy(direction, compose) {
  const played = compose(direction), of = []
  let at = played.findIndex((step) => !['title', 'cover'].includes(step.layout))
  if (at < 0) at = played.length
  for (const section of direction.steps) {
    const step = played[at], fits = step && step.layout !== 'finale' && !step.deep && (step.layout === section.layout || section.layout !== 'focus') && (section.layout !== 'focus' ? share(step, section) > 0 : [...notesOf(section), ...(section.alternates ?? []).map(({ id }) => String(id))].includes(notesOf(step)[0]))
    if (!fits) { of.push([]); continue }
    const deep = played[at + 1]?.deep ? played[at + 1] : null
    of.push(deep ? [step, deep] : [step]); at += deep ? 2 : 1
  }
  return { title: played.find((step) => ['title', 'cover'].includes(step.layout)), ending: played.findLast((step) => step.layout === 'finale'), of }
}
const deepName = (sid) => `${sid.slice(0, 50)}.deep`

/**
 * The version before as blocks, in the order it plays: each a section with the steps made of it. `ours`: a closer look of Slatebox's own.
 * `at`: the numbers of its steps. Without a direction every step is its own section.
 */
function blocksOf(was) {
  const steps = stepsOf(was), own = was.direction?.steps
  if (!Array.isArray(own)) return { title: null, ending: null, blocks: steps.map((step, at) => ({ section: step, steps: [step], at: [at] })) }
  const parts = partsOf(was), blocks = [], byPlace = new Map()
  let title = null, ending = null
  parts.forEach(({ part, place }, at) => {
    const step = steps[at]
    if (part === 'title') { title = { step, at }; return }
    if (part === 'ending') { ending = { step, at }; return }
    if (part === 'detail' && byPlace.has(place)) { const block = byPlace.get(place); block.steps.push(step); block.at.push(at); return }
    const block = { section: place >= 0 ? own[place] : null, steps: [step], at: [at], ...(place >= 0 && isOurs(own[place]) && { ours: true }) }
    if (place >= 0) byPlace.set(place, block)
    blocks.push(block)
  })
  // (a section whose step somebody took off by hand plays nowhere and stays where it is)
  own.forEach((section, place) => {
    if (byPlace.has(place)) return
    const before = own.slice(0, place).findLast((one) => blocks.some((block) => block.section === one)), k = blocks.findIndex((block) => block.section === before)
    blocks.splice(k + 1, 0, { section, steps: [], at: [], ...(isOurs(section) && { ours: true }) })
  })
  return { title, ending, blocks }
}

/**
 * The plan with only the meant steps changed, all else as it was.
 * was: the version before; plan: { sections: what the agent wrote, direction: its title and ending, added: how many steps more their
 * words ask for, where it said so }; about, takenOut: numbers of steps; compose(direction) → the steps it makes (not asked for a presentation without a direction).
 * → { viewpoints, direction, style, touched: the names of the steps' sections that are new or changed ('_title', '_ending'),
 * placed: those that stand at another place, undone: whether the plan had changed more than that }, or null
 * where a step would be gone that nobody asked to take out: then nothing is changed.
 */
export function heldTo(was, plan, about, takenOut, compose) {
  takenOut = reallyGone(was, plan.sections, takenOut)
  const { title, ending, blocks: old } = blocksOf(was), directed = Array.isArray(was.direction?.steps), next = plan.sections
  // (one that is named as going is meant)
  about = [...new Set([...about, ...takenOut.filter((at) => at >= 0 && at < stepsOf(was).length)])].sort((a, b) => a - b)
  const goes = (at) => takenOut.includes(at)
  for (const block of old) {
    block.meant = about.some((at) => at === block.at[0])
    block.out = block.at.length > 0 && goes(block.at[0])
    block.deepMeant = block.at.length > 1 && about.includes(block.at[1]); block.deepOut = block.at.length > 1 && goes(block.at[1])
  }
  // which section of the plan is which block: the agent's own first, then a closer look of ours that is meant
  const to = new Map(), from = next.map(() => null), pair = (list, free) => cameFrom(list.map(({ section }) => section), free.map((k) => next[k]), { moved: true })
    .forEach((i, j) => { if (i >= 0) { to.set(list[i], free[j]); from[free[j]] = list[i] } })
  pair(old.filter((block) => block.section && !block.ours), next.map((_one, k) => k))
  const meantOurs = old.filter((block) => block.ours && block.meant), free = next.flatMap((one, k) => (!from[k] && meantOurs.some(({ section }) => share(section, one) && notesOf(one).length === 1) ? [k] : []))
  if (meantOurs.length && free.length) pair(meantOurs, free)
  // two put together, found again as the one that is named as going: that is the joined one, and the other went into it
  for (const block of old) if (block.out && to.has(block) && !asItWas(block, next[to.get(block)]) && old.some((one) => one !== block && one.meant && !one.out && !one.ours && !to.has(one) && share(next[to.get(block)], one.section) > 0)) block.out = false

  // new sections of the plan: those that come of a meant step, by its notes or by standing beside it. One that stands where a step
  // is missing that is not meant is that step written anew, and is put back with it.
  const theirs = old.filter((block) => block.section && !block.ours), lost = theirs.filter((block) => !to.has(block)), changed = new Map()
  const gapOf = (k) => { const a = from.slice(0, k).findLast((block) => block && !block.ours), b = from.slice(k + 1).find((block) => block && !block.ours); return [a ? theirs.indexOf(a) : -1, b ? theirs.indexOf(b) : theirs.length] }
  const inGap = (k) => { const [a, b] = gapOf(k); return lost.filter((block) => { const at = theirs.indexOf(block); return at > a && at < b }) }
  // (a step somebody took off by hand is in the agent's own plan still: it is not a new one)
  const tookOff = (one) => (was.viewpointsManuallyChanged?.deleted ?? []).some((step) => notesOf(step).length === notesOf(one).length && share(step, one) === notesOf(one).length)
  const halfOf = (one) => theirs.some((block) => block.meant && to.has(block) && notesOf(one).some((id) => notesOf(block.section).includes(id) && !notesOf(next[to.get(block)]).includes(id)))
  const isNew = (one) => plan.added !== 0 && (!tookOff(one) || (plan.added > 0 && !next.some((other, k) => !from[k] && other !== one && !tookOff(other))))
  const fresh = [], beside = (k) => Boolean(from[k]?.meant) || fresh.includes(k)
  for (const [k, one] of next.entries()) {
    if (from[k]) continue
    const best = inGap(k).map((block) => [share(block.section, one), block]).sort((a, b) => b[0] - a[0] || Number(b[1].meant) - Number(a[1].meant))[0]
    if (best && !best[1].meant) continue
    if (!best && !halfOf(one) && !isNew(one)) continue
    if (best || beside(k - 1) || (k + 1 < next.length && beside(k + 1)) || old.some((block) => block.meant && block.section && share(block.section, one) && notesOf(block.section).length < 12)) fresh.push(k)
  }
  const made = new Map(fresh.map((k) => [k, { section: { ...without(next[k], ['sid']), sid: newStepId() }, steps: null }]))

  // a meant step that is not found again goes only where it is said so, or where new ones stand in its place
  const covers = (block) => {
    const here = fresh.filter((k) => inGap(k).includes(block)), rivals = here.length ? inGap(here[0]).filter((one) => one.meant) : []
    const by = fresh.filter((k) => share(next[k], block.section)), joined = theirs.some((one) => one.meant && to.has(one) && notesOf(block.section).length > 0
      && share(next[to.get(one)], block.section) === notesOf(block.section).length && share(one.section, block.section) < notesOf(block.section).length)
    return here.length >= rivals.length && here.length ? here : by.length ? by : joined ? [] : null
  }
  /** A closer look whose step is gone, or has none any more, as a step of its own: its words stay. */
  const apart = (block) => {
    const { detail } = block.section, said = detail?.caption || detail?.fine
    return said ? [{ section: { layout: 'group', nodeIds: notesOf(block.steps[1]), kicker: '', caption: said, duration: block.steps[1]?.duration ?? 3600, sid: newStepId() }, steps: null }] : []
  }
  const replacedAt = new Set()
  let list = old.flatMap((block) => {
    const keepsLook = block.at.length > 1 && !block.deepOut
    if (block.out) return keepsLook ? apart(block) : []
    const k = to.get(block)
    if (k === undefined) {
      const by = block.meant && !block.ours ? covers(block) : null
      if (!by) return [block]
      const news = by.filter((one) => !replacedAt.has(one)); news.forEach((one) => replacedAt.add(one))
      const blocks = news.map((one) => made.get(one))
      if (!keepsLook) return blocks
      const holder = blocks.find(({ section }) => section.layout === DIVE)
      if (holder) { holder.section.detail ??= block.section.detail; return blocks }
      return [...blocks, ...apart(block)]
    }
    const one = next[k], own = block.section
    let section = own
    if (block.meant) section = { ...without(one, ['detail', 'sid']), ...only(own, ['detail', 'sid']) }
    if (block.deepMeant && one.detail) section = { ...section, detail: one.detail }
    // (a section that had no closer look may get one where it is meant)
    if (block.meant && !own.detail && one.detail) section = { ...section, detail: one.detail }
    if (block.deepOut) section = without(section, ['detail'])
    if (section === own) return [block]
    const now = { ...block, section, steps: null, was: block }
    changed.set(block, now)
    return directed && section.detail && section.layout !== DIVE && block.at.length > 1 ? [{ ...now, section: without(section, ['detail']) }, ...apart(block)] : [now]
  })

  // where the plan has a meant step at another place, and new ones that stand in no other's place: after what comes before them there
  const nowOf = (k) => { const block = from[k]; return block ? changed.get(block) ?? block : made.get(k) }
  const settled = from.flatMap((block, k) => (block && !block.ours && !block.meant ? [k] : []))
  const placeOf = (block) => theirs.indexOf(block), ahead = (k) => settled.filter((s) => s < k).map((s) => from[s]), aheadWas = (block) => settled.map((s) => from[s]).filter((one) => placeOf(one) < placeOf(block))
  const meantAt = from.flatMap((block, k) => (block?.meant && !block.ours && !block.out ? [k] : []))
  const sameSet = (a, b) => a.length === b.length && a.every((one) => b.includes(one))
  const moved = meantAt.filter((k) => !sameSet(ahead(k), aheadWas(from[k])) || meantAt.some((j) => (j < k) !== (placeOf(from[j]) < placeOf(from[k])) && j !== k && sameSet(ahead(j), ahead(k))))
  const placed = new Set()
  for (const k of [...moved, ...fresh.filter((one) => !replacedAt.has(one))].sort((a, b) => a - b)) {
    const block = nowOf(k), at = list.findIndex((one) => one.section?.sid === block.section.sid && stepId(block.section)), tail = (start) => { let end = start + 1; while (list[end]?.ours && share(list[end].section, list[start].section)) end += 1; return end }
    const taken = at >= 0 ? list.splice(at, tail(at) - at) : [block]
    let before = -1
    for (let j = k - 1; j >= 0 && before < 0; j -= 1) { const one = nowOf(j); before = one ? list.findIndex(({ section }) => section && (section === one.section || (stepId(section) && stepId(section) === stepId(one.section)))) : -1 }
    list.splice(before < 0 ? 0 : tail(before), 0, ...taken)
    if (at >= 0) taken.forEach(({ section }) => placed.add(stepId(section)))
  }

  // the title and the ending, and the steps of what is new or changed, as the direction makes them
  let direction = directed ? { ...was.direction, steps: list.flatMap(({ section }) => (section ? [section] : [])) } : null
  const touched = new Set(list.flatMap(({ steps, section }) => (steps ? [] : [stepId(section)])))
  for (const [part, name, keys] of [[title, '_title', TITLE], [ending, '_ending', ENDING]]) if (directed && part && about.includes(part.at)) { direction = { ...without(direction, keys), ...only(plan.direction, keys) }; touched.add(name) }
  const held = playAgain({ direction, touched, style: was.style ?? was.direction?.style ?? null, blocks: list, title, ending }, compose)

  // the last look: a step that is there no more was said to go, stands in another's place, or has its words on another step
  const there = new Set(held.viewpoints.map(stepId)), words = new Set(held.viewpoints.map((step) => String(step.narrative ?? '')))
  const gone = stepsOf(was).filter((step, at) => !there.has(stepId(step)) && !words.has(String(step.narrative ?? '')) && !goes(at) && !(about.includes(at) && [...made.values()].some(({ section }) => share(section, step))) && !(about.includes(at) && [...changed.values()].some(({ section }) => share(section, step))))
  if (gone.length) return null
  // (a time or a line changed by hand since is in the step, not in the section)
  const same = (block, one) => {
    const mine = block.section, step = block.steps[0], told = (section) => section?.caption ?? section?.narrative ?? ''
    return [mine.duration, step?.duration].includes(one.duration) && [told(mine), step?.narrative].includes(told(one)) && share(mine, one) === notesOf(mine).length && notesOf(one).length === notesOf(mine).length
      && LOOK.every((key) => JSON.stringify(mine[key] ?? '') === JSON.stringify(one[key] ?? '')) && (block.deepMeant || block.meant || !one.detail || [mine.detail?.caption, block.steps[1]?.narrative].includes(one.detail.caption))
  }
  const undone = lost.some((block) => !block.meant && block.steps.length) || next.some((_one, k) => !from[k] && !fresh.includes(k)) || from.some((block, k) => block && !block.meant && !same(block, next[k]))
    || (directed && [[title, 'title', 'title'], [title, 'title', 'subtitle'], [ending, 'ending', 'closing']].some(([part, , key]) => part && !about.includes(part.at) && (was.direction[key] ?? '') !== (plan.direction?.[key] ?? '')))
  return { ...held, placed, undone }
}

/** Whether section `one` shows most of what block's step showed: so many of its notes, and not as one wide shot over everything. */
const inItsPlace = (block, one) => {
  const mine = notesOf(block.steps[0] ?? block.section), most = share({ nodeIds: mine }, one) * 2 >= mine.length && mine.length > 0
  return most && (block.ours ? notesOf(one).length === 1 : !['overview', 'trace'].includes(one.layout) || one.layout === block.section?.layout)
}

/** Whether section `one` is block's step as it was: its notes and its words. */
function asItWas(block, one) {
  const told = (step) => String(step?.caption ?? step?.narrative ?? ''), mine = notesOf(block.section ?? block.steps[0])
  return mine.length === notesOf(one).length && share(one, { nodeIds: mine }) === mine.length && [told(block.section), told(block.steps[0])].includes(told(one))
}

/**
 * A plan of the whole presentation. Where it keeps nearly all of the agent's own steps, one or two that are missing and not named
 * as going are a slip, and put back as they were. Where it keeps fewer it is told anew: taken as it is, and what went is said.
 * was: the version before; record: the plan as it is kept ({ viewpoints, direction, style }); takenOut: the numbers of the steps
 * it says are gone; compose(direction) → the steps it makes.
 * → undefined where nothing is missing (the plan stands), what heldTo gives (touched: all but what was put back; back: the names of
 * those; kept: the agent's own of them, [number before, words]; retold), or null where one would be lost all the same: then nothing is changed.
 */
export function wholeTo(was, record, takenOut, compose) {
  takenOut = reallyGone(was, record.direction?.steps ?? record.viewpoints, takenOut)
  const { title, ending, blocks: old } = blocksOf(was), directed = Array.isArray(record.direction?.steps), next = directed ? record.direction.steps : record.viewpoints
  const frame = (step) => ({ title: '_title', cover: '_title', finale: '_finale' })[step?.layout], framed = (block) => frame(block.steps[0]), goes = (at) => takenOut.includes(at), played = old.filter((block) => block.steps.length && !framed(block))
  const to = new Map(), from = next.map(() => null), pair = (list, free) => cameFrom(list.map(({ section, steps }) => section ?? steps[0]), free.map((k) => next[k]), { moved: true })
    .forEach((i, j) => { if (i >= 0) { to.set(list[i], free[j]); from[free[j]] = list[i] } })
  const own = (k) => directed && isOurs(next[k]), free = (ours) => next.flatMap((one, k) => (!from[k] && !frame(one) && own(k) === ours ? [k] : []))
  pair(played.filter((block) => !block.ours), free(false))
  // a closer look of Slatebox's own is the same one where it shows the same note
  for (const ours of [true, false]) for (const block of played.filter((one) => one.ours && !to.has(one))) { const k = free(ours).find((one) => inItsPlace(block, next[one])); if (k !== undefined) { to.set(block, k); from[k] = block } }

  // (one that goes and is in the plan all the same, as it was: Slatebox puts its closer looks and a board's notes in by itself, or the agent forgot it there)
  const out = new Set(played.filter((block) => to.has(block) && goes(block.at[0]) && asItWas(block, next[to.get(block)])))
  // where steps go because somebody asked for that, Slatebox puts no new closer look of its own in their place
  const fewer = directed && played.some((block) => !block.ours && goes(block.at[0]) && !to.has(block)), filler = (k) => fewer && own(k) && !from[k], filled = next.some((_one, k) => filler(k))
  // a slip, or told anew: nearly all of the agent's own steps are there still, or fewer are. Then the plan stands as it is, with nothing of the old in between.
  const theirs = played.filter((block) => !block.ours && !goes(block.at[0])), missing = theirs.filter((block) => !to.has(block))
  const joined = (block) => [...to].some(([other, k]) => { const mine = notesOf(block.section); return mine.length > 0 && share(next[k], block.section) === mine.length && share(other.section, block.section) < mine.length })
  // (one put together with another, split or written anew has a new one in its place)
  const lost = missing.filter((block) => !free(false).some((k) => inItsPlace(block, next[k])) && !joined(block))
  const slip = !lost.length || (missing.length <= 2 && (theirs.length - missing.length) * 4 >= theirs.length * 3), retold = !slip, back = new Set(slip ? lost : [])
  // a closer look of Slatebox's own, and the agent's (`deep`), goes where its step goes
  const stands = (block) => back.has(block) || (to.has(block) && !out.has(block)), stepOf = (look) => old.slice(0, old.indexOf(look)).findLast((block) => !block.ours && block.steps.length)
  if (slip) for (const look of played) if (look.ours && !to.has(look) && !goes(look.at[0]) && stepOf(look) && stands(stepOf(look))) back.add(look)
  const names = new Map(from.map((block, k) => [k, stepId(block?.section) || frame(next[k]) || newStepId()])), apartOf = new Set()
  const deepLost = (block) => slip && block.at.length > 1 && !goes(block.at[1]) && to.has(block) && !out.has(block) && !next[to.get(block)].detail
  if (slip && !back.size && !out.size && !filled && !played.some(deepLost)) return undefined
  if ((out.size || filled) && next.filter((one, k) => !frame(one) && !out.has(from[k]) && !filler(k)).length + back.size === 0) return null // (never a presentation without a step)

  /** The presentation with what is put back in it, each after what came before it. */
  const made = () => {
    let list = next.flatMap((one, k) => (out.has(from[k]) || filler(k) ? [] : [{ section: { ...one, sid: names.get(k) }, k }]))
    const placeOf = (block) => list.findIndex((one) => one.block === block || (to.has(block) && one.k === to.get(block))), tail = (start) => { let end = start + 1; while (list[end]?.k !== undefined && own(list[end].k) && !from[list[end].k]) end += 1; return end }
    const put = (one, block) => { const before = old.slice(0, old.indexOf(block) + (one.block === block ? 0 : 1)).findLast((other) => placeOf(other) >= 0); const first = list.findIndex(({ section }) => !['title', 'cover'].includes(section.layout)); list.splice(before ? tail(placeOf(before)) : Math.max(first, 0), 0, one) }
    for (const block of played) {
      if (back.has(block)) {
        // (in the place of one that Slatebox put in for it just now: never one closer look more each time)
        const instead = block.ours ? list.findIndex(({ k }) => k !== undefined && own(k) && !from[k] && notesOf({ nodeIds: next[k].alternates.map(({ id }) => id) }).some((id) => notesOf(block.steps[0]).includes(id))) : -1
        if (instead >= 0) list.splice(instead, 1)
        const { narrative, nodeIds, duration, layout } = block.steps[0]
        put({ block, section: block.section?.caption === undefined && directed ? { layout: layout ?? 'group', nodeIds, kicker: '', caption: narrative, duration, sid: stepId(block.steps[0]) } : block.section }, block)
      } else if (deepLost(block)) {
        const at = placeOf(block), { detail } = block.section ?? {}
        if (directed && at >= 0 && list[at].section.layout === DIVE && detail && !apartOf.has(block)) list[at] = { ...list[at], section: { ...list[at].section, detail } }
        else { const look = block.steps[1]; put({ look: block, section: { layout: 'group', nodeIds: notesOf(look), kicker: '', caption: look.narrative, duration: look.duration, sid: newStepId() } }, block) }
      }
    }
    if (!directed) return { list, direction: null, viewpoints: list.flatMap(({ block, section }) => (block ? block.steps : [section.caption === undefined ? section : { ...without(section, ['caption']), narrative: section.caption }])) }
    let direction = { ...record.direction, steps: list.map(({ section }) => section) }
    for (const [part, keys, key] of [[title, TITLE, 'title'], [ending, ENDING, 'closing']]) if (part && !goes(part.at) && !String(direction[key] ?? '').trim()) direction = { ...without(direction, keys), ...only(was.direction, keys) }
    return { list, direction, viewpoints: asWas(direction) }
  }
  const stood = new Map([...back].flatMap((block) => block.steps.map((step, k) => [k ? deepName(stepId(block.section) || stepId(step)) : stepId(block.section) || stepId(step), step])))
  const asWas = (direction) => compose(direction).map((step) => stood.get(stepId(step)) ?? step)
  let now = made()
  // (a closer look the composer finds no room for stands as a step of its own)
  const unseen = played.filter((block) => deepLost(block) && directed && !apartOf.has(block) && !now.viewpoints.some((step) => step.narrative === block.steps[1].narrative))
  if (unseen.length) { unseen.forEach((block) => apartOf.add(block)); now = made() }

  const there = new Set(now.viewpoints.map(stepId)), words = new Set(now.viewpoints.map((step) => String(step.narrative ?? '')))
  const has = (step) => there.has(stepId(step)) || words.has(String(step.narrative ?? ''))
  if ([...back].some((block) => !block.steps.every(has)) || played.some((block) => deepLost(block) && !has(block.steps[1]))) return null
  const namesBack = new Set([...back].flatMap((block) => block.steps.map(stepId))), direction = now.direction
  const touched = new Set([...now.list.flatMap(({ block, section }) => (block ? [] : [stepId(section)])), '_title', '_ending'])
  // (undone: the agent never planned Slatebox's own closer looks, so its sentence is as true with them)
  const kept = played.flatMap((block) => (back.has(block) && !block.ours ? [[block.at[0], block.steps[0].narrative]] : deepLost(block) ? [[block.at[1], block.steps[1].narrative]] : []))
  return { ...(!back.size && !out.size && !filled && !kept.length && record), direction, viewpoints: now.viewpoints, style: record.style, touched, undone: kept.length > 0, kept, retold, whole: true, back: namesBack,
    again: (pictured) => { const mine = { ...pictured, steps: direction.steps.map((section, k) => (touched.has(stepId(section)) ? { ...pictured.steps[k], sid: section.sid } : section)) }; return { direction: mine, viewpoints: asWas(mine) } } }
}

/** The steps of a held presentation, those that are touched made anew from its direction and every other one as it is. direction: the same sections, with pictures found since. */
export function playAgain(held, compose, direction = held.direction) {
  if (held.again) return { ...held, ...held.again(direction) }
  const { touched, blocks, title, ending } = held, sections = direction?.steps
  if (!direction) return { ...held, viewpoints: blocks.map(({ steps, section }) => (steps ? steps[0] : section)) }
  const mine = { ...direction, ...(!touched.has('_title') && only(held.direction, TITLE)), ...(!touched.has('_ending') && only(held.direction, ENDING)), steps: held.direction.steps.map((section, k) => (touched.has(stepId(section)) ? { ...sections[k], sid: section.sid } : section)) }
  const played = playedBy(mine, compose), named = (step, sid) => ({ ...step, sid })
  let k = -1
  const steps = blocks.flatMap((block) => {
    if (block.section) k += 1
    if (block.steps) return block.steps
    const { sid } = block.section, [step, deep] = played.of[k]
    // (one the composer makes nothing of stays as it was)
    if (!step) return block.was?.steps ?? []
    const look = deep ?? null, lookWas = block.was?.steps?.[1]
    const looks = !look ? [] : lookWas && !block.was.deepMeant ? [lookWas] : [named(look, stepId(lookWas) || deepName(sid))]
    const first = block.was && !block.was.meant ? block.was.steps[0] : named(step, stepId(block.was?.steps?.[0]) || sid)
    return [first, ...looks]
  })
  const of = (part, name, made) => (part ? [touched.has(name) && made ? named(made, stepId(part.step)) : part.step] : [])
  return { ...held, direction: mine, viewpoints: [...of(title, '_title', played.title), ...steps, ...of(ending, '_ending', played.ending)] }
}

/** The scenes a plan gives the touched steps (`lifted`: the same presentation with every step's), on those alone. */
export function scenesHeld(held, lifted) {
  const mine = (step) => held.touched.has(stepId(step).replace(/\.deep~*$/, '')), pick = (list, now) => list.map((step, k) => (mine(step) && now?.[k] ? now[k] : step))
  return { ...held, viewpoints: pick(held.viewpoints, lifted.viewpoints), ...(held.direction && { direction: { ...held.direction, steps: pick(held.direction.steps, lifted.direction?.steps) } }) }
}

/** What anybody sees of each step, for changedSteps: its words, time, notes and scene, and (directed) what it is made from. */
function looks(row, directed) {
  const parts = partsOf(row), direction = directed ? row?.direction : null
  return stepsOf(row).map((step, at) => {
    const { part, place } = parts[at], section = direction?.steps?.[place]
    const from = part === 'title' ? only(direction, TITLE) : part === 'ending' ? only(direction, ENDING) : part === 'detail' ? section?.detail : without(section, ['detail', 'duration', 'alternates'])
    // (the number the agent sets before a small line counts on with every step before it)
    const uncounted = (one) => (typeof one?.kicker === 'string' ? { ...one, kicker: one.kicker.replace(/^\d{1,2}\s*[·.:–-]\s+(?=\D)/, '') } : one)
    return JSON.stringify(seen([uncounted(only(step, ['nodeIds', 'narrative', 'duration', 'layout', 'kicker', 'lift'])), uncounted(from) ?? null]))
  })
}
/** The fewest places of a list that are out of order: all but its longest rising run. */
function outOfOrder(list) {
  const best = [], back = []
  list.forEach(([, was], k) => { back[k] = -1; best[k] = 1; for (let j = 0; j < k; j += 1) if (list[j][1] < was && best[j] + 1 > best[k]) { best[k] = best[j] + 1; back[k] = j } })
  const kept = new Set()
  for (let k = best.indexOf(Math.max(...best)); k >= 0; k = back[k]) kept.add(k)
  return list.flatMap(([at], k) => (kept.has(k) ? [] : [at]))
}
/** The steps of `now` that are new, not as they were, or at another place, as the bar counts them. from: which step of `was` each one is, or -1; placed: the names of those that were moved, where that is known. */
export function changedSteps(was, now, from = cameFrom(stepsOf(was), stepsOf(now), { moved: true }), placed = null) {
  // (one of the two kept without a direction, as a board's is: what both have is compared)
  const directed = Boolean(was?.direction?.steps && now?.direction?.steps), before = looks(was, directed), known = from.flatMap((was_, at) => (was_ >= 0 ? [[at, was_]] : [])), elsewhere = placed ? stepsOf(now).flatMap((step, at) => (placed.has(stepId(step).replace(/\.deep~*$/, '')) ? [at] : [])) : known.length ? outOfOrder(known) : []
  return looks(now, directed).flatMap((look, at) => (from[at] >= 0 && before[from[at]] === look && !elsewhere.includes(at) ? [] : [at]))
}
/**
 * The steps of `was` that are in `now` no more, as [its number, its words]: those that were named, and any other that no new step
 * stands for alone (two put together: the words of one are gone); told anew, all of them. from: as changedSteps has it.
 */
export function goneSteps(was, now, from, takenOut = [], retold = false) {
  const steps = stepsOf(was), list = stepsOf(now), said = (step) => String(step.narrative ?? '').replace(/\s+/g, ' ').trim(), claimed = new Set()
  return steps.flatMap((step, at) => {
    if (from.includes(at) || (said(step) && list.some((one) => said(one) === said(step) && share(step, one)))) return []
    if (['title', 'cover', 'finale'].includes(step.layout) && !takenOut.includes(at)) return []
    const instead = retold || takenOut.includes(at) ? -1 : list.findIndex((one, k) => from[k] < 0 && !claimed.has(k) && share(step, one) > 0)
    if (instead >= 0) { claimed.add(instead); return [] }
    return [[at, said(step)]]
  })
}
/** The title and the ending that were named as going and are there all the same, with the words they had (a presentation has both), as [number before, words]. */
export const framesKept = (was, now, from, takenOut = []) => stepsOf(was).flatMap((step, at) => {
  const key = { title: 'title', cover: 'title', finale: 'closing' }[step.layout], words = (row, one) => String(one?.narrative || row.direction?.[key] || '')
  return key && takenOut.includes(at) && from.includes(at) && words(was, step) === words(now, stepsOf(now)[from.indexOf(at)]) ? [[at, words(was, step)]] : []
})
/** Numbers as a person reads them: '2, 5-7'. */
export function inRuns(numbers) {
  const runs = []
  for (const at of numbers) { const run = runs.at(-1); if (run && run[1] === at - 1) run[1] = at; else runs.push([at, at]) }
  return runs.map(([a, b]) => (a === b ? `${a}` : b === a + 1 ? `${a}, ${b}` : `${a}-${b}`)).join(', ')
}

/** The steps that go: one the plan has as it was stays, where that plan leaves another of the agent's steps out (its list then names too many). Where it leaves none out, the list is all there is to go by. */
function reallyGone(was, next, takenOut) {
  if (!Array.isArray(was.direction?.steps)) return takenOut
  const theirs = blocksOf(was).blocks.filter((block) => block.steps.length && !block.ours), free = next.filter((one) => !isOurs(one)), to = new Map()
  cameFrom(theirs.map(({ section, steps }) => section ?? steps[0]), free, { moved: true }).forEach((i, j) => { if (i >= 0) to.set(theirs[i], free[j]) })
  // (a wide shot in front that is left out comes back from Slatebox with other words: one that is named and not as it was is left out too)
  if (theirs.every((block) => to.has(block) && (!takenOut.includes(block.at[0]) || asItWas(block, to.get(block))))) return takenOut
  const stays = theirs.filter((block) => to.has(block) && asItWas(block, to.get(block))).map((block) => block.at[0])
  return takenOut.filter((at) => !stays.includes(at))
}
