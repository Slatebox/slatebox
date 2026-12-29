// What one save changed on a slate's boards, as people say it: which card went from where to where, what was renamed,
// added, taken off, and which rule changed. From the board before and the board after, whoever saved it and through
// whichever door (server/slate-save-core.mjs told). Plain data, no names of people. Without Meteor.
//
// A plan's dates are worked out, never stored (the engine's scheduleLaunch): a task moved in time is told with the days
// it stood on and stands on, and the tasks that only came along with it are counted, not told one by one.
import 'slateboxjs/workshops/rules'
import { axisText, dayWords, isoAt, scheduleLaunch } from 'slateboxjs/workshops/rules'
import { ruleSentence } from 'slateboxjs/workshops/behaviour'
import { MAIN_BOARD, boardIdPattern } from '../../imports/api/common/slate-boards.mjs'

/** The most changes one save is told with; what is over is counted (`more`). */
export const MOST_ITEMS = 40
const LETTERS = 60
const RULE_LETTERS = 160

const cut = (text, most = LETTERS) => {
  const letters = Array.from(String(text ?? '').replace(/\s+/g, ' ').trim())
  return letters.length > most ? `${letters.slice(0, most - 1).join('').trimEnd()}…` : letters.join('')
}
// (the order of an object's keys is no change, as the save core reads it)
const sorted = (value) => (Array.isArray(value) ? value.map(sorted) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, sorted(value[key])])) : value)
const json = (value) => JSON.stringify(value ?? null)
const same = (a, b) => a === b || json(a) === json(b) || json(sorted(a)) === json(sorted(b))

/**
 * A board whose moves say where its answers lie: whoever may not edit the slate is sent it as everybody starts it
 * (learn/check-copy.mjs), so its changes are not theirs to read either. An estimate counts without an answer rule too.
 */
export const tellsAnswers = (board) => Boolean(board && (board.axis?.mode === 'estimate' ||
  (Array.isArray(board.behaviour?.rules) && board.behaviour.rules.some((rule) => rule?.kind === 'answer'))))

// ---- the boards a save leaves behind -------------------------------------------------------------

const workshopOf = (record) => (record?.model?.kind === 'workshop' && record.model.workshop && typeof record.model.workshop === 'object' ? record.model.workshop : null)

/** Every board of a slate, by its id: { main: workshop, b2: workshop, … }. */
function boardsOf(slate) {
  const out = new Map()
  const main = workshopOf(slate?.creative)
  if (main) out.set(MAIN_BOARD, main)
  const more = slate?.boards && typeof slate.boards === 'object' && !Array.isArray(slate.boards) ? slate.boards : {}
  for (const [id, record] of Object.entries(more)) if (id !== MAIN_BOARD && boardIdPattern.test(id) && workshopOf(record)) out.set(id, workshopOf(record))
  return out
}

/** The slate's boards once `set` (the save's $set, its paths dotted) is written. Nothing it is given is changed. */
function after(slate, set) {
  const next = { creative: slate?.creative, boards: slate?.boards }
  for (const [path, value] of Object.entries(set)) {
    const keys = path.split('.')
    if (keys[0] !== 'creative' && keys[0] !== 'boards') continue
    let at = next
    for (const key of keys.slice(0, -1)) {
      at[key] = at[key] && typeof at[key] === 'object' ? { ...at[key] } : {}
      at = at[key]
    }
    at[keys.at(-1)] = value
  }
  return next
}

// ---- one board -----------------------------------------------------------------------------------

const days = (n) => (n === 1 ? '1 day' : `${n} days`)
/** What a card without words is called. */
export const BLANK = 'a card'
/** A card's words as a change tells them. */
export const labelOf = (card) => cut(card?.label || card?.tile?.body || '') || BLANK
const listed = (items) => (Array.isArray(items) ? items.filter(Boolean) : [])
const named = (items) => new Map(listed(items).map((item) => [item.id, item]))
const PLANS = ['launch-plan', 'hiring-plan']

/** The days a plan's task stands on: "Jan 20", "Jan 12 to Jan 14", "day 3" without a calendar. */
function dayWord(board, time) {
  const last = Math.max(time.from, time.to - 1)
  const one = (day) => dayWords(board, day).replace(/^\w{3}, /, '')
  return board.kind === 'hiring-plan' ? one(time.to) : last > time.from ? `${one(time.from)}–${one(last)}` : one(time.from)
}
/** The numbers a card stands on in a matrix, in its axes' words: "Effort 4, Impact 9". */
const scoresOf = (board, card) => (board.nest?.fields ?? []).filter(({ id, flag }) => !flag && Number.isFinite(card.fields?.[id]))
  .map(({ id, label }) => `${cut(label)} ${card.fields[id]}`).join(', ')
