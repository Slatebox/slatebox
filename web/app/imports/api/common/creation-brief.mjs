// Reading a /new#brief=… link, with no engine (public routes, 2026-12-11): client/main.jsx decides where /new goes
// (first-slate-route.mjs creationRoute) before any slate code has loaded, so this file imports only the limit of the words.
// native-diagram-brief.mjs builds the slate from it and re-exports these; its source boards must be the names here
// (scripts/native-diagram-brief.test.mjs).
import { WORDS_SAID, fitsWords } from './words-limit.mjs'

const invalidText = /[<>\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u
const playableRequest = /^(?:create|build|make|draw) (?:me )?an? (?:interactive|playable) (?:map|flow|slate)\b/i

/** The ready boards a brief may name as its source (native-diagram-brief.mjs holds each board). */
export const nativeDiagramSources = Object.freeze(['sign-in-outage', 'call-status', 'interview-notes'])

export function normalizeBrief(input) {
  const brief = typeof input === 'string' ? input.trim() : ''
  if (!brief || !fitsWords(brief) || invalidText.test(brief.replaceAll('->', '→'))) {
    throw new Error(`Use a question or a few lines of steps, up to ${WORDS_SAID} characters.`)
  }
  return brief
}

export function readCreationBrief(hash) {
  const params = new URLSearchParams(hash.replace(/^#/, ''))
  const brief = normalizeBrief(params.get('brief'))
  for (const key of params.keys()) {
    if (!['brief', 'source', 'play'].includes(key) || params.getAll(key).length !== 1) {
      throw new Error('This slate link has unknown or duplicate options.')
    }
  }
  const source = params.get('source')
  if (source !== null && source !== 'pilot-budget' && !nativeDiagramSources.includes(source)) throw new Error('Unknown source for this slate.')
  const play = params.get('play')
  if (play !== null && (play !== '1' || source)) throw new Error('Invalid interactive slate link.')
  return { brief, source, play: play === '1' || (!source && playableRequest.test(brief)) }
}
