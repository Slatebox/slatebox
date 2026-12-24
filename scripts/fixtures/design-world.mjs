// A slate that is only notes in memory, a server that is a stand-in, and Ask Slatebox's hold on designs over both
// (ui/components/design/talk.mjs). The operations are applied by the engine's own code. For the tests of designs by talking.
import { applyPlanToJSON } from 'slateboxjs/operations'
import { createDesignTalk } from '../../web/app/imports/ui/components/design/talk.mjs'
import { watchDesign } from '../../web/app/imports/api/common/design/watch.mjs'
import { optionsOf } from '../../web/app/imports/api/common/design/pages.mjs'
import * as starters from '../../web/app/imports/api/common/make/starters.mjs'
import { DESIGN_FONTS_HERE, board, invitation, story } from './design-page.mjs'

export function world({ nodes = [...invitation({ first: true }), ...board(), ...story()], server = {}, kit = { hasKit: false }, host = {} } = {}) {
  let slate = { options: { id: 's' }, nodes: structuredClone(nodes) }, selected = null, moves = 0
  const steps = [], calls = [], said = {}, seen = [], looked = [], chosen = [], photos = [], called = [], atKeep = []
  const change = (next) => { steps.push(slate); slate = next; moves += 1 }
  const own = {
    shareId: 's1', beatMs: 1, can: { cutOut: false }, nodes: () => structuredClone(slate.nodes), selected: () => selected, pageInView: () => 'inv', kit: async () => kit,
    async apply(plans, message) { let next = slate; for (const operations of plans) next = applyPlanToJSON(next, { message, operations }, { fonts: DESIGN_FONTS_HERE }).slate; change(next) },
    undo: async () => { slate = steps.pop(); moves += 1 }, canUndo: () => steps.length > 0, mark: () => moves, settled: async () => {},
    keep: async (id, n) => { calls.push(['keep', id, n]); atKeep.push(talk.state().choice); if (server.refuses) throw new Error('No room.'); const take = (server.takes ?? []).find((one) => one.n === n); change({ ...slate, nodes: [...slate.nodes, ...structuredClone(take.canvas.nodes)] }) },
    look: (box) => looked.push(box), choose: (id) => chosen.push(id), call: async (method, ...args) => { calls.push([method, ...args]); return server.call(method.split('.')[1], ...args) },
    say: (turn, reply) => { said[turn] = reply }, change: (state) => seen.push(state), photos: (detail) => photos.push(detail), called: (name) => called.push(name), starters: async () => starters,
    watch: (options) => watchDesign({ ...options, everyMs: 1, chooseMs: 1 }), ...host,
  }
  const talk = createDesignTalk(own)
  let n = 0
  return { talk, host: own, atKeep, called, calls, said, seen, looked, chosen, photos, ask: (text, ids = null) => { selected = ids; return talk.answer(text, { turn: `t${(n += 1)}` }) }, state: () => talk.state(), nodes: () => slate.nodes, by: (id) => optionsOf(slate.nodes).find((o) => o.id === id),
    someone: () => { slate = { ...slate, nodes: slate.nodes.map((node) => (node.options.id === 'inv-line' ? { ...node, options: { ...node.options, text: 'are to marry' } } : node)) } }, mine: () => { moves += 1 }, edit: (id, changes) => { slate = { ...slate, nodes: slate.nodes.map((node) => (node.options.id === id ? { ...node, options: { ...node.options, ...changes } } : node)) }; moves += 1 } }
}
