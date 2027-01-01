// A design made in steps, from the person's words to the slate: started as one metered request that goes on after the
// answer to their message, read once a second by the page, stopped, and kept as ordinary notes in one save (one Undo).
// steps.mjs makes the design; run-store.mjs holds it. What needs Meteor, the meter or a model comes in as deps.
//
// Money: the meter decides before anything is sent, and sets aside the most this run may cost (budget.mjs runMost, never
// over config.ceilingMicros). Nothing is charged until the person's page has been given a whole design (metering/context.mjs
// holdCharges) or has kept one; a run whose page never had one, stopped or closed before it came, costs them nothing, however
// many there were, and its design is gone with it. Who pays nothing waits until tomorrow when those cost too much in a day
// (metering/unmade-limit.mjs designsFailed, freeDesignsMicros).
import { applyPlanToJSON, notePos } from 'slateboxjs/operations'
import { loadContent } from 'slateboxjs/design'
import { PAGE_ID } from '../exec/design-draft.mjs'
import { runMost } from './budget.mjs'
import { LEFT_MS } from './run-store.mjs'
import { makeDesign } from './steps.mjs'
import { formatPlans } from './formats.mjs'
import { inPlans, oneDesign, placed } from './page.mjs'
import { makeReady, readyCost } from './ready/make.mjs'
import { notMadeYet } from '../../imports/api/common/chat-words.mjs'
import { LINES, PATTERN, pageFields } from '../../imports/api/common/design/pages.mjs'
import { boardAreas } from '../actions/beside-boards.mjs'

const BESIDE = 80
const BEAT_MS = 2000
/** How long the designs wait side by side with their server ready to finish one. After it they can still be taken as drawn. */
const CHOOSE_MS = 10 * 60_000

/** Beside everything on the slate, its boards too (they are not among its notes), under an id no note there has. */
export function placeOn(board) {
  const nodes = (board?.nodes || []).filter((node) => node?.options)
  const boxes = [...nodes.map(({ options }) => ({ ...notePos(options), w: Number(options.width) })), ...boardAreas(board).map(({ x, y, width }) => ({ x, y, w: width }))].filter(({ x, y, w }) => [x, y, w].every(Number.isFinite) && w > 0)
  const taken = (id) => nodes.some(({ options }) => String(options.id ?? '').startsWith(id))
  let id = PAGE_ID
  for (let n = 2; taken(id); n += 1) id = `${PAGE_ID}-of${n}`
  return boxes.length ? { x: Math.round(Math.max(...boxes.map((b) => b.x + b.w)) + BESIDE), y: Math.round(Math.min(...boxes.map((b) => b.y))), id } : { x: 0, y: 0, id }
}

/** Whether a kept design is on this slate: its page is. */
export const holds = (board, pageId) => (board?.nodes || []).some((node) => node?.options?.id === pageId)

/** A design's notes as the saves that put them on this slate, and those that make it in the other sizes they asked for. */
export function writesFor(row, notes, board, shareId, { pages = false, mate = null } = {}) {
  const at = placeOn(board)
  // (another size of a page that is there: the two are one design from now on)
  const first = mate?.stamp && holds(board, mate.pageId) ? [{ kind: 'update_nodes', target: { ids: [mate.pageId] }, changes: { page: { set: {} } } }] : []
  const own = notes[0].style?.page, all = [...oneDesign(placed(notes, at)), ...first], plans = inPlans(pages && !own ? asPages(all, row.label, row.design?.page?.said) : all)
  // a page of many parts is more than one plan: the slate goes one revision on with each, and their one Keep is one step to undo
  const made = plans.map((operations) => ({ message: `Added the ${row.label}`, operations }))
  // (a page made in steps; one from a template is laid out anew in another size, ready/again.mjs)
  const also = pages && !own && made.length === 1 ? formatPlans({ design: row.design, board, plan: made[0], pageId: made[0].operations[0].ids[0] }) : []
  // (another size is made on the slate as the save before it leaves it: `after`, server/exec/conversation.mjs keep)
  return [...made, ...also].map((plan, i) => ({ n: i + 1, method: 'slates.applyOperations', ...(i >= made.length && { after: true }), input: { shareId, plan, userMessage: row.message, expectedRevision: (board.revision ?? 0) + i } }))
}

