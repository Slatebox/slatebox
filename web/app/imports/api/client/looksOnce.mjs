// What this page shows of a note can be older than what the slate holds, with nothing left to tell it so: a save of this page
// passed an old value on, and the slate held another (server/replaced-values.mjs whereStands), or the slate was read again
// just before a teammate's save was stored. So a little later, when their saves have had time, it asks for those values
// (slates.open `roomSays`), and draws what is stored where it still shows the same. The room isn't told: a teammate's newer
// change may still wait to be saved, on a page that would draw over it.
//
// What is stored takes the place of a word heard in the room only once that very word has been in the slate (`came`). Their line to the
// server may be away while their room is up, and then what is stored is the older of the two. So the page asks again for a while, and
// otherwise goes on showing what the room said last: also where nothing tells it, as with a save of an older page, of an agent or an import.
// Not for ever: their page may have closed before it saved, and then their word is stored nowhere. After the last question the stored one is
// drawn, a while later where the page that said it is still in the room. (Whoever typed onto it has saved that: it is no longer looked at.)
import { ROOM_LIMITS, stillShown } from '../common/room-check.mjs'
import { baseStandsOn } from '../common/slate-save-patch.mjs'
import { inHand } from './roomCheck.mjs'
import { exportForSave, standsHere } from './saveSlateLite.js'

const LOOK_MS = 5000
// ... with no answer, and with their word not come yet.
const AGAIN_MS = [1000, 3000, 15000]
const LATER_MS = [5000, 20000, 60000, 120000]
const THERE_MS = [120000, 120000, 120000, 120000, 120000]
const HAND_MS = 500
// (a full room doesn't ask all at once: at most about twenty pages a second)
const EACH_MS = 50
const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })
const nameOf = ({ id, path }) => `${id} ${path}`

/**
 *   more()        what else is to be looked at since the last time: [{ id, path, value, said }], what the page shows and what it heard
 *                 of it, as text (the same, unless it shows what was stored instead)
 *   heard(values) those of them that are still a teammate's word, with the room's time of it (`heard`)
 *   ask(values)   → { now: [{ id, path, value, came }] }, what is stored of them
 *   people()      how many are in the room; there(value): whether the page that said it is
 *   takes(values) the save base takes them, before they are drawn; drew(values) they are
 */
export async function looksOnce(slate, { more, heard, ask, stopped, people = () => 0, there = () => false, takes, drew }) {
  let stands
  // (a version put back since is newer than either)
  const still = (all) => (stopped() || baseStandsOn(slate.saveBase) > stands ? [] : heard(stillShown(all, exportForSave(slate))))
  const free = async () => { while (!stopped() && inHand(slate.v2 ?? slate)) await pause(HAND_MS) } // eslint-disable-line no-await-in-loop
  let [again, later, longer] = [[], [], []]
  let left = []
  for (let wait = null; ;) {
    const found = new Map(more().map((one) => [nameOf(one), one]))
    if (found.size) {
      if (!left.length) stands = baseStandsOn(slate.saveBase)
      left = [...left.filter((one) => !found.has(nameOf(one))), ...found.values()]
      ;[again, later, longer, wait] = [[...AGAIN_MS], [...LATER_MS], [...THERE_MS], LOOK_MS]
    }
    if (!left.length || wait === undefined || stopped()) return
    await pause(wait + Math.random() * people() * EACH_MS) // eslint-disable-line no-await-in-loop
    await free() // eslint-disable-line no-await-in-loop
    left = still(left)
    if (!left.length) continue
    // (as many as one question may hold; the rest with the next one)
    const asked = left.slice(0, ROOM_LIMITS.values)
    const answer = await ask(asked.map(({ id, path, said, heard: at }) => ({ id, path, value: said, heard: at }))).catch(() => undefined) // eslint-disable-line no-await-in-loop
    if (!Array.isArray(answer?.now)) { wait = again.shift(); continue }
    await free() // eslint-disable-line no-await-in-loop
    // (said again while the question was on its way: it is asked anew)
    const times = new Map(asked.map((one) => [nameOf(one), one.heard]))
    left = still(left)
    const stored = new Map(answer.now.map((one) => [nameOf(one), one]))
    const over = (one) => !later.length && !(longer.length && there(one)) // no more questions
    const came = (one) => Boolean(stored.get(nameOf(one))) && times.get(nameOf(one)) === one.heard && (stored.get(nameOf(one)).came || over(one))
    const others = left.filter(came).map((one) => ({ id: one.id, path: one.path, value: stored.get(nameOf(one)).value, over: one.value })).filter((one) => one.value !== 'null' && one.value !== one.over)
    if (others.length) {
      takes(others)
      await standsHere(slate, others) // eslint-disable-line no-await-in-loop
      drew(others)
    }
    // (stored as they said it: nothing is newer)
    left = left.filter((one) => !came(one) && !(one.said === one.value && stored.get(nameOf(one))?.value === one.value))
    wait = later.shift() ?? longer.shift()
  }
}
