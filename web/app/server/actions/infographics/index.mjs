// The infographics actions (docs/infographics-contract.md §8): infographics.plan, create, get, update, themes and hero
// (AppC) and infographics.export and sendToCanva (AppD), one file each in this folder. Each builder appends its own
// imports and entries; nothing else edits this list.
// AppC
import plan from './plan.mjs'
import create from './create.mjs'
import get from './get.mjs'
import update from './update.mjs'
import themes from './themes.mjs'
import hero from './hero.mjs'
// AppD: infographics.export (+ infographics.fonts, the Export menu's font subsets, a Meteor method only) and
// infographics.sendToCanva.
import exportActions from './export.mjs'
import canvaActions from './canva.mjs'
// Native slates (§12): the facts on the notes, and a re-layout from them as a suggestion.
import factActions from './facts.mjs'
import relayout from './relayout.mjs'

export default [
  // AppC
  plan, create, get, update, themes, hero,
  // AppD
  ...exportActions,
  ...canvaActions,
  // native slates
  ...factActions,
  relayout,
]
