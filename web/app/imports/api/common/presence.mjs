// Who else is on a slate, from the relay's presence: one entry per person, whatever the number of
// their tabs. A client's own other tabs are this person, never someone else. Names are the server's
// (an account's name, or a guest's name made from their key), so every viewer shows the same name
// for a person, and it matches their pointer on the canvas.

import { guestNameFor } from './guest-name.mjs'
import { plainColor } from './svg-values.mjs'

/**
 * The people of the team who gave no name, called as the team calls them: names is the server's, by person key, and only
 * someone in the team has it. Written on the peers themselves, which the engine then draws the pointers from.
 */
export function nameTeammates(users, names) {
  for (const user of users) if (user.key && names && Object.hasOwn(names, user.key)) user.userName = names[user.key]
  return users
}

/**
 * @param {{clientID: number, key?: string, userName?: string, color?: string}[]} users the relay's peers (this client excluded)
 * @param {string|undefined} selfKey this person's key
 * @returns {{key: string, clientID: number, clientIDs: number[], userName: string, color: string, guest: boolean}[]}
 */
export function presentPeople(users, selfKey) {
  const people = new Map()
  for (const user of users) {
    // (what a peer's page sent: a name that is not text is no name)
    const name = typeof user.userName === 'string' ? user.userName.slice(0, 200) : ''
    // A peer with no key is counted per client.
    const key = user.key || `client:${user.clientID}`
    if (selfKey && key === selfKey) continue
    const guestName = user.key ? guestNameFor(user.key) : ''
    const guest = !name || name === guestName
    // In 3D on any of their tabs (solid/SolidStage.jsx says so in the room).
    const solid = user.view === '3d'
    const tab = { clientID: user.clientID, userName: name || 'Guest', color: plainColor(user.color, '#999'), guest }
    let person = people.get(key)
    if (!person) people.set(key, person = { key, clientIDs: [user.clientID], ...tab, ...(solid && { solid }) })
    else {
      person.clientIDs.push(user.clientID)
      if (solid) person.solid = true
      // One tab signed in while another is still a guest: the account's name is the newer.
      if (person.guest && !guest) Object.assign(person, tab)
    }
    // who they are in the slate's call (their tab's id in the room), so the call shows them in the color they have here
    if (typeof user.videoParticipantId === 'string' && user.videoParticipantId) (person.callIds ||= []).push(user.videoParticipantId.slice(0, 100))
  }
  return [...people.values()]
}

/**
 * The list to keep: `was` itself while the same people are here in the same way, else `now`. The relay speaks at every
 * move of anybody's pointer, one's own too, and a new list draws the whole page around the canvas again.
 */
export const samePeople = (was, now) => (JSON.stringify(was) === JSON.stringify(now) ? was : now)

/** Tells the page who is here (`set`, a state's own setter), and nothing at all while that has not changed. */
export const showPeople = (set, users, selfKey) => set((was) => samePeople(was, presentPeople(users, selfKey)))
