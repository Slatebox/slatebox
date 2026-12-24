// How a message is read on this server (drawings.mjs): where "Describe a drawing" is off (design/parts.mjs), no message asks
// for a picture, so the chat, the boards and the words said while waiting are what they were before it (drawings.mjs hands its reading in: design/held.mjs). Pure.
import held from './design/held.mjs'
import { drawingsHere } from './design/parts.mjs'

export const drawingReadHere = (message) => (drawingsHere() ? held.drawingRead?.(message) ?? 'notes' : 'notes')
export const mayBeDrawingHere = (message) => drawingReadHere(message) !== 'notes'
