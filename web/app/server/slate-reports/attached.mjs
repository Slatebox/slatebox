// The photos and files on a reported slate, for the administrator who looks at it: its drawing leaves them out. No Meteor.
import { uploadKeysIn } from '../common/upload-removal.mjs'

/** How many are given to open. */
export const FILES_SHOWN = 100
const hostOf = (url) => { try { return new URL(url).hostname } catch { return null } }

/**
 * base: where this server's files are. aside: the keys set out of reach with a removed slate (files.mjs).
 * → { files: [{ href, from }] (from: another site's name, or null for a file kept here), closed (how many are out of
 *   reach), inside (how many pictures are written into the slate itself, with no address to open), more }
 */
export function attachedTo(slate, { base, aside = [] } = {}) {
  const away = new Set(aside)
  const keys = [...uploadKeysIn(slate)]
  const shown = [...(slate?.nodes || []).map((node) => node?.options?.image), slate?.options?.containerStyle?.backgroundImage]
    .filter((one) => typeof one === 'string').map((one) => /^url\((["']?)(.*)\1\)$/s.exec(one.trim())?.[2] ?? one.trim())
  const outside = [...new Set(shown.filter((one) => /^https?:\/\//i.test(one) && !one.startsWith(`${base}/`) && !uploadKeysIn(one).size && hostOf(one)))]
  const files = [...keys.filter((key) => !away.has(key)).map((key) => ({ href: `${base}/${key}`, from: null })), ...outside.map((href) => ({ href, from: hostOf(href) }))]
  return { files: files.slice(0, FILES_SHOWN), more: Math.max(0, files.length - FILES_SHOWN), closed: keys.filter((key) => away.has(key)).length, inside: new Set(shown.filter((one) => /^data:/i.test(one))).size }
}
