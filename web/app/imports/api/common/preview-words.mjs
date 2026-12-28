// What a preview says while it waits for Keep (MIT; fun P1-1, 2026-12-13).
//
// A board's chat proposes a change and shows it on the canvas; nothing is saved until the person presses Keep.
// The words beside it said "Added the column “Blocked”." before anything was added, and a Discard left that
// claim in the conversation. Now a proposal says what Keep will do ("Adds the column “Blocked”. Keep it?"),
// Keep turns that turn into the past tense, and Discard marks it "(discarded)".

/** The words that claim a change already happened. A proposal's reply never starts with one. */
export const PAST_CLAIM = /^(Added|Removed|Moved|Renamed|Colored|Connected|Changed|Disconnected|Drew|Took away|Updated|Set|Merged|Grouped|Sorted|Capped|Dropped|Placed|Handed|Swapped|Linked|Archived|Restored|Cleared|Marked|Reshaped|Rebuilt|Made|Put|Gave|Turned)\b/

const PRESENT = {
  Added: 'Adds', Removed: 'Removes', Moved: 'Moves', Renamed: 'Renames', Colored: 'Colors', Connected: 'Connects',
  Changed: 'Changes', Disconnected: 'Disconnects', Drew: 'Draws', 'Took away': 'Takes away', Updated: 'Updates', Set: 'Sets',
  Merged: 'Merges', Grouped: 'Groups', Sorted: 'Sorts', Capped: 'Caps', Dropped: 'Drops', Placed: 'Places', Handed: 'Hands',
  Swapped: 'Swaps', Linked: 'Links', Archived: 'Archives', Restored: 'Restores', Cleared: 'Clears', Marked: 'Marks',
  Reshaped: 'Reshapes', Rebuilt: 'Rebuilds', Made: 'Makes', Put: 'Puts', Gave: 'Gives', Turned: 'Turns',
}

export const KEEP_ASK = 'Keep it?'
export const DISCARDED = '(discarded)'

// "goes" → "go", "matches" → "match", "holds" → "hold": the verb after "would".
const bare = (verb) => (/(ss|sh|ch|x|zz|o)es$/.test(verb) ? verb.slice(0, -2) : verb.slice(0, -1))

// A state the board reaches only on Keep ("Launch is now Thu", "“Now” now holds up to 2 cards"), said as what it would be.
// Only the board's own words change: a quoted name ("“Fix is now broken”") is the person's and stays as written.
function wouldBe(text) {
  return text.split(/(“[^”]*”|"[^"]*")/).map((part, i) => (i % 2 ? part : part
    .replace(/\b(is|are) now\b/g, 'would be')
    .replace(/\bnow has\b/g, 'would have')
    .replace(/\bcan now\b/g, 'could')
    .replace(/\bnow ([a-z]{2,}[^s\W]s)\b/g, (_m, verb) => 'would ' + bare(verb))
    .replace(/\bno longer ([a-z]{2,}[^s\W]s)\b/g, (_m, verb) => 'would no longer ' + bare(verb))
    .replace(/\b(\d+ cards?|\d+ notes?) moved\b/g, '$1 move')
    .replace(/\bwent to\b/g, 'goes to'))).join('')
}

/**
 * A proposal's reply and what it says once kept: `{ reply, kept }`. `reply` says what Keep will do and asks;
 * `kept` is the sentence for after Keep (as the board's own words said it), or null when Keep says its own.
 */
export function proposalWords(said) {
  if (typeof said !== 'string' || !said.trim()) return { reply: said, kept: null }
  const text = said.trim()
  if (text.endsWith(KEEP_ASK)) return { reply: text, kept: null }
  const past = PAST_CLAIM.exec(text)
  // "Making “Idea” an ordinary note" (a card going to the canvas): Keep says its own words then.
  const making = /^Making\b/.test(text)
  const doing = /^(Making|Weighing)\b/.exec(text)
  const head = past ? PRESENT[past[1]] + text.slice(past[1].length) : doing ? { Making: 'Makes', Weighing: 'Weighs' }[doing[1]] + text.slice(doing[1].length) : text
  const now = wouldBe(head)
  // A question in the reply (a map asking for its two next steps) asks already.
  const reply = /\?/.test(now) ? now : now + ' ' + KEEP_ASK
  return { reply, kept: making ? null : text }
}

/** A proposal (`{ workshop, reply }`) in the words it waits for Keep with; a move the rules refuse keeps its own. */
export function asProposal(result) {
  if (!result || !result.workshop || result.override || typeof result.reply !== 'string') return result
  const { reply, kept } = proposalWords(result.reply)
  return { ...result, reply, ...(kept && { kept }) }
}

/**
 * The conversation once the waiting preview is settled: its turn (`pendingPreview`) says what happened.
 * `outcome` is 'kept', 'discarded' or 'changed' (another preview stands in its place: what it says is no question any more).
 * Other turns are unchanged.
 */
export function settlePreviewTurns(turns, outcome) {
  let last = -1
  turns.forEach((turn, i) => { if (turn?.pendingPreview) last = i })
  if (last < 0) return turns
  return turns.map((turn, i) => {
    if (!turn?.pendingPreview) return turn
    const { pendingPreview: _pending, kept, ...rest } = turn
    // An older pending turn (its preview replaced by a newer one) was never kept.
    const asked = rest.content.replace(new RegExp(' ?' + KEEP_ASK.replace('?', '\\?') + '$'), '')
    if (outcome === 'changed') return { ...rest, content: asked }
    if (i !== last || outcome !== 'kept') return { ...rest, content: asked + ' ' + DISCARDED }
    return { ...rest, content: kept || asked }
  })
}