/** Where a tile lies on its page: "row 2, column 1". */
const cellOf = ({ cell }) => (cell ? `row ${cell.row + 1}, column ${cell.col + 1}` : '')
/** Card id → where it stands in time, on the axis, in the matrix or on the page, in words; null for a board that has no such places. */
function datesOf(board) {
  try {
    if (PLANS.includes(board.kind)) {
      const times = scheduleLaunch(board)
      // (the origin too: a day number alone would call two dates a year apart the same)
      return new Map([...times].map(([id, time]) => [id, { at: `${board.clock ? isoAt(board.clock.origin, time.from) : time.from}/${time.start}`, says: dayWord(board, time) }]))
    }
    if (board.kind === 'axis') return new Map(listed(board.cards).map((card) => [card.id, Number.isFinite(card.at) ? { at: card.at, says: axisText(board, card.at) } : { at: null, says: '' }]))
    const place = board.kind === 'nest' ? (card) => scoresOf(board, card) : board.kind === 'grid' ? cellOf : null
    if (place) return new Map(listed(board.cards).map((card) => [card.id, { at: place(card), says: place(card) }]))
  } catch { /* a plan that can't be worked out has no dates to tell */ }
  return null
}

const money = (board, value) => (Number.isFinite(value) ? `${board.forecast?.currency ?? board.budget?.currency ?? ''}${value.toLocaleString('en-US')}` : 'nothing')
const ownerOf = (board, id) => cut(board.nest?.owners?.find((owner) => owner.id === id)?.label) || 'nobody'

/** What else of a card a person changes and reads on it: → { did, from, to } or { did }. Its look and its place in a pile are not told. */
function details(board, was, next, old, card) {
  const out = []
  if (was.duration !== undefined || card.duration !== undefined) {
    const [from, to] = [old.duration ?? 1, card.duration ?? 1]
    if (from !== to) out.push({ did: 'length', from: days(from), to: days(to) })
  }
  if (!same(old.amount, card.amount)) out.push({ did: 'amount', from: money(was.board, old.amount), to: money(board, card.amount) })
  if (!same(old.points, card.points)) out.push({ did: 'points', from: String(old.points ?? 'nothing'), to: String(card.points ?? 'nothing') })
  if (!same(old.owner, card.owner)) out.push({ did: 'owner', from: ownerOf(was.board, old.owner), to: ownerOf(board, card.owner) })
  if (!same(old.dependsOn ?? [], card.dependsOn ?? [])) {
    // (by id, too: a card that is deleted later is not named)
    const names = (list, cards) => list.slice(0, 6).map((id) => ({ card: id, label: labelOf(cards.get(id)) }))
    const [had, has] = [old.dependsOn ?? [], card.dependsOn ?? []]
    const [gone, come] = [had.filter((id) => !has.includes(id)), has.filter((id) => !had.includes(id))]
    out.push({ did: 'waits', ...(come.length && { on: names(come, next.cards) }), ...(gone.length && { off: names(gone, was.cards) }) })
  }
  const flags = (one) => Object.entries(one.fields ?? {}).filter(([, value]) => !Number.isFinite(value)).sort()
  if (!same(flags(old), flags(card))) out.push({ did: 'changed' })
  else if (['band', 'range', 'row', 'tile', 'source'].some((key) => !same(old[key], card[key]))) out.push({ did: 'changed' })
  return out
}

function cardChanges(was, next) {
  const out = []
  const dates = [datesOf(was.board), datesOf(next.board)]
  const laneIn = (side, id) => cut(side.lanes.get(id)?.label)
  const dateIn = (k, id) => dates[k]?.get(id)
  const under = (side, id) => (id ? { card: id, label: labelOf(side.cards.get(id)) } : null)
  let first = null // the first task moved in time by hand: what came along is told with it
  let along = 0
  for (const card of next.cards.values()) {
    const old = was.cards.get(card.id)
    if (!old) {
      out.push({ did: 'added', card: card.id, label: labelOf(card), to: laneIn(next, card.laneId), ...(!['nest', 'grid'].includes(next.board.kind) && dateIn(1, card.id)?.says && { day: dateIn(1, card.id).says }) })
      continue
    }
    const base = { card: card.id, label: labelOf(card) }
    // (a name changed past what is shown of it reads the same twice: it is said without the names)
    if (labelOf(old) !== labelOf(card)) out.push({ did: 'renamed', ...base, from: labelOf(old) })
    else if ((old.label ?? '') !== (card.label ?? '')) out.push({ did: 'reworded', ...base })
    const item = { did: 'moved', ...base }
    if (old.laneId !== card.laneId) Object.assign(item, { from: laneIn(was, old.laneId), to: laneIn(next, card.laneId) })
    else if ((old.parentId ?? null) !== (card.parentId ?? null)) Object.assign(item, { under: under(next, card.parentId), over: under(was, old.parentId) })
    const [before, now] = [dateIn(0, card.id), dateIn(1, card.id)]
    const byHand = PLANS.includes(next.board.kind) ? ['lag', 'duration', 'dependsOn'].some((key) => !same(old[key], card[key])) || old.laneId !== card.laneId : true
    const shifted = before && now && before.at !== now.at
    if (shifted && byHand && before.says !== now.says) Object.assign(item, { was: before.says, now: now.says })
    else if (shifted && !byHand) along += 1
    if ('to' in item || 'under' in item || 'now' in item) {
      if ('now' in item) first ??= item
      out.push(item)
    }
    for (const more of details(next.board, was, next, old, card)) out.push({ ...base, ...more })
  }
  for (const card of was.cards.values()) if (!next.cards.has(card.id)) out.push({ did: 'removed', card: card.id, label: labelOf(card), from: laneIn(was, card.laneId) })
  if (along && (first ?? out[0])) (first ?? out.find((item) => ['length', 'waits', 'removed'].includes(item.did)) ?? out[0]).along = along
  return out
}

