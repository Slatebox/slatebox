// Infographic exports and Canva (owner AppD, A5 and P2-1). See docs/infographics-contract.md §7.
// Stub from the contract commit: signatures only.

/** Font subsets for the portable SVG and PNG: UsedFont[] (engine fontsUsed) → EmbeddedFont[] (woff2, base64). OFL faces from THEME_FONTS only. */
export async function subsetFonts(_usedFonts) {
  throw new Error('infographics: subsetFonts is not built yet (AppD)')
}

/** The editable PPTX: real shapes (custGeom), solid and gradient fills, text runs, icons as svgBlip with a PNG fallback, no native charts. → Uint8Array */
export async function buildInfographicPptx(_slateJSON, _record, _theme) {
  throw new Error('infographics: buildInfographicPptx is not built yet (AppD)')
}

/** Send to Canva (Stage A, the Canva MCP connector). target 'design' (editable, PPTX import) or 'graphic' (SVG upload). → { url } | { needsConnect: true } | { download } */
export async function sendToCanva(_context, _input) {
  throw new Error('infographics: sendToCanva is not built yet (AppD)')
}
