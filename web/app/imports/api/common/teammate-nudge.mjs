// "Bring a teammate" (growth tick 28, 2026-12-04): the one calm moment that asks a person to bring someone onto a
// slate they made. Prod, 7 days to 2026-12-04: 83 first slates, 1 first share, 1 first invitation. A slate nobody
// else opens never brings a teammate, and Share sat in the header waiting to be found.
//
// A small card in the canvas's corner dock (TeammateNudge.jsx), on the person's own private slate, once they have
// made something on it: two more notes than it had, at least a minute in, while nothing else is asking. Copy edit
// link makes the slate's edit link (as the Share dialog's "Create edit link" does) and copies it; Send opens the
// device's share sheet where there is one. Not now and × put it away. Once in TEAMMATE_QUIET_DAYS per browser,
// never on a phone-sized screen, never over the conversation or the Listening UI, never beside the guest's save card,
// and for a guest only after that card has had its turn on this slate (saving comes first). No motion.
// Plain data and reading, shared by the page and its tests (scripts/teammate-nudge.test.mjs).

export const TEAMMATE_ADDED = 2
export const TEAMMATE_MIN_MS = 60 * 1000
export const TEAMMATE_QUIET_DAYS = 14
export const TEAMMATE_SEEN_KEY = 'slatebox:teammate-nudge:seen'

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
 * Whether the card shows now.
 *   own: the slate is the person's; private: nobody else can open it yet (shared already: nothing to ask);
 *   student: a Slatebox Classes student account (never opens a slate to a link); phone: a phone-sized screen;
 *   covered: the conversation (under the canvas) or the Listening UI is in the card's place;
 *   quiet: the last showing in this browser is TEAMMATE_QUIET_DAYS old or more (quietOver);
 *   guest: a guest; saveSeen: the guest's save card has been shown on this slate; saveShowing: it is on screen now;
 *   notes: notes now; baseNotes: notes when the slate opened, or when the save card was last on screen;
 *   sinceMs: how long since then.
 */
export function teammateDue({ own, private: isPrivate, student = false, phone = false, covered = false, quiet = true, guest = false, saveSeen = false, saveShowing = false, notes = 0, baseNotes = 0, sinceMs = 0 }) {
  if (!own || !isPrivate || student || phone || covered || !quiet || saveShowing) return false
  if (guest && !saveSeen) return false
  return notes - baseNotes >= TEAMMATE_ADDED && sinceMs >= TEAMMATE_MIN_MS
}

/** The slate's edit link from the access key configureLink answers, or null. */
export function editLinkUrl(accessKey, origin) {
  if (typeof accessKey !== 'string' || !/^[A-Za-z0-9]{4,40}$/.test(accessKey) || typeof origin !== 'string') return null
  try { return new URL('/canvas/' + accessKey, origin).href } catch { return null }
}
