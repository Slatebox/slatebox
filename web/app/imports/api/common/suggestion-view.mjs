// A suggestion a person's own ask places on the slate (Compare looks' "Use this one", mode propose): brought into
// view on the canvas, and kept or discarded from the conversation too (owner follow-up, 2026-12-03: G1 run 4's
// harness, and likely people, missed Keep when the look landed off-screen and only the canvas pill led to it).
// The panel's Keep and Discard are the canvas frame's Keep all and Discard all (suggestions.decide, one action), so
// either place resolves both: each reads the same published action (agentSuggestions.forSlate). No DOM here.
import { onInfographic, previewView } from './conversation-preview.mjs'

/** The suggestion an infographics.create placed (its action id), or null when it saved instead. */
export function placedActionId(result) {
  if (result?.outcome !== 'suggested') return null
  const id = Array.isArray(result.suggestions) ? result.suggestions[0]?.actionId : null
  return typeof id === 'string' && id ? id : null
}

/** One drawn group's whole box (its frame, tag and Keep all / Discard all; slate units), or null. */
export function groupBox(group) {
  const boxes = [group?.frame, group?.tag, group?.all].filter((b) => b && [b.x, b.y, b.w, b.h].every(Number.isFinite))
  if (!boxes.length) return null
  const x = Math.min(...boxes.map((b) => b.x))
  const y = Math.min(...boxes.map((b) => b.y))
  return { x, y, width: Math.max(...boxes.map((b) => b.x + b.w)) - x, height: Math.max(...boxes.map((b) => b.y + b.h)) - y }
}

/**
 * The view box that brings a drawn group into view (as a conversation preview is: previewView, readable, the
 * person's zoom kept when it fits), or null when it is in view already. view: { x, y, width, height, zoom }.
 */
export function suggestionView(group, view) {
  return previewView(withBottomRoom(groupBox(group)), view)
}

/**
 * Room kept under the group's Keep all / Discard all, so they clear the canvas's zoom bar and the window's edge
 * (PROD 2026-12-03: after "Use this one" they sat at 977-999 px of a 1000 px window). Slate units.
 */
export const BOTTOM_ROOM = 96

/** A box with BOTTOM_ROOM added under it (null stays null). */
export function withBottomRoom(box) {
  return box ? { ...box, height: box.height + BOTTOM_ROOM } : box
}

/**
 * An infographic that waits is one page: one dashed outline goes around all of it (the frame the engine draws around an
 * answer's new notes), not one around each word, icon and card as well, and its notes look as they will. So a note of it is
 * not kept or discarded alone either: Keep all and Discard all on the frame, and Keep and Discard in the conversation, are
 * for the whole page. These are the CSS rules for the waiting actions ('' for none), over what slateboxjs/suggestions draws.
 */
export function wholePageCss(actions) {
  const rules = []
  for (const action of Array.isArray(actions) ? actions : []) {
    const added = (action?.items ?? []).filter((item) => item?.state === 'pending' && item.kind === 'add')
    if (!added.length || !/^[\w:.-]+$/.test(action.actionId) || !added.every((item) => onInfographic(item.node?.options ?? {}))) continue
    const note = `[data-suggestion-group="${action.actionId}"] [data-suggestion-kind="add"]`
    rules.push(`${note} [data-suggestion-outline],${note} [data-suggestion-hit]{display:none}`)
    const ghosts = added.map((item) => item.nodeId).filter((id) => /^[\w:.-]+$/.test(id ?? '')).map((id) => `[data-agent-ghost="${id}"]`)
    if (ghosts.length) rules.push(`${ghosts.join(',')}{opacity:1!important}`)
  }
  return rules.join('\n')
}

/** Why a note's own words stood against the agent's at a Keep (suggestion-keep.mjs refuses that item with it). */
export const WORDS_STAY = 'Someone changed the words in a note since, so they stay.'
/** The same for where a note stands, and for its colors. */
export const PLACE_STAYS = 'Someone moved a note since, so it stays where it is.'
export const COLORS_STAY = 'Someone changed the colors of a note since, so they stay.'

