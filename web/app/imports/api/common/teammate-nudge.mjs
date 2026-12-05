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
  sent: 'Sent. They can open it and edit with you.',
  selectToCopy: 'Select the link and copy it.',
  settings: 'Sharing settings',
  failed: 'Could not make the link. Try again from Share.',
})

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
 * Neither rule asks before the minute (sinceMs), on a slate that is not the person's own and private, for a student, on a
 * phone, under the conversation or the Listening UI, while the browser is quiet, beside the guest's save card, or for a
 * guest before that card has had its turn.
 */
export function teammateReason(state) {
  const { own, private: isPrivate, student = false, phone = false, covered = false, quiet = true, guest = false, saveSeen = false, saveShowing = false, notes = 0, baseNotes = 0, sinceMs = 0, keptAt = null, now = 0 } = state || {}
  if (!own || !isPrivate || student || phone || covered || !quiet || saveShowing) return null
  if (guest && !saveSeen) return null
  if (sinceMs < TEAMMATE_MIN_MS) return null
  if (Number.isFinite(keptAt) && keptAt > 0 && now - keptAt >= TEAMMATE_KEPT_PAUSE_MS) return 'kept'
  return notes - baseNotes >= TEAMMATE_ADDED ? 'notes' : null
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
