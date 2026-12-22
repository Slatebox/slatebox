// A drawing whose root names a background, as the PNG renderer needs it: the renderer draws no CSS background, so the
// style is taken off and a pale rect is drawn first. Read once from left to right.

const RECT = `
             <rect width="100%" height="100%" fill="rgba(255,255,255,0.6)" rx="10" ry="10" />`

// Without the first style attribute that holds a background.
function withoutBackground(svg) {
  const quote = /['"]/g
  for (let at = svg.indexOf('style='); at !== -1; at = svg.indexOf('style=', at + 6)) {
    if (svg[at + 6] !== '"' && svg[at + 6] !== "'") continue
    quote.lastIndex = at + 7
    const end = quote.exec(svg)?.index
    if (end === undefined) return svg
    if (svg.slice(at + 7, end).includes('background:')) return svg.slice(0, at) + svg.slice(end + 1)
  }
  return svg
}

/** The drawing with its background drawn as a rect; the same text when it names none. */
export function groundDrawn(svg) {
  if (!svg.includes('background:')) return svg
  const plain = withoutBackground(svg)
  for (let at = plain.indexOf('<svg'); at !== -1; at = plain.indexOf('<svg', at + 4)) {
    const end = plain.indexOf('>', at + 4)
    if (end === -1) return plain
    if (end > at + 4) return plain.slice(0, end + 1) + RECT + plain.slice(end + 1)
  }
  return plain
}
