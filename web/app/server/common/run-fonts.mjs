// What a saved run stores of a plan that names one of the design studio's fonts. A page opened before this server knew
// that font draws a run from run.plan with an engine that refuses a whole plan over one name it does not know, so such
// a plan is kept twice: `plan` without the name (the words keep the font they had until that page is opened again; an
// operation left with nothing to change is dropped), and `fullPlan` as it was, which this version's pages draw
// (runPlan, imports/api/common/slate-operation-runs.mjs). Any other plan is `plan` alone. Pure.
import { FAMILIES } from '../../imports/api/common/design/fonts/catalog.mjs'

const NEW = new Set(FAMILIES.filter((f) => f.set === 'design').map((f) => f.name.toLowerCase()))
const isNew = (value) => typeof value === 'string' && NEW.has(value.split(',')[0].replace(/['"]/g, '').trim().toLowerCase())
const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

/** value without the names: fontFamily anywhere in it, and a style's own fonts ({ display, body }). The same object when it holds none. */
function without(value, at = '') {
  if (Array.isArray(value)) {
    const next = value.map((item) => without(item))
    return next.every((item, i) => item === value[i]) ? value : next
  }
  if (!isObject(value)) return value
  const entries = Object.entries(value).filter(([key, each]) => !((key === 'fontFamily' || at === 'fonts') && isNew(each)))
  const next = entries.map(([key, each]) => [key, without(each, key)])
  if (entries.length === Object.keys(value).length && next.every(([key, each]) => each === value[key])) return value
  return Object.fromEntries(next.filter(([key, each]) => !(isObject(each) && !Object.keys(each).length && Object.keys(value[key]).length && key !== 'changes')))
}

/** → { plan } or { plan, fullPlan } */
export function splitRunFonts(plan) {
  const list = plan?.operations
  if (!Array.isArray(list)) return { plan }
  const operations = list.map((op) => without(op)).filter((op, i) => op === list[i] || !(isObject(op.changes) && !Object.keys(op.changes).length))
  if (operations.length === list.length && operations.every((op, i) => op === list[i])) return { plan }
  return { plan: { ...plan, operations }, fullPlan: plan }
}
