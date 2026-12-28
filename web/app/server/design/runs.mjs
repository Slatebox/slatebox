// A design made in steps, from the person's words to the slate: started as one metered request that goes on after the
// answer to their message, read once a second by the page, stopped, and kept as ordinary notes in one save (one Undo).
// steps.mjs makes the design; run-store.mjs holds it. What needs Meteor, the meter or a model comes in as deps.
//
// Money: the meter decides before anything is sent, and sets aside the most this run may cost (budget.mjs runMost, never
// over config.ceilingMicros). Nothing is charged until the person's page has been given a whole design (metering/context.mjs
// holdCharges) or has kept one; a run whose page never had one, stopped or closed before it came, costs them nothing, up to
// config.freeMisses a day, and its design is gone with it.
import { applyPlanToJSON, notePos } from 'slateboxjs/operations'
import { PAGE_ID } from '../exec/design-draft.mjs'
import { runMost } from './budget.mjs'
import { LEFT_MS } from './run-store.mjs'
import { makeDesign } from './steps.mjs'
import { placed } from './page.mjs'
import { pageFields } from '../../imports/api/common/design/pages.mjs'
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

/** A design's notes as the one save that puts them on this slate. */
export function writesFor(row, notes, board, shareId, { pages = false } = {}) {
  const at = placeOn(board)
  const plan = { message: `Added the ${row.label}`, operations: pages ? asPages(placed(notes, at), row.label, row.design?.page?.said) : placed(notes, at) }
  return [{ n: 1, method: 'slates.applyOperations', input: { shareId, plan, userMessage: row.message, expectedRevision: board.revision ?? 0 } }]
}

/** The notes as a real page of a design with its parts on it (slateboxjs src/design), where the studio is on. */
function asPages([page, ...parts], label, said = '') {
  const id = page.ids[0], name = label[0].toUpperCase() + label.slice(1)
  const alone = ({ groupId: _group, ...style }) => style // its parts are pressed one by one, as on a ready-made page; they go with the page all the same
  const names = { back: 'Behind', main: 'Drawing', small: 'Small drawing', front: 'In front' }
  return [
    { ...page, style: { ...alone(page.style), page: pageFields({ width: page.width, height: page.height, said }, name) } },
    ...parts.map((note) => {
      const part = note.ids[0].split('-').at(-1)
      return { ...note, style: { ...alone(note.style), design: { page: id, ...(part === 'photo' ? { slot: 'picture' } : { part: names[part] ?? 'Words' }) } } }
    }),
  ]
}

/** Where the n-th design of a choice stands: one beside the other, each its own notes. */
const besideRow = (row, n, takes) => {
  const at = Object.keys(takes ?? {}).map(Number).sort((a, b) => a - b).indexOf(n)
  const width = row.design?.page?.width ?? 0
  return at < 1 ? row : { ...row, page: { ...row.page, x: row.page.x + at * (width + Math.max(BESIDE, Math.round(width * 0.12))), id: `${row.page.id}-take${n}` } }
}

/** What the page draws: the notes as they will be saved, and the page's own box. */
export function canvasOf(row, notes) {
  const operations = placed(notes, row.page)
  const { x, y, width, height } = operations[0]
  return { nodes: applyPlanToJSON({ options: {}, nodes: [] }, { message: 'Preview', operations }).slate.nodes, links: [], design: { x, y, width, height } }
}

class NothingMade extends Error {}

/**
 * deps: { store, metered(opts, fn), holdCharges(), settleCharges(made), overspent() → whether today's own costs are at
 *   their ceiling, ask(step, request, options), picture, pixels, examples, beatMs?, warn? }
 */
