// "Bring a teammate" (growth tick 28, 2026-12-04): the one calm moment that asks a person to bring someone onto a
// slate they made. Prod, 7 days to 2026-12-04: 83 first slates, 1 first share, 1 first invitation. A slate nobody
// else opens never brings a teammate, and Share sat in the header waiting to be found.
//
// A small card in the canvas's corner dock (TeammateNudge.jsx), on the person's own private slate, once they have
// made something on it: two more notes than it had, or an agent result kept on it (growth tick 53, below), at least a
// minute in, while nothing else is asking. Copy edit link makes the slate's edit link (as the Share dialog's "Create
// edit link" does) and copies it; Send opens the device's share sheet where there is one. Not now and × put it away. Once in TEAMMATE_QUIET_DAYS per browser,
// never on a phone-sized screen, never over the conversation or the Listening UI, never beside the guest's save card,
// and for a guest only after that card has had its turn on this slate (saving comes first). No motion.
// Plain data and reading, shared by the page and its tests (scripts/teammate-nudge.test.mjs).

export const TEAMMATE_ADDED = 2
export const TEAMMATE_MIN_MS = 60 * 1000
export const TEAMMATE_QUIET_DAYS = 14
export const TEAMMATE_SEEN_KEY = 'slatebox:teammate-nudge:seen'

// ---- after a kept agent result (growth tick 53, 2026-12-05) -------------------------------------------------------
// Prod, 14 days to 2026-12-05: 90 real people made a slate (87 of them guests), 1 shared a link and 1 invited a team.
// The card asked only after two more notes of the person's own, counted from the slate opening, or, for a guest, from the
// save card's turn. But what people make here is mostly made by the agent: a guest keeps an agent result, the save card
// has its turn, and then the card waited for two notes they never add (93 of 98 guest slates were never changed by hand);
// and a slate built from the start conversation's plan opens again with the whole board on it, so the count starts at the
// board and two more notes never come, for a member too. Now a kept agent result on the slate (a Keep in either
// conversation, or the start conversation's plan built) is also "made something": the card asks once the person has had
// TEAMMATE_KEPT_PAUSE_MS with it (and the minute since the slate opened, or since the guest's save card had its turn).
// Marked in local storage per slate (markTeammateKept), so the reload after a build keeps it.
export const TEAMMATE_KEPT_PREFIX = 'slatebox:teammate-kept:'
export const TEAMMATE_KEPT_PAUSE_MS = 20 * 1000
// Fix forward (growth tick 53b, TEST v2.10.2): a member's kept result waited for the minute on the slate too, and the start
// plan's build reloads the page, which starts that minute again: the card came about 75 s after the build finished
// (about 105 s after Build it), so a 90 s look saw nothing. A member's kept result now waits only TEAMMATE_KEPT_PAUSE_MS
// after the Keep, and TEAMMATE_SETTLE_MS after the page opened (the slate drawn, not mid-reload). A guest's still waits the
// minute after the save card had its turn (saving comes first).
export const TEAMMATE_SETTLE_MS = 5 * 1000
export const teammateKeptKey = (shareId) => TEAMMATE_KEPT_PREFIX + shareId
// said on the page when a mark is made, so the card reads it again without waiting for the slate to change
export const TEAMMATE_KEPT_EVENT = 'slatebox:teammate-kept'

/** Marks an agent result kept on this slate (the time, in ms), for the card. Never throws: private mode keeps nothing. */
export function markTeammateKept(shareId, storage = globalThis.localStorage, now = Date.now(), target = globalThis.window) {
  if (typeof shareId !== 'string' || !shareId) return
  try { storage?.setItem(teammateKeptKey(shareId), String(now)) } catch { /* private mode: no mark, the notes rule still asks */ }
  try { if (typeof CustomEvent === 'function') target?.dispatchEvent?.(new CustomEvent(TEAMMATE_KEPT_EVENT, { detail: { shareId } })) } catch { /* nothing listening */ }
}

/** When an agent result was last kept on this slate (ms), from the mark, or null. */
export function teammateKeptAt(value) {
  const at = Number(value)
  return typeof value === 'string' && /^\d{10,16}$/.test(value) && Number.isFinite(at) ? at : null
}

export const TEAMMATE_COPY = Object.freeze({
  title: 'Bring a teammate',
  body: 'Send an edit link and work on this slate together. No account needed to join.',
  copy: 'Copy edit link',
  later: 'Not now',
  copied: 'Edit link copied. Paste it in a chat or an email.',
  // the share sheet's promise resolves when a target is chosen, not when anything is sent (fun P2-5): never "Sent."
  sent: 'Shared. When they open it, they can edit with you.',
  selectToCopy: 'Select the link and copy it.',
  settings: 'Sharing settings',
  failed: 'Could not make the link. Try again from Share.',
})

/** The card's title and body: "Made by <agent> for you" on a slate an agent made (reason 'agent-made'), else TEAMMATE_COPY's. */
export function teammateCopy(reason, agentMade = null) {
  if (reason !== 'agent-made' || typeof agentMade !== 'string' || !agentMade) return { title: TEAMMATE_COPY.title, body: TEAMMATE_COPY.body }
  return { title: `Made by ${agentMade} for you`, body: 'Bring your team in: send an edit link and work on it together. No account needed to join.' }
}

