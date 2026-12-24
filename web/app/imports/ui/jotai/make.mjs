// What a pick on "What should we make?" hands to Ask Slatebox (NativeCanvasConversation.jsx), which reads it once and clears it:
// { make: a row of make/list.mjs or null, text: their words, via: 'page' | 'card' | 'pane' | 'link', at: when, starter: { name,
// told }? } or null. at: a hand-off nobody read within two minutes is not run on a slate opened later.
import { atom } from 'jotai'

export const makeAtom = atom(null)
export const handsOver = (make, now = Date.now()) => Boolean(make && now - make.at < 120000)

// A finished design picked beside an open, empty slate, for the canvas to put on it (make/DoorCanvas.jsx):
// { make, name, called: what the slate is named, starter: with their words on it, page: the shape to show, at } or null.
export const starterAtom = atom(null)