export function createDesignRuns(deps) {
  const { store, warn = console.warn } = deps

  async function run({ id, userId, design, config, routes, trial, withoutExamples, choose }, action) {
    const stopping = new AbortController()
    const beatMs = deps.beatMs ?? BEAT_MS
    let shown = false
    let paid = false // they have a design, and its calls are charged
    let had = false
    const settle = async () => { if (!paid) { paid = true; await deps.settleCharges(true) } }
    const mark = async () => { const { stop, sent } = await store.beat(id); if (sent) await settle(); if (stop) stopping.abort() }
    // per-pod: the mark of the server that is making this run
    const beat = setInterval(() => { mark().catch(() => {}) }, beatMs)
    // held until there is something to show; past the day's free misses, or once our own costs are at their ceiling, not
    const free = await Promise.all([store.unmade(userId), deps.overspent()]).then(([unmade, over]) => unmade < config.freeMisses && !over, () => false)
    const held = free && deps.holdCharges()
    let made = null
    try {
      made = await makeDesign({
        signal: stopping.signal, picture: deps.picture, pixels: deps.pixels, examples: async (request) => (withoutExamples ? [] : deps.examples({ ...request, userId, trial, route: routes.idea.chosen })),
        ask: (step, request, options) => deps.ask(step, request, { ...options, userId }),
        progress: (step) => store.step(id, step),
        publish: async ({ n, stage, notes, words, idea, left, say, take }) => {
          const on = await store.show(id, { n, stage, take, notes, words: words.map((word) => word.text), ours: words.find((word) => word.by === 'ours')?.text, left, say, idea: idea.idea })
          if (on) shown = true
          else stopping.abort()
        },
        ...(choose && { choose: async () => {
          await store.choosing(id)
          const last = Date.now() + (deps.chooseMs ?? CHOOSE_MS)
          while (!stopping.signal.aborted && Date.now() < last) {
            const n = await store.picked(id).catch(() => null)
            if (n) return { n }
            await new Promise((resolve) => { setTimeout(resolve, Math.min(beatMs, 500)) })
          }
          return null
        } }),
      }, { design, config: { ...config, ceilingMicros: Math.min(config.ceilingMicros, action?.ceilingMicros ?? Infinity) }, routes, recent: await store.recent(userId).catch(() => []) })
    } catch (error) {
      warn('[design] run failed:', error?.message)
    } finally {
      clearInterval(beat)
      // done before their page asked again: it is charged when the page has it, or not at all (nor when the row can't be read)
      const last = Date.now() + LEFT_MS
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
      had = paid
      if (!paid) {
        paid = true
        await deps.settleCharges(false)
        if (held && made?.spent.calls !== 0) await store.addUnmade(userId).catch(() => {})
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
    async start({ id, userId, boardId, shareId, message, design, config, routes, slot = async () => {}, beside = false, trial = false, withoutExamples = false, choose = false }) {
      const prices = { idea: routes.idea.price, draw: routes.draw.price, look: routes.look.price }
      const cost = runMost(config, prices)
      let begun
      const accepted = new Promise((resolve) => { begun = resolve })
      const most = Math.min(cost.mostMicros || config.ceilingMicros, config.ceilingMicros)
      const done = deps.metered({ estimateMicros: Math.min(Math.max(cost.typicalMicros, cost.leastMicros, 1), most), ceilingMicros: most, ...(cost.perCallMicros > 0 && { perCallMicros: cost.perCallMicros }), userId }, async (action) => {
        await slot()
        await store.open({ id, userId, boardId, shareId, message, label: design.label, page: { x: design.page.x, y: design.page.y, id: design.page.id }, ...(choose && { design }), beside })
        begun()
        return run({ id, userId, design, config, routes, trial, withoutExamples, choose }, action)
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
      // side by side, every design that landed since they asked last; after that, the newest version alone
      const takes = []
      const landed = Object.keys(row.takes ?? {}).map(Number).filter((n) => n > seen).sort((a, b) => a - b)
      for (const [i, n] of landed.entries()) {
        const one = await store.version(id, userId, n)
        if (one) takes.push({ n, ...one.take, canvas: canvasOf(besideRow(row, n, row.takes), one.notes), labels: one.words, ours: one.ours, left: one.left ?? [], ...(one.say && { say: one.say }), at: i })
      }
      const version = row.n > seen && !row.takes?.[row.n] ? await store.version(id, userId, row.n) : null
      return {
        state, step: row.step, n: row.n, label: row.label,
        ...(takes.length && { takes: takes.map(({ at: _at, ...one }) => one) }), ...(row.picked && { picked: row.picked }),
        ...(version && { canvas: canvasOf(row, version.notes), labels: version.words, ours: version.ours, left: version.left ?? [], ...(version.say && { say: version.say }) }),
        ...(state === 'question' && { question: row.question }), ...(state !== 'running' && row.reason && { reason: row.reason }),
      }
    },
    /** What a finished run used, for the lab: whole, how many seconds until there was something to show. */
    async used({ id, userId }) {
      const row = await store.read(id, userId, { state: 1, spent: 1, createdAt: 1, firstAt: 1, log: 1, reason: 1 })
      return row && { state: row.state, reason: row.reason ?? null, micros: row.spent?.micros ?? null, tokens: row.spent?.tokens ?? null, calls: row.spent?.calls ?? null, wholeSeconds: row.firstAt ? Math.round((row.firstAt - row.createdAt) / 100) / 10 : null, examples: (row.log ?? []).find((line) => line.name === 'examples')?.count ?? 0, log: row.log ?? [] }
    },
    stop: ({ id, userId }) => store.stop(id, userId),
    /** They took one of the designs side by side: 'finish' (it is being finished), 'made' (theirs as it is drawn) or null. */
    pick: ({ id, userId, n }) => store.pick(id, userId, n),
    /** The words a run was asked for with, and the slate, or null. */
    of: ({ id, userId }) => store.read(id, userId, { message: 1, boardId: 1 }),
    /** What a run was asked for, to make three more of: { message, label, boardId, design, ideas } or null. */
    async asked({ id, userId }) {
      const row = await store.read(id, userId, { message: 1, label: 1, boardId: 1, design: 1, takes: 1 })
      return row?.design ? { message: row.message, label: row.label, boardId: row.boardId, design: row.design, ideas: row.takes ?? {} } : null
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
        const writes = writesFor(row, version.notes, now, shareId, { pages: deps.pages?.() }), tries = (entry?.tries ?? 0) + 1
        entry = await store.keep(id, userId, { writes, pageId: writes[0].input.plan.operations[0].ids[0], execId: `design${id}${take ? `n${take}` : ''}${tries > 1 ? `t${tries}` : ''}`, tries }, { n, take, over: entry?.execId ?? null })
      } else entry = await store.keep(id, userId, entry, { n, take })
      if (!entry) return null
      return { id, uid: userId, boardId: row.boardId, writes: entry.writes, execId: entry.execId, pageId: entry.pageId, take, message: row.message, kept: entry.saved === true, design: true }
    },
    saved: ({ id, userId, take = null }) => store.saved(id, userId, take),
    unkeep: ({ id, userId, take = null }) => store.unkeep(id, userId, take),
  }
}