/** Where one action stands, for the conversation: 'pending' (any item waits), 'kept', 'left' (kept, and none of it could land), 'discarded', 'mixed', or null. */
export function actionChoice(action) {
  const items = Array.isArray(action?.items) ? action.items : []
  if (!items.length) return null
  if (items.some((item) => item.state === 'pending')) return 'pending'
  const kept = items.some((item) => item.state === 'kept' || item.state === 'applied')
  const dropped = items.some((item) => item.state === 'discarded' || item.state === 'refused' || item.state === 'undone')
  return kept && dropped ? 'mixed' : kept ? 'kept' : items.some((item) => item.state === 'refused') ? 'left' : dropped ? 'discarded' : null
}

/** The conversation's words once an action is decided (null while it waits or is gone). */
export const CHOICE_WORDS = Object.freeze({ kept: 'Kept on the slate.', discarded: 'Discarded.', left: 'Nothing was kept.', mixed: 'Partly kept on the slate.' })

/**
 * How a decision names its action. A Keep sends along the marks of what was on the screen that was pressed (prints, from the subscription), all of that
 * agent's, since a Keep may bring a line or a note of another answer. The server saves nothing the agent has changed since.
 */
export function asSeen(shown, { decision, actionId }) {
  const agentId = decision === 'keep' ? shown?.find((action) => action.actionId === actionId)?.agentId : null
  const seen = agentId ? shown.filter((action) => action.agentId === agentId).flatMap(({ prints }) => prints ?? []) : []
  return seen.length ? { id: actionId, seen } : actionId
}

/** Why a Keep left something out, each reason once, or null when it kept all (suggestions.decide's answer). */
export const notKeptWords = (out) => [...new Set((out?.refused ?? []).map(({ reason }) => reason).filter(Boolean))].join(' ') || null

/** What a Keep that found nothing left to keep says: somebody else was quicker, or this person on another page. null otherwise. action: as it stands now. */
export const decidedBefore = ({ decision }, out, action) => (decision !== 'keep' || !Array.isArray(out?.kept) || out.kept.length || out.refused?.length ? null
  : actionChoice(action) === 'kept' ? 'This has been kept already. Nothing is lost.' : 'This has been decided already.')

/**
 * What a Keep left out because a person's newer words, place or colors stand in the note, to be used after all: the agent's words
 * ({ nodeId, text }), or its whole change to the note ({ nodeId, changes }). `refused`: only these (suggestions.decide's answer).
 */
export const wordsLeftOut = (actions, refused = null) => (actions ?? []).flatMap((action) => (action?.items ?? []).flatMap((item) => {
  const why = refused ? refused.find((one) => one.actionId === action.actionId && one.itemId === item.id)?.reason : item.state === 'refused' && item.reason
  if (why === WORDS_STAY) return typeof item.changes?.text === 'string' ? [{ nodeId: item.nodeId, text: item.changes.text }] : []
  return [PLACE_STAYS, COLORS_STAY].includes(why) && item.changes ? [{ nodeId: item.nodeId, changes: wholePlace(item) }] : []
}))
/** A change to a note with the whole place it means: moved along one axis only, the other is where the agent read it. */
export function wholePlace({ changes, previous }) {
  if (changes.x === undefined && changes.y === undefined) return changes
  const other = ['x', 'y'].filter((key) => changes[key] === undefined && Number.isFinite(previous?.[key]))
  return { ...changes, ...Object.fromEntries(other.map((key) => [key, previous[key]])) }
}
/** The button that uses it. */
export const USE_WORDS = 'Use the agent’s words', USE_VERSION = 'Use the agent’s version'
export const useWords = (left) => (left.every(({ text }) => text !== undefined) ? USE_WORDS : USE_VERSION)

/** What the conversation says of a Keep that left something out: why, each reason once. */
export function leftWords(action) {
  const state = actionChoice(action)
  if (state !== 'left' && state !== 'mixed') return CHOICE_WORDS[state] ?? null
  const why = notKeptWords({ refused: action.items.filter((item) => item.state === 'refused') })
  return [CHOICE_WORDS[state], why].filter(Boolean).join(' ')
}

/** An agent's waiting suggestions without the changes outside Slatebox among them (an item's card). */
export const withoutCards = (actions) => actions
  .map((action) => (action.items?.some((item) => item.card) ? { ...action, items: action.items.filter((item) => !item.card) } : action))
  .filter((action) => action.items?.length !== 0)
