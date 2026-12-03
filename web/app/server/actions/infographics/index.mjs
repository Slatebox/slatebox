// The infographics actions (docs/infographics-contract.md §8): infographics.plan, create, get,
// update, themes and hero (AppC) and infographics.export and sendToCanva (AppD), one file each in
// this folder. Each builder appends its own imports and entries; nothing else edits this list.
// AppD: infographics.export (+ infographics.fonts, the Export menu's font subsets, a Meteor method
// only) and infographics.sendToCanva.
import exportActions from './export.mjs'
import canvaActions from './canva.mjs'

export default [
  ...exportActions,
  ...canvaActions,
]