// ---- on a slate an agent made, until shared or put away (agent-slate-share-loop, 2026-12-14) -------------------------
// PROD, 7 days: the owner of 6 agent-made slates opened 4 and edited them, and "Made by <agent> for you" showed once:
// the card's once-in-14-days rule (per browser) kept it off the other three. On a slate an agent made, the card now comes
// back each time its owner opens it, until the slate is shared (an edit link made, by the card or the Share dialog: it is
// no longer private) or the owner puts it away (Not now or ×), which sticks for that slate in this browser.
export const AGENT_MADE_AWAY_PREFIX = 'slatebox:agent-made-away:'
export const agentMadeAwayKey = (shareId) => AGENT_MADE_AWAY_PREFIX + shareId
/** Whether the owner put the card away on this agent-made slate (the stored mark, any non-empty value). */
export const agentMadeAway = (value) => typeof value === 'string' && value.length > 0

/** Whether the last showing (a YYYY-MM-DD day, or nothing) is long enough ago to show again on `today`. */
export function quietOver(lastDay, today, days = TEAMMATE_QUIET_DAYS) {
  if (typeof lastDay !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(lastDay)) return true
  const last = Date.parse(`${lastDay}T00:00:00Z`)
  const now = Date.parse(`${today}T00:00:00Z`)
  if (!Number.isFinite(last) || !Number.isFinite(now)) return true
  return now - last >= days * 86_400_000
}

/**
 * Why the card shows now ('kept' | 'notes'), or null (teammateDue: whether it does). The same state as teammateDue, and
 *   keptAt: when an agent result was last kept on this slate (teammateKeptAt), or null; now: the time.
 * The notes rule never asks before the minute (sinceMs); a member's kept result asks TEAMMATE_KEPT_PAUSE_MS after the Keep
 * once the page has settled (TEAMMATE_SETTLE_MS), a guest's after the minute. Neither asks on a slate that is not the person's own and private, for a student, on a
 * phone, under the conversation or the Listening UI, while the browser is quiet, beside the guest's save card, or for a
 * guest before that card has had its turn.
 */
export function teammateReason(state) {
  const { own, private: isPrivate, student = false, phone = false, covered = false, quiet = true, guest = false, saveSeen = false, saveShowing = false, notes = 0, baseNotes = 0, sinceMs = 0, keptAt = null, now = 0, agentMade = null, agentAway = false } = state || {}
  if (!own || !isPrivate || student || phone || covered || saveShowing) return null
  // A slate an outside agent made for this person (agent-made.mjs): there is something to share from the start, so the
  // card asks once the page has settled, as "Made by <agent> for you" (teammateCopy), each visit (not once in a while)
  // until the slate is shared or the owner put the card away on it (agentAway).
  if (agentMade && !guest && !agentAway) return sinceMs >= TEAMMATE_SETTLE_MS ? 'agent-made' : null
  if (!quiet) return null
  if (guest && !saveSeen) return null
  const kept = Number.isFinite(keptAt) && keptAt > 0
  if (kept && now - keptAt >= TEAMMATE_KEPT_PAUSE_MS && sinceMs >= (guest ? TEAMMATE_MIN_MS : TEAMMATE_SETTLE_MS)) return 'kept'
  if (sinceMs < TEAMMATE_MIN_MS) return null
  return notes - baseNotes >= TEAMMATE_ADDED ? 'notes' : null
}

/**
 * Whether the card may come for this answer about the slate: { shareId, openTo } (slates.open openTo, asked once the card
 * would show). A private slate in a shared project or a class, or one somebody is named on, already has the people it is
 * for: no card there, and no edit link offered over a class's own sharing. Not asked yet, or no answer: no card.
 */
export function teammateRoom(answer, shareId) {
  return Boolean(shareId) && answer?.shareId === shareId && (answer.openTo === null || answer.openTo === 'admins')
}

/**
 * How long until teammateReason could answer otherwise (ms, at least 0), for the page's one timer: the minute, and for a
 * kept result its pause and the settle (or a guest's minute). sinceMs, keptAt, now and guest as teammateReason reads them.
 */
export function teammateWaitMs({ guest = false, sinceMs = 0, keptAt = null, now = 0, agentMade = null, agentAway = false } = {}) {
  const minute = Math.max(0, TEAMMATE_MIN_MS - sinceMs)
  if (agentMade && !guest && !agentAway) return Math.max(0, TEAMMATE_SETTLE_MS - sinceMs)
  if (!(Number.isFinite(keptAt) && keptAt > 0)) return minute
  const kept = Math.max(0, TEAMMATE_KEPT_PAUSE_MS - (now - keptAt), (guest ? TEAMMATE_MIN_MS : TEAMMATE_SETTLE_MS) - sinceMs)
  return Math.min(minute, kept)
}

/**
 * Whether the card shows now.
 *   own: the slate is the person's; private: nobody else can open it yet (shared already: nothing to ask);
 *   student: a Slatebox Classes student account (never opens a slate to a link); phone: a phone-sized screen;
 *   covered: the conversation (under the canvas) or the Listening UI is in the card's place;
 *   quiet: the last showing in this browser is TEAMMATE_QUIET_DAYS old or more (quietOver);
 *   guest: a guest; saveSeen: the guest's save card has been shown on this slate; saveShowing: it is on screen now;
 *   notes: notes now; baseNotes: notes when the slate opened, or when the save card was last on screen;
 *   sinceMs: how long since then; keptAt, now: an agent result kept here, and when (teammateReason).
 */
export function teammateDue(state) {
  return teammateReason(state) !== null
}

/** The slate's edit link from the access key configureLink answers, or null. */
export function editLinkUrl(accessKey, origin) {
  if (typeof accessKey !== 'string' || !/^[A-Za-z0-9]{4,40}$/.test(accessKey) || typeof origin !== 'string') return null
  try { return new URL('/canvas/' + accessKey, origin).href } catch { return null }
}