const sentence = (rule, board) => { try { return cut(ruleSentence(rule, board), RULE_LETTERS) } catch { return '' } }
const bodyOf = ({ set: _who, ...rule }) => rule

function ruleChanges(was, next) {
  const out = []
  const [had, has] = [named(was.board.behaviour?.rules), named(next.board.behaviour?.rules)]
  for (const rule of has.values()) {
    const old = had.get(rule.id)
    if (!old) out.push({ did: 'rule-added', to: sentence(rule, next.board) })
    else if (old.on !== rule.on) out.push({ did: rule.on ? 'rule-on' : 'rule-off', to: sentence(rule, next.board) })
    else if (!same(bodyOf(old), bodyOf(rule))) out.push({ did: 'rule-changed', from: sentence(old, was.board), to: sentence(rule, next.board) })
  }
  for (const rule of had.values()) if (!has.has(rule.id)) out.push({ did: 'rule-removed', from: sentence(rule, was.board) })
  return out
}

function laneChanges(was, next) {
  const out = []
  for (const lane of next.lanes.values()) {
    const old = was.lanes.get(lane.id)
    if (!old) out.push({ did: 'lane-added', to: cut(lane.label) })
    else {
      if (cut(old.label) !== cut(lane.label)) out.push({ did: 'lane-renamed', from: cut(old.label), to: cut(lane.label) })
      if ((old.capacity ?? null) !== (lane.capacity ?? null)) out.push({ did: 'limit', label: cut(lane.label), from: String(old.capacity ?? ''), to: String(lane.capacity ?? '') })
      if (!same(old.allocation, lane.allocation)) out.push({ did: 'share', label: cut(lane.label), from: money(was.board, old.allocation), to: money(next.board, lane.allocation) })
    }
  }
  for (const lane of was.lanes.values()) if (!next.lanes.has(lane.id)) out.push({ did: 'lane-removed', from: cut(lane.label) })
  return out
}

function planChanges(was, next) {
  const out = []
  const [a, b] = [was.board, next.board]
  const day = (board, offset) => dayWords(board, offset).replace(/^\w{3}, /, '')
  if (cut(a.title) !== cut(b.title)) out.push({ did: 'title', from: cut(a.title), to: cut(b.title) })
  try {
    if (a.launch && b.launch && a.launch.day !== b.launch.day && same(a.clock, b.clock)) out.push({ did: 'line', label: cut(b.launch.name || 'launch'), from: day(a, a.launch.day), to: day(b, b.launch.day) })
    if (a.clock && b.clock && a.clock.origin !== b.clock.origin) out.push({ did: 'start', from: day(a, 0), to: day(b, 0) })
  } catch { /* no dates to say */ }
  if (['forecast', 'budget', 'hiring', 'axis', 'grid'].some((key) => !same(a[key], b[key]))) out.push({ did: 'numbers' })
  return out
}

const side = (board) => ({ board, cards: named(board.cards), lanes: named(board.lanes) })

/** What changed from one board to the next (two workshops of the engine's model), in the order people ask: cards, columns, rules, the plan. */
export function boardItems(before, now) {
  if (same(before, now)) return []
  const [was, next] = [side(before), side(now)]
  return [...cardChanges(was, next), ...laneChanges(was, next), ...ruleChanges(was, next), ...planChanges(was, next)]
}

/**
 * What a save (`set`, its $set) changed on the boards of the slate as it was: { items, more } or null when it touched none.
 * Each item: { did, board? (the first board says none), card?, label?, from?, to?, was?, now?, … }.
 */
export function changesOfSave(slate, set) {
  if (!set || !Object.keys(set).some((path) => /^(creative|boards)(\.|$)/.test(path))) return null
  const [before, now] = [boardsOf(slate), boardsOf(after(slate, set))]
  const items = []
  // (kept with the change: a board that is no quiz any more, or is gone, was one then)
  const on = (id, list) => {
    const quiet = tellsAnswers(before.get(id)) || tellsAnswers(now.get(id))
    for (const item of list) items.push({ ...item, ...(id !== MAIN_BOARD && { board: id }), ...(quiet && { quiet: true }) })
  }
  for (const [id, board] of now) on(id, before.has(id) ? boardItems(before.get(id), board) : [{ did: 'board-added', label: cut(board.title) }])
  for (const [id, board] of before) if (!now.has(id)) on(id, [{ did: 'board-removed', label: cut(board.title) }])
  if (!items.length) return null
  return { items: items.slice(0, MOST_ITEMS), more: Math.max(0, items.length - MOST_ITEMS) }
}
