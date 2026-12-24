// The fonts a slate uses are files this app serves (public/fonts, or the place settings.fonts.url names): the engine
// asks here for a family the page does not declare itself, and asks no font host. Set before any slate is made.
const ON_EVERY_COMPUTER = /^(arial|helvetica|times|times new roman|courier|courier new|georgia|verdana|tahoma|trebuchet ms|system-ui|(sans-)?serif|monospace|cursive|fantasy)$/i

/** The stylesheet of a family (scripts/design-fonts/build.py names each by its family), or null: no file is needed. */
export function fontSheet(family, base = '/fonts/lib') {
  const name = String(family || '').trim()
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  return slug && !ON_EVERY_COMPUTER.test(name) ? `${base}/${slug}.css` : null
}

globalThis.SLATEBOX_FONTS ??= (family) => fontSheet(family, globalThis.Meteor?.settings?.public?.fonts?.url)
