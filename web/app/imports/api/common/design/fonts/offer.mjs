// The fonts of the design studio, offered to every plan, read and description of this process: the names join the
// engine's own list (DEFAULT_FONTS) and the lists the engine wrote out from it. A page calls it as a slate opens
// (createSlate, executeSlateOperations), the server before it builds its schemas (offer-here.mjs). Nothing happens
// twice, and nothing at all where the studio is off.
import { DEFAULT_FONTS, SLATE_OPERATION_TOOL } from 'slateboxjs/operations'
import { FAMILIES } from './catalog.mjs'

/** Every list named fontFamily in a schema. */
function fontLists(schema, found = []) {
  if (!schema || typeof schema !== 'object') return found
  for (const [key, value] of Object.entries(schema)) {
    if (key === 'fontFamily' && Array.isArray(value?.enum)) found.push(value.enum)
    else fontLists(value, found)
  }
  return found
}

/** Offer the studio's fonts here. → the names that were added. */
export function offerDesignFonts({ fonts = DEFAULT_FONTS, tool = SLATE_OPERATION_TOOL } = {}) {
  // (an engine from before the list could grow: its own fonts are offered, and nothing else)
  if (Object.isFrozen(fonts)) return []
  const names = FAMILIES.filter((f) => f.set === 'design').map((f) => f.name)
  const added = names.filter((name) => !fonts.includes(name))
  for (const list of [fonts, ...fontLists(tool?.parameters)]) for (const name of names) if (!list.includes(name)) list.push(name)
  return added
}
