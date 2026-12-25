// A student whose two accounts became one (common/together.mjs): what waits in this browser from the other account is theirs,
// and comes along: the changes kept on the device, and the comments typed in this tab and not posted yet. On a chunk of its
// own, asked for only where an account had another (offlineDevice.js sweepCopies).
import { PREFIX, draftKeys, keepDraft, readDraft } from '../../ui/components/comment-drafts.mjs'

/** The words typed in this tab in the other account, after any already here for the same note. */
export function bringDrafts(from, to, storage) {
  if (!from || !to || from === to) return
  const start = `${PREFIX}${from}:`
  for (const key of draftKeys(start, storage)) {
    const here = `${PREFIX}${to}:${key.slice(start.length)}`
    keepDraft(here, [readDraft(here, storage), readDraft(key, storage)].filter((text) => text.trim()).join('\n'), storage)
    keepDraft(key, '', storage)
  }
}

/** Everything of these accounts (had) becomes userId's; slates: the device's own (offline-slates.mjs). */
export async function bringAlong(had, userId, slates, storage) {
  for (const before of had) {
    bringDrafts(before, userId, storage)
    await slates.handOver(before, userId).catch(() => {}) // eslint-disable-line no-await-in-loop
  }
}
