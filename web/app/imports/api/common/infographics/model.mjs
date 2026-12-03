// Infographics model (owner AppA, A1): checks content against schema.mjs, reads and writes the
// slate's `infographic` record, and applies the fact rules. See docs/infographics-contract.md §2.
// Stub from the contract commit: signatures only.
import { RECORD_VERSION } from './contract.mjs'

const notBuilt = (name) => {
  throw new Error(`infographics: ${name} is not built yet (AppA)`)
}

/**
 * Checks content (CONTENT_SCHEMA, each section's data by KIND_DATA_SCHEMAS[kind]) and the fact
 * rules: every FACT_REF names a fact; computed facts recompute in code to their value; parts
 * reconcile with their total; display strings are kept exactly.
 * @returns {{ ok: boolean, errors: Array<{ path: string, message: string }>, unsourced: string[] }}
 *   unsourced: ids of facts with status unsourced and no approval (the person must say yes).
 */
export function checkContent(_content) {
  return notBuilt('checkContent')
}

/** The slate's record, or null (slate.options.infographic, version RECORD_VERSION). */
export function readRecord(slate) {
  const record = slate?.options?.infographic
  return record && record.v === RECORD_VERSION ? record : null
}

/**
 * Write-back: a person edited a note's text. → { content, sectionId } with the section's data
 * (or a fact's display and value) changed, or null when the note is not bound (a free note).
 * Numbers typed into a bound value become the fact's new display; value is parsed from it, and
 * a changed number keeps its source only if the person says so (status falls to unsourced).
 */
export function writeBack(_record, _note, _newText) {
  return notBuilt('writeBack')
}