/** The writes of a page from a template, and after them the ones of its other sizes (`also`, ready/make.mjs), each beside what is there then and one design with it. */
export function withSizes(writes, also, { row, board, shareId }) {
  const pageId = writes[0].input.plan.operations[0].ids[0], out = [...writes], onto = (nodes, { input }) => applyPlanToJSON({ options: {}, nodes }, structuredClone(input.plan)).slate.nodes
  let nodes = writes.reduce(onto, structuredClone(board.nodes ?? [])), index = writes.flatMap(({ input }) => input.plan.operations).filter(({ style }) => style?.page).length
  for (const { label, notes } of also) {
    const name = label[0].toUpperCase() + label.slice(1), sheets = notes.map((note) => (note.style?.page ? { ...note, style: { ...note.style, page: { ...note.style.page, set: pageId, index: index++, name } } } : note))
    const more = writesFor({ ...row, label, design: null }, sheets, { ...board, nodes }, shareId, { mate: { pageId, stamp: out.length === writes.length } })
    nodes = more.reduce(onto, nodes)
    for (const { input, ...write } of more) out.push({ ...write, n: out.length + 1, after: true, input: { ...input, expectedRevision: (board.revision ?? 0) + out.length } })
  }
  return out
}

/** The notes as a real page of a design with its parts on it (slateboxjs src/design), where the studio is on. */
function asPages([page, ...parts], label, said = '') {
  const id = page.ids[0], name = label[0].toUpperCase() + label.slice(1)
  const alone = ({ groupId: _group, ...style }) => style // its parts are pressed one by one, as on a ready-made page; they go with the page all the same
  const names = { back: 'Behind', main: 'Drawing', small: 'Small drawing', front: 'In front' }
  return [
    { ...page, style: { ...alone(page.style), page: pageFields({ width: page.width, height: page.height, said }, name) } },
    ...parts.map((note) => {
      // (a dish and its price are called as on a ready-made menu, so "the burrito is 12 now" finds them)
      const part = note.ids[0].split('-').at(-1), row = /^(dish|price)(\d+)$/.exec(part)
      return { ...note, style: { ...alone(note.style), design: { page: id, ...(part === 'photo' ? { slot: 'picture' } : { part: row ? `${row[1] === 'dish' ? 'Dish' : 'Price'} ${row[2]}` : names[part] ?? (/^mark\d+$/.test(part) ? PATTERN : /^line\d+$/.test(part) ? LINES : 'Words') }) } } }
    }),
  ]
}

/** Where the n-th design of a choice stands: one beside the other, each its own notes. */
const besideRow = (row, n, takes) => {
  const at = Object.keys(takes ?? {}).map(Number).sort((a, b) => a - b).indexOf(n)
  const width = row.design?.page?.wide ?? row.design?.page?.width ?? 0
  return at < 1 ? row : { ...row, page: { ...row.page, x: row.page.x + at * (width + Math.max(BESIDE, Math.round(width * 0.12))), id: `${row.page.id}-take${n}` } }
}

/** What the page draws: the notes as they will be saved, and the page's own box. */
export function canvasOf(row, notes) {
  const operations = placed(notes, row.page)
  const { x, y, width, height } = operations[0]
  const slate = inPlans(operations).reduce((now, some) => applyPlanToJSON(now, { message: 'Preview', operations: some }).slate, { options: {}, nodes: [] })
  return { nodes: slate.nodes, links: [], design: { x, y, width, height } }
}

/** The same of a page that was changed where it is. */
function changedOf({ nodes, pageId }) {
  const { options } = nodes.find((node) => node.options.id === pageId), { x, y } = notePos(options)
  return { nodes, links: [], design: { x, y, width: Number(options.width), height: Number(options.height) } }
}
/** The other sizes as they were saved, each with what it was made of: [{ pageId, ready }]. */
const alsoOn = (writes, also) => {
  const first = writes.filter(({ after }) => after).map(({ input }) => input.plan.operations[0]).filter(({ style }) => style?.page)
  return also.map(({ ready }, i) => ({ pageId: first[i]?.ids[0], ready })).filter(({ pageId }) => pageId)
}
/** A change of a page as the writes that make it. */
const writesOn = (row, { operations }, board, shareId) => inPlans(operations).map((some, i) => ({ n: i + 1, method: 'slates.applyOperations', input: { shareId, plan: { message: `Changed the ${row.label}`, operations: some }, userMessage: row.message, expectedRevision: (board.revision ?? 0) + i } }))

