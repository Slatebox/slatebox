// Fixtures for the native-slate contract (docs/infographics-contract.md §12 I1, I2): workstream B builds against these
// until workstream A merges. nativeSlate(): an infographic slate as infographics.create lands it on a new slate (every
// engine feature on); libraryContent(): a built-in's library version content (I2).
import { applyPlanToJSON } from 'slateboxjs/operations'
import { FULL_SUPPORT, compile } from '../web/app/imports/api/common/infographics/compile.mjs'
import { publicSources } from '../web/app/imports/api/common/infographics/public-sources.mjs'
import { BILL } from './infographic-compile-fixtures.mjs'

export const NATIVE_OPTIONS = Object.freeze({ styleId: 'editorial', layout: 'stack', frame: 'portrait', seed: 1, background: true, creditLink: 'https://app.slatebox.test/library/how-a-bill-becomes-law' })

/** The compile of the fixture page (operations, record, placed, deck). engine: FULL_SUPPORT unless given. */
export const nativeCompiled = (content = BILL, options = {}) => compile(content, { ...NATIVE_OPTIONS, engine: FULL_SUPPORT, ...options })

/**
 * The slate the installed engine stores for it (the installed engine's keys: cite and the backdrop role only once
 * engine E1 lands).
 */
export function nativeSlate(content = BILL, options = {}) {
  const compiled = compile(content, { ...NATIVE_OPTIONS, ...options })
  let slate = { options: { name: content.title, description: '' }, nodes: [] }
  for (const plan of compiled.plans) slate = applyPlanToJSON(slate, plan, { requireMatches: false, userMessage: 'An infographic slate on its theme background' }).slate
  return { slate, compiled }
}

/** A built-in's library version content (I2): { kind: 'slate', slate, deck, sources }. */
export function libraryContent(content = BILL) {
  const { slate, compiled } = nativeSlate(content)
  return { kind: 'slate', slate, deck: { name: content.title, viewpoints: [], framings: compiled.deck.slides }, sources: publicSources(slate.options.infographic) }
}
