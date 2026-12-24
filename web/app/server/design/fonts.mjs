// Where the font files are, and what a font address that names no file answers. Pure Node: no Meteor (fonts-meteor.js).

/**
 * The place the font files are served from: settings.fonts.url or SLATEBOX_FONTS_URL, else the app's own folder. An
 * address on this site ("/fonts/lib") or an https one that lets this site read it (Access-Control-Allow-Origin); any
 * other value is refused at start, so a slate is never drawn in the wrong letters over a typing slip.
 */
export function fontsUrl(env, settings) {
  const said = String(env?.SLATEBOX_FONTS_URL || settings?.fonts?.url || '').trim().replace(/\/+$/, '')
  if (!said) return '/fonts/lib'
  if (/^\/(?!\/)[\w./-]+$/.test(said)) return said
  let url = null
  try { url = new URL(said) } catch { /* below */ }
  if (url?.protocol !== 'https:' || url.search || url.hash || url.username) throw new Error(`settings.fonts.url (or SLATEBOX_FONTS_URL) is a path on this site or an https address, not ${said}`)
  return said
}

// Files a page opened before 2026-12-21 may still ask for: four families were cut by script then, and are whole now.
const CUT = /^\/fonts\/(lora|abril-fatface|pt-sans|ibm-plex-mono)\/\1-latin(?:-ext)?-(400|700)-normal\.woff2$/

/** A font address with no file behind it: the whole file for one of the old parts, else 404, never the app's page. */
export function noSuchFont(req, res) {
  const old = CUT.exec(req.path)
  if (old) return res.redirect(301, `/fonts/${old[1]}/${old[1] !== 'lora' && old[2] === '700' ? 'roman-700' : 'roman'}.woff2`)
  res.setHeader('Cache-Control', 'public, max-age=300')
  res.status(404).type('text/plain').send('No such font file.')
}
