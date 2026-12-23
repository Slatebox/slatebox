// A name as others see it: the one rule for every place that shows or stores a person's name (a mail also takes web
// addresses out: server/email/name-in-mail.mjs). An account's profile may hold anything (older accounts, other
// sign-ins), so a name is cut where it is read, never trusted as it is.
// No Meteor here: used in the browser and on the server.

export const NAME_LETTERS = 100
const READ_LETTERS = 1000 // what is looked at, however long the text is

const firstLetters = (text, most) => [...text].slice(0, most).join('').trim()

/** A first or a last name: one line of at most 100 letters; '' for anything that is not text. */
export const namePart = (value) => (typeof value === 'string'
  ? firstLetters(value.slice(0, READ_LETTERS).replace(/\s+/g, ' ').trim(), NAME_LETTERS) : '')

/** An account's name as others see it, first and last; '' when it has none (each place has its own words for that). */
export const shownName = (user) => [namePart(user?.profile?.firstName), namePart(user?.profile?.lastName)].filter(Boolean).join(' ')

/** A profile as it is sent to other people: its names by the rule above, and the rest as it is. */
export function shownProfile(profile) {
  if (!profile || typeof profile !== 'object') return profile
  const out = { ...profile }
  for (const key of ['firstName', 'lastName']) if (key in out) out[key] = namePart(out[key])
  return out
}
