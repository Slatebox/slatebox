// The engine's applier for a plan someone asks for now, as this server takes one: with 3D off, no note under 20 units
// (imports/api/common/solids/flag.mjs noteLeast). An undo, and what a person keeps, go to the engine's own.
import { applyPlanToJSON } from 'slateboxjs/operations'
import { noteLeast } from '../../imports/api/common/solids/flag.mjs'

export const applyNewPlan = (slate, plan, options) => applyPlanToJSON(slate, plan, { ...noteLeast(), ...options })
