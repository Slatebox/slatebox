// How many rows a growing publication sends (2026-12-11 posture audit, speed P1-6). Each subscription keeps an
// observer of every matching row in the server's memory: a long chat, a busy comment thread or an hour-long
// transcript grew without bound. The newest rows go first; a reader that wants more asks for a larger `limit` in the
// subscription's options (load more), up to the most.
//   messages.own    a person's system and agent messages (MessageListener, on every signed-in page)
//   messages.chat   one slate's chat
//   comments        one slate's comments (the canvas's badges and the comment drawer)
//   transcripts     one slate's transcript lines
export const PUBLICATION_LIMITS = Object.freeze({
  'messages.own': Object.freeze({ first: 50, most: 200 }),
  'messages.chat': Object.freeze({ first: 200, most: 1000 }),
  comments: Object.freeze({ first: 500, most: 2000 }),
  transcripts: Object.freeze({ first: 200, most: 1000 }),
})

/** The limit for a publication: the asked number (a whole number ≥ 1) up to the most, or the first page. */
export function publicationLimit(kind, asked) {
  const bounds = PUBLICATION_LIMITS[kind]
  if (!bounds) throw new Error(`no limit for ${kind}`)
  return Number.isInteger(asked) && asked >= 1 ? Math.min(asked, bounds.most) : bounds.first
}
