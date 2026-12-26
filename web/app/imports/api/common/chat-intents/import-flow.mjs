// What Ask Slatebox's import cards do (conversational parity unit 2), with no Meteor and no React: the
// picker card (PickerCard.jsx), the Google card and the file card call these with a call(method, input)
// that is Meteor.callAsync in the app and a fake in the tests and the transcript harness. Every call is a
// registry action an agent reaches too (MCP, exec, API): the pick action lists, the entry's action
// imports; only the person's click on a card runs an import.
//
// A source (one import.from pick entry, from the enterprise client):
//   { entryId, cardId, name, label, pick, run, shape: { list, id, title, thumbnail?, when?, arg, noun, more?, slate? }, connect?, connectHref? }
// A shape may also say (SharePoint and OneDrive's browse list): ask (the input every list call sends, such as
// { where: 'recent' }), askQuery (sent in its place with words to search), only (keep the listed items whose
// fields equal these: files Slatebox can draw), and keys (the fields the run action takes from the picked item
// in place of { [arg]: id }, the item's id being those fields joined).
// A pick state: { kind: 'loading' | 'ready' | 'connect' | 'unset' | 'error', items, more, message, again }
// An outcome (what the chat turn says next):
//   suggestion  drawn on this slate as suggestions to keep or discard: { actionId, reply }
//   slate       a new slate was made: { shareId, url, reply }
//   built       built on this slate (a Zoom meeting, one undo per update): { reply }
//   connect / unset  the tool is not connected, or not set up here: handed to the Connect card
//   error       { reply }, in plain words

import { leftOutNotice } from '../left-out.mjs'

const CONNECT_CODES = new Set(['not_connected', 'not-connected', 'needs_sign_in', 'tools_changed', 'needs_connect', 'tool_off', 'unavailable'])
const AGAIN_CODES = new Set(['needs_sign_in', 'tools_changed'])
const UNSET_CODES = new Set(['not_configured', 'disabled', 'vault_off', 'import-off', 'feature_off', 'not_available'])
const text = (value, max = 200) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '')
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

export const EMPTY_PICKS = Object.freeze({ kind: 'loading', items: Object.freeze([]), more: null, message: null, again: false })

/** A refusal (thrown, or an ok:false answer) read as a pick or outcome state: connect, unset or error. */
export function readRefusal(error, { name = 'it' } = {}) {
  const code = text(error?.error ?? error?.code, 60)
  const message = text(error?.reason ?? error?.message, 300)
  if (UNSET_CODES.has(code)) return { kind: 'unset', message: message || `${name} isn't set up on this server yet.`, again: false, code }
  if (CONNECT_CODES.has(code)) return { kind: 'connect', message: message || null, again: AGAIN_CODES.has(code), code }
  return { kind: 'error', message: message || 'That did not work. Try again.', again: false, code: code || null }
}

// An item's id: its shape's id field, or its keys joined (every one a string), else null.
function itemId(shape, item) {
  if (Array.isArray(shape?.keys) && shape.keys.length) return shape.keys.every((key) => typeof item[key] === 'string' && item[key]) ? shape.keys.map((key) => item[key]).join(':') : null
  return typeof item[shape?.id] === 'string' && item[shape.id] ? item[shape.id] : null
}
// Whether the item is one to list (shape.only: the fields it must hold, such as { kind: 'file', importable: true }).
const kept = (shape, item) => !shape?.only || Object.entries(shape.only).every(([key, value]) => item[key] === value)