class NothingMade extends Error {}

/**
 * deps: { store, metered(opts, fn), holdCharges(), settleCharges(made, { failed }), costApart?(), ask(step, request, options), picture, pixels, examples,
 *   teamLogo?({ userId, slateId, teamId, plate }) (team-logo.mjs), beatMs?, warn? }
 */
export function createDesignRuns(deps) {
  const { store, warn = console.warn } = deps

  async function run({ id, userId, boardId, teamId, design, config, routes, trial, withoutExamples, choose, served }, action) {
    const stopping = new AbortController()
    const beatMs = deps.beatMs ?? BEAT_MS
    let shown = false
    let paid = false // they have a design, and its calls are charged
    let had = false
    const settle = async () => { if (!paid) { paid = true; await deps.settleCharges(true) } }
    const mark = async () => { const { stop, sent } = await store.beat(id); if (sent) await settle(); if (stop) stopping.abort() }
    // per-pod: the mark of the server that is making this run
    const beat = setInterval(() => { mark().catch(() => {}) }, beatMs)
    // held until there is something to show (a page from a template may turn out not to hold what they said: it is made the usual way then, and only that is paid for)
    const held = deps.holdCharges()
    let made = null
    try {
      made = await (served ? makeReady : makeDesign)({
        signal: stopping.signal, picture: deps.picture, pixels: deps.pixels, costApart: deps.costApart, examples: async (request) => (withoutExamples ? [] : deps.examples({ ...request, userId, trial, route: routes.idea.chosen })),
        ask: (step, request, options) => deps.ask(step, request, { ...options, userId }),
        progress: (step) => store.step(id, step), logo: deps.teamLogo && ((how) => deps.teamLogo({ userId, slateId: boardId, teamId: teamId ?? null, plate: how?.plate === true })),
        remember: (words) => store.remember(id, words).catch(() => {}),
        publish: async ({ n, stage, notes, words, idea, left, lang, say, take, ready, also, change, notYet = design.ready?.notYet ?? design.notYet }) => {
          const on = await store.show(id, { n, stage, take: choose || !served ? take : null, notes, words: words.map((word) => word.text), ours: words.find((word) => word.by === 'ours')?.text, left, lang, say: change ? say : [say, notMadeYet(notYet, lang)].filter(Boolean).join(' '), idea: idea.idea, ...(ready && { ready }), ...(also && { also }), ...(change && { change }) })
          if (on) shown = true
          else stopping.abort()
        },
        ...(choose && !served && { choose: async () => {
          await store.choosing(id)
          const last = Date.now() + (deps.chooseMs ?? CHOOSE_MS)
          while (!stopping.signal.aborted && Date.now() < last) {
            const n = await store.picked(id).catch(() => null)
            if (n) return { n }
            await new Promise((resolve) => { setTimeout(resolve, Math.min(beatMs, 500)) })
          }
          return null
        } }),
      }, { design, config: { ...config, ceilingMicros: Math.min(config.ceilingMicros, action?.ceilingMicros ?? Infinity) }, routes, recent: await store.recent(userId).catch(() => []), ...(served && { served, count: choose ? 3 : 1 }) })
    } catch (error) {
      warn('[design] run failed:', error?.message)
    } finally {
      clearInterval(beat)
      // done before their page asked again: it is charged when the page has it, or not at all (nor when the row can't be read)
      const last = Date.now() + LEFT_MS, arrived = shown
      while (shown && !paid && Date.now() < last) {
        await mark().catch(() => {})
        if (paid || stopping.signal.aborted) break
        await new Promise((resolve) => { setTimeout(resolve, Math.min(beatMs, 500)) })
      }
      // free only when there is nothing of it left to read or keep; a page that had one, or kept one, in this moment pays
      if (shown && !paid && held) {
        const gone = await store.giveUp(id).catch(() => true)
        if (gone) shown = false
        else await settle()
      }
      // stopped or left since the last look: the row knows it, this server not yet
      if (!arrived && !paid && !stopping.signal.aborted) await mark().catch(() => {})
      had = paid
      if (!paid) {
        paid = true
        // it could not be made: not one they stopped or left, not a question, and not one that is now made the usual way (that one tells)
        await deps.settleCharges(false, { failed: !arrived && !stopping.signal.aborted && made?.state !== 'question' && made?.reason !== 'unfit' })
      }
      await store.end(id, { state: shown ? 'made' : made?.state === 'question' ? 'question' : 'none', reason: made?.stopped ? 'stopped' : made?.reason ?? (made ? null : 'failed'), question: made?.question, spent: made?.spent, log: made?.log }).catch((error) => warn('[design] run not closed:', error?.message))
    }
    // the request is given back: it brought the person nothing
    if (!had) throw new NothingMade()
    return made
  }

  return {
    /** Starts one, once the meter has said who pays. Throws its refusal, and what slot() throws (the wait
     * between drafts). beside: their other runs go on (the lab). trial: said to the example library. → { done } a promise nobody has to wait for. */
    async start({ id, userId, boardId, teamId, shareId, message, design, config, routes, slot = async () => {}, beside = false, trial = false, withoutExamples = false, choose = false, served = null }) {
      const prices = { idea: routes.idea.price, draw: routes.draw?.price ?? null, look: routes.look?.price ?? null }
      const cost = served ? readyCost(config, prices.idea, routes.draw && { draw: prices.draw, look: prices.look }) : runMost(config, prices)
      let begun
      const accepted = new Promise((resolve) => { begun = resolve })
      const most = Math.min(cost.mostMicros || config.ceilingMicros, config.ceilingMicros)
      // a page whose words are there already asks nobody: it is no request of theirs
      const metered = served && design.ready ? (_, make) => make(null) : deps.metered
      const done = metered({ estimateMicros: Math.min(Math.max(cost.typicalMicros, cost.leastMicros, 1), most), ceilingMicros: most, ...(cost.perCallMicros > 0 && { perCallMicros: cost.perCallMicros }), userId }, async (action) => {
        await slot()
        const { again: _again, ...asked } = design // (the page as it was is not the next one's)
        await store.open({ id, userId, boardId, shareId, message, label: design.label, page: { x: design.page.x, y: design.page.y, id: design.page.id }, ...((choose || design.pieces) && { design: asked }), beside })
        begun()
        return run({ id, userId, boardId, teamId, design, config, routes, trial, withoutExamples, choose, served }, action)
      })
      const quiet = done.catch((error) => { if (!(error instanceof NothingMade)) throw error; return null })
      quiet.catch(() => {})
      await Promise.race([accepted, quiet])
      return { done: quiet }
    },
    /** What the page is told. seen: the version it has already drawn. */
    async read({ id, userId, seen = 0 }) {
      const row = await store.read(id, userId, { log: 0, spent: 0, writes: 0, versions: 0 })
      if (!row) return null
      const state = store.stateOf(row)
      // (this may be another server than the one that made it: a page's own keys need the engine's design part)
      if (row.n > seen) await loadContent()
      // side by side, every design that landed since they asked last; after that, the newest version alone
      const takes = []
      const landed = Object.keys(row.takes ?? {}).map(Number).filter((n) => n > seen).sort((a, b) => a - b)
      for (const [i, n] of landed.entries()) {
        const one = await store.version(id, userId, n)
        if (one) takes.push({ n, ...one.take, canvas: one.change ? changedOf(one.change) : canvasOf(besideRow(row, n, row.takes), one.notes), ...(one.change && { on: one.change.pageId }), labels: one.words, ours: one.ours, left: one.left ?? [], ...(one.lang && { lang: one.lang }), ...(one.say && { say: one.say }), at: i })
      }
      const version = row.n > seen && !row.takes?.[row.n] ? await store.version(id, userId, row.n) : null
      return {
        state, step: row.step, n: row.n, label: row.label,
        ...(takes.length && { takes: takes.map(({ at: _at, ...one }) => one) }), ...(row.picked && { picked: row.picked }),
        ...(version && { canvas: version.change ? changedOf(version.change) : canvasOf(row, version.notes), ...(version.change && { on: version.change.pageId }), labels: version.words, ours: version.ours, left: version.left ?? [], ...(version.lang && { lang: version.lang }), ...(version.say && { say: version.say }) }),
        ...(state === 'question' && { question: row.question }), ...(state !== 'running' && row.reason && { reason: row.reason }),
      }
    },
    /** What a finished run used, for the lab: whole, how many seconds until there was something to show. */
    async used({ id, userId }) {
      const row = await store.read(id, userId, { state: 1, spent: 1, createdAt: 1, firstAt: 1, log: 1, reason: 1 })
      return row && { state: row.state, reason: row.reason ?? null, micros: row.spent?.micros ?? null, tokens: row.spent?.tokens ?? null, calls: row.spent?.calls ?? null, wholeSeconds: row.firstAt ? Math.round((row.firstAt - row.createdAt) / 100) / 10 : null, examples: (row.log ?? []).find((line) => line.name === 'examples')?.count ?? 0, log: row.log ?? [] }
    },
    /** Whether this one held too little of what they said, asked once: their request goes the usual way, without a wait. */
    unfit: ({ id, userId }) => store.unfit(id, userId),
    stop: ({ id, userId }) => store.stop(id, userId),
    /** They took one of the designs side by side: 'finish' (it is being finished), 'made' (theirs as it is drawn) or null. */
    pick: ({ id, userId, n }) => store.pick(id, userId, n),
    /** The words a run was asked for with, and the slate, or null. */
    of: ({ id, userId }) => store.read(id, userId, { message: 1, boardId: 1 }),
    /** What a run was asked for, to make three more of: { message, label, boardId, design, ideas } or null. */
    async asked({ id, userId }) {
      const row = await store.read(id, userId, { message: 1, label: 1, boardId: 1, design: 1, takes: 1, words: 1 })
      return row?.design ? { message: row.message, label: row.label, boardId: row.boardId, design: row.design, ideas: row.takes ?? {}, ...(row.words && { ready: row.words }) } : null
    },
    /**
     * The preview of a design as canvasConversation.keep saves one, or null when the id is not one. n: the version on their
     * screen, which only their page knows: a newer one may have been on its way when they pressed Keep. Kept before: the same
     * writes again while it is on the slate or on its way there; new ones once it was taken off (an Undo) or refused.
     * fresh: reads the slate again. What the row says is older than that slate, so a save that landed in between is seen.
     */
    async kept({ id, userId, board, shareId, n, fresh = async () => board }) {
      const row = await store.read(id, userId)
      const version = Number.isInteger(n) && n > 0 && n <= (row?.n ?? 0) ? row.versions?.[n] : null
      if (!version || row.boardId !== board._id) return null
      const take = row.takes ? n : null
      let entry = row.kept?.[take ?? 'one'] ?? null
      const now = entry?.saved || entry?.refused ? await fresh() : board
      if (!entry || ((entry.saved || entry.refused) && !holds(now, entry.pageId))) {
        const writes = version.change ? writesOn(row, version.change, now, shareId) : withSizes(writesFor(row, version.notes, now, shareId, { pages: deps.pages?.(), mate: version.ready?.mate }), version.also ?? [], { row, board: now, shareId }), tries = (entry?.tries ?? 0) + 1
        entry = await store.keep(id, userId, { writes, pageId: version.change?.pageId ?? writes[0].input.plan.operations[0].ids[0], execId: `design${id}${take ? `n${take}` : ''}${tries > 1 ? `t${tries}` : ''}`, tries }, { n, take, over: entry?.execId ?? null })
      } else entry = await store.keep(id, userId, entry, { n, take })
      if (!entry) return null
      return { id, uid: userId, boardId: row.boardId, writes: entry.writes, execId: entry.execId, pageId: entry.pageId, take, message: row.message, kept: entry.saved === true, design: true, ...(version.ready && { ready: version.ready }),
        ...(version.also && { also: alsoOn(entry.writes, version.also) }) }
    },
    saved: ({ id, userId, take = null }) => store.saved(id, userId, take),
    unkeep: ({ id, userId, take = null }) => store.unkeep(id, userId, take),
  }
}
