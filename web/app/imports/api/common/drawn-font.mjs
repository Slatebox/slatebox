// The font a note drawn by an agent gets. An agent may name any font, and nothing is fetched for one the app does not
// serve: a browser without it draws the words in its own serif. So a drawn note keeps a font only when readers have it.
import { NOTE_FONT } from './note-look.mjs'

/** The families public/fonts/fonts.css serves, and the three every device brings. */
export const READERS_HAVE = Object.freeze(['Abril Fatface', 'Anton', 'Caveat', 'Courier Prime', 'Fraunces', 'IBM Plex Mono', 'Inter', 'Lora',
  'Manrope', 'PT Sans', 'Space Grotesk', 'Arial', 'Georgia', 'Times New Roman'])

/** The first of these fonts that readers have, else the one a new note by hand gets. */
export function drawnFont(...families) {
  for (const family of families) {
    const name = String(family ?? '').split(',')[0].replace(/['"]/g, '').trim().toLowerCase()
    const known = name && READERS_HAVE.find((font) => font.toLowerCase() === name)
    if (known) return known
  }
  return NOTE_FONT
}
