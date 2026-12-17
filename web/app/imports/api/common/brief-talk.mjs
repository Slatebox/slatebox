// The words a #brief link hands to the start conversation (growth tick 43). Moved from first-slate-route.mjs, which
// is in every page's first load, to NewCreativeSlate's own chunk: it reads their words with first-slate.mjs textRoute,
// and first-slate.mjs (the jobs and plans, about 35 KB minified with start-kind.mjs) stays out of the first download
// (perf/app-eager-headroom-1217).
import { readCreationBrief } from './creation-brief.mjs'
import { FIRST_TEXT_LIMIT, textRoute } from './first-slate.mjs'

/**
 * The words a #brief link hands to the start conversation, or '' (growth tick 43, 2026-12-04). A brief in plain words
 * (a question, "Add an impact x effort board. Which ideas go in Do now?") opens Ask Slatebox with the brief already
 * sent, like words typed on /new (firstSlate.open), never a slate holding the brief as its one note. Steps
 * ("A -> B"), a list, lanes, a named source's drawing or an interactive map (play=1) still draw at once, as before.
 * textTalk: settings.public.start.textTalk (off, every brief draws as before).
 */
// eslint-disable-next-line import/prefer-default-export
export function briefTalkWords(hash = '', { textTalk = false } = {}) {
  if (textTalk !== true || !hash || hash === '#') return ''
  let read
  try { read = readCreationBrief(hash) } catch { return '' }
  if (read.source !== null || read.play || read.brief.length > FIRST_TEXT_LIMIT) return ''
  return textRoute(read.brief) === 'talk' ? read.brief : ''
}
