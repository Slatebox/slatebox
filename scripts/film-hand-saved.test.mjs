// A scene somebody set by hand is in every shape of the video wherever the saved presentation keeps its mark: in its own steps
// (`viewpoints`, a presentation without a style), in the deck a worn style plays (`deck.steps`), and in what that style is made from
// (`direction.steps`), which is where a style worn anew takes it from. Each of the three alone, by the way a video is asked for.
//   Run by itself: node --import ./scripts/one-engine.mjs --test scripts/film-hand-saved.test.mjs
import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { HANDS, openStands, setByHand, skip } from './lib/film-stands.mjs'
import { systemMap, worn } from './lift-fixtures.mjs'
import { videoOf } from '../web/app/imports/ui/components/presentations/video/source.mjs'

const ALL = ['web', 'api', 'db', 'queue', 'mail'], ABOUT = [ALL, ['api', 'db', 'queue'], ['queue', 'mail'], ['web', 'api'], ['db', 'queue']]
const lifts = (turn) => ABOUT.map((_, k) => (k ? { turn: k % 2 ? -24 : 26, tilt: 52, lens: 0.5, set: true, ...HANDS[(turn + k) % HANDS.length] } : null))
const points = (marks) => ABOUT.map((nodeIds, k) => ({ sid: `s${k}`, nodeIds, narrative: `Part ${k + 1}`, duration: 3000, ...(marks?.[k] && { lift: marks[k] }) }))
const direction = (marks) => ({ style: { id: 'stage' }, title: 'How it works', closing: 'Thank you', steps: ABOUT.map((nodeIds, k) => ({ sid: `s${k}`, layout: k ? 'group' : 'overview', nodeIds, caption: `Part ${k + 1}`, ...(marks?.[k] && { lift: marks[k] }) })) })
const ROWS = {
  viewpoints: (marks) => ({ slate: systemMap(), viewpoints: points(marks), deck: null }),
  'deck.steps': (marks) => {
    const { slate, deck } = worn(systemMap(), 'stage', direction()), at = (step) => ABOUT.findIndex((ids, k) => k && ids.join() === (step.nodeIds ?? []).join())
    return { slate, viewpoints: points(), direction: direction(), deck: { ...deck, steps: deck.steps.map((step) => (at(step) > 0 ? { ...step, lift: marks[at(step)] } : step)) } }
  },
  'direction.steps': (marks) => ({ ...worn(systemMap(), 'stage', direction(marks)), viewpoints: points(), direction: direction(marks) }),
}
let page = null
after(() => page?.close())
for (const [where, make] of Object.entries(ROWS)) test(`a mark that stands in ${where} alone: what was in view is in view in every shape`, { skip, timeout: 240000 }, async () => {
  page ??= await openStands()
  const looked = []
  for (const turn of [0, 3]) {
    const marks = lifts(turn), { slate, ...row } = make(marks), slateJSON = JSON.stringify(slate)
    const film = await videoOf({ shareId: 'one', slateJSON, call: async (name) => (name === 'presentations.forPlayer' ? { presentations: [{ _id: 'p', name: 'The system', showNarrative: true, ...row }] } : null) })
    assert.equal(film.problem, undefined)
    assert.deepEqual(film.deck.steps.map(({ lift }) => lift).filter((lift) => lift?.set).map(({ near, x, y }) => [near, x, y]), marks.filter(Boolean).map(({ near, x, y }) => [near, x, y]), 'every mark is in what the video plays')
    assert.deepEqual(await setByHand(page.tab, `saved-${where}-${turn}`, { ...row, deck: film.deck, slateJSON, showNarrative: false }, looked), [])
  }
  assert.ok(looked.length >= 8, `${looked.length} pictures looked at`)
})
