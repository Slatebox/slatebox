import { designHere } from '../design/flag.mjs'
import { infographicsHere } from '../infographics/flag.mjs'
import { infographicStartChipHere } from '../start-goals.mjs'

/** What this server makes, for the list's `when`: the page and the first page the server sends (new-shell.mjs) ask the same. */
export const doorHas = () => ({ designs: designHere(), infographics: infographicsHere() && infographicStartChipHere() })