/** A pick action's answer read through its shape: the items (id, title, thumbnail, when), the continuation, or why there are none. */
export function readPickAnswer(shape, answer, { name = 'it' } = {}) {
  if (!answer || typeof answer !== 'object') return { kind: 'error', items: [], more: null, message: 'That did not work. Try again.', again: false }
  if (answer.status === 'not_configured') return { kind: 'unset', items: [], more: null, message: text(answer.message, 300) || `${name} isn't set up on this server yet.`, again: false }
  if (answer.ok === false) return { items: [], more: null, ...readRefusal(answer, { name }) }
  if (answer.connected === false || answer.status === 'tool_off' || answer.status === 'unavailable')
    return { kind: 'connect', items: [], more: null, message: text(answer.message, 300) || null, again: AGAIN_CODES.has(answer.status) }
  const list = Array.isArray(answer[shape?.list]) ? answer[shape.list] : []
  const items = list
    .filter((item) => item && typeof item === 'object' && itemId(shape, item) && kept(shape, item))
    .map((item) => ({
      id: itemId(shape, item),
      ...(Array.isArray(shape.keys) && { input: Object.fromEntries(shape.keys.map((key) => [key, item[key]])) }),
      title: text(item[shape.title], 200) || `Untitled ${shape.noun || 'item'}`,
      ...(shape.thumbnail && typeof item[shape.thumbnail] === 'string' && /^https:\/\//.test(item[shape.thumbnail]) && { thumbnail: item[shape.thumbnail] }),
      ...(shape.when && typeof item[shape.when] === 'string' && { when: item[shape.when] }),
    }))
  const more = shape?.more && typeof answer[shape.more] === 'string' && answer[shape.more] ? answer[shape.more] : null
  return { kind: 'ready', items, more, message: null, again: false }
}

/** Calls the source's pick action (words to search, a continuation for More) → its pick state. */
export async function loadPicks(source, call, { query = '', more = null } = {}) {
  const words = text(query, source.shape?.queryMax || 120)
  const input = {
    ...((words && source.shape?.askQuery) || source.shape?.ask || {}),
    ...(words && { query: words }),
    ...(more && source.shape?.more && { [source.shape.more]: more }),
  }
  try {
    return readPickAnswer(source.shape, await call(source.pick, input), { name: source.name })
  } catch (error) {
    return { items: [], more: null, ...readRefusal(error, { name: source.name }) }
  }
}

/** The next page joined onto the one shown (More): the items once each, the newest continuation. */
export function morePicks(shown, next) {
  if (next.kind !== 'ready') return { ...shown, message: next.message, more: null }
  const seen = new Set(shown.items.map((item) => item.id))
  return { ...shown, items: [...shown.items, ...next.items.filter((item) => !seen.has(item.id))], more: next.more }
}

/** The input the source's action runs with for one picked item: on this slate, as suggestions where it can. */
export function runInput(source, item, { shareId = null } = {}) {
  const arg = source.shape?.arg || 'id'
  const picked = Array.isArray(source.shape?.keys) && item.input ? Object.fromEntries(source.shape.keys.map((key) => [key, item.input[key]])) : { [arg]: item.id }
  if (source.shape?.slate) return { ...picked, ...(shareId && { shareId }) }
  return { ...picked, ...(shareId && { shareId, suggest: true }) }
}

/**
 * An import's answer read as the chat's next turn. The import's words lead (its message), then what to
 * do: Keep or Discard (a suggestion), open the new slate, or undo.
 */
export function importOutcome(result, { shareId = null, title = '', name = '' } = {}) {
  if (!result || typeof result !== 'object') return { kind: 'error', reply: 'That did not work. Try again.' }
  if (result.ok === false) {
    const refused = readRefusal(result, { name })
    return { kind: refused.kind, reply: refused.message || 'That did not work. Try again.', again: refused.again }
  }
  const left = leftOutNotice(result)?.text
  const said = [text(result.message, 400), left].filter(Boolean).join(' ')
  // a suggestion: an import's (suggestions[0].actionId) or Google's (actions[0])
  let actionId = null
  if (result.outcome === 'suggested' && Array.isArray(result.suggestions)) actionId = result.suggestions[0]?.actionId
  else if (Array.isArray(result.actions) && typeof result.actions[0] === 'string') [actionId] = result.actions
  if (typeof actionId === 'string' && actionId) {
    const added = result.added || { notes: result.notes, lines: result.lines }
    const counts = Number.isFinite(added?.notes) ? `${plural(added.notes, 'note')}${Number(added.lines) ? ` and ${plural(added.lines, 'line')}` : ''}` : ''
    const what = text(result.name, 120) || title
    return { kind: 'suggestion', actionId, reply: said || `${what ? `${what}: ` : ''}${counts || 'its notes'} on the slate to keep or discard.` }
  }
  if (typeof result.updates === 'number' || result.sessionId) {
    const topic = text(result.topic, 120) || title || 'the meeting'
    return { kind: 'built', reply: `Built from ${topic}: ${plural(result.updates || 0, 'update')} on this slate. Undo takes each one back.` }
  }
  if (typeof result.shareId === 'string' && result.shareId && result.shareId !== shareId)
    return { kind: 'slate', shareId: result.shareId, url: text(result.url, 300) || `/canvas/${result.shareId}`, reply: said || `${title || 'It'} is a new slate.` }
  return { kind: 'added', reply: said || `${title || 'It'} is on the slate.` }
}

/** Runs the source's action for the item the person picked (their click) → an outcome. */
export async function runPick(source, item, call, { shareId = null } = {}) {
  if (source.shape?.slate && !shareId) return { kind: 'error', reply: `Open a slate first: ${source.name} builds on the slate you are on.` }
  try {
    return importOutcome(await call(source.run, runInput(source, item, { shareId })), { shareId, title: item.title, name: source.name })
  } catch (error) {
    const refused = readRefusal(error, { name: source.name })
    return { kind: refused.kind, reply: refused.message || 'That did not work. Try again.', again: refused.again }
  }
}

/**
 * A file: slates.importDiagram on this slate, as suggestions. The chat's attachment carries its own data or text; one the
 * person chose is sent as itself (send(input), imports/api/client/importUpload.js).
 */
export async function importFile(file, call, { shareId = null } = {}) {
  if (!file?.name || !(file.data || file.text || file.send)) return { kind: 'error', reply: 'Choose a file to import.' }
  const input = { fileName: text(file.name, 200), ...(file.send ? {} : file.data ? { data: file.data } : { text: file.text }), ...(shareId && { shareId, suggest: true }) }
  try {
    return importOutcome(await (file.send ? file.send(input) : call('slates.importDiagram', input)), { shareId, title: file.name })
  } catch (error) {
    const refused = readRefusal(error)
    return { kind: 'error', reply: refused.message }
  }
}

/** A file the person chose in Google's Picker (their click): google.importFile onto this slate, one suggestion. */
export async function importGoogleFile(file, call, { shareId }) {
  if (!file?.id) return { kind: 'error', reply: 'Nothing was chosen.' }
  try {
    return importOutcome(await call('google.importFile', { shareId, fileId: file.id }), { shareId, title: text(file.name, 120), name: 'Google' })
  } catch (error) {
    const refused = readRefusal(error, { name: 'Google' })
    return { kind: refused.kind, reply: refused.message || 'That did not work. Try again.' }
  }
}

/** The picker card's heading and its empty words, from the source's data. */
export function pickWords(source, state, { query = '' } = {}) {
  const noun = source.shape?.noun || 'item'
  return {
    heading: `Your ${source.name} ${noun}s`,
    loading: `Looking for your ${source.name} ${noun}s…`,
    empty: query ? `No ${source.name} ${noun}s match "${text(query, 60)}".` : `No ${source.name} ${noun}s yet.`,
    connect: state?.message || `Connect ${source.connectName || source.name} once, then pick a ${noun}. It comes in as notes you can edit.`,
  }
}
