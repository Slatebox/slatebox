// What a pick on "What should we make?" hands to Ask Slatebox (NativeCanvasConversation.jsx), which reads it once and clears it:
// { make: a row of make/list.mjs or null, text: their words, via: 'page' | 'card' | 'pane' | 'link', at: when, starter: { name,
// told }?, files?: what goes with the words (useChatFiles take), box?: true: nothing to do there but type (an empty slate was asked for), so its message box takes focus } or null. at: a hand-off nobody read within two minutes is not run on a slate opened later.
import { atom } from 'jotai'

export const makeAtom = atom(null)
const fresh = (make, now) => Boolean(make && now - make.at < 120000)
export const handsOver = (make, now = Date.now()) => fresh(make, now) && !make.box
export const typesNext = (make, now = Date.now()) => fresh(make, now) && make.box === true

// A finished design picked beside an open, empty slate, for the canvas to put on it (make/DoorCanvas.jsx):
// { make, name, called: what the slate is named, starter: with their words on it, page: the shape to show, at } or null.
export const starterAtom = atom(null)
