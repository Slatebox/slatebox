// The illustration kit's color tokens (owner AppB, A3). Every kit scene and spot item paints its
// recolorable parts through these names, as data-sb-token-fill, -stroke or -stop slots; a theme's
// artTokens maps each name to a theme color key ("accents.0", "anchor") or a #rrggbb color, and the
// engine repaints the slots (engine contract §4.3). A slot a theme leaves out keeps the markup's
// own color, which is the default below (the Editorial look).
//
// Skin and hair are never tokens: people keep their own tones whatever the theme. Shading is never a
// token either: the engine allows 16 tokens a piece, so a body's deep side is the fixed dark
// (art.mjs SHADE) under or over its token. The vocabulary is exactly 16 names, so any piece fits.
//
// Pure data: shared by the browser, the server and the node tests.

/** Token name → [what it paints, default color]. Names fit the engine's tokenName pattern. */
export const KIT_TOKENS = Object.freeze({
  'sky-1': Object.freeze(['top of the sky', '#2B3A67']),
  'sky-2': Object.freeze(['middle of the sky', '#8B6FB0']),
  'sky-3': Object.freeze(['sky at the horizon', '#F7A98A']),
  sun: Object.freeze(['the sun or a lamp', '#FFD27A']),
  glow: Object.freeze(['the soft halo around a light', '#FFC98A']),
  far: Object.freeze(['far hills and buildings', '#6E5A9C']),
  near: Object.freeze(['near hills and fields', '#3D3C6E']),
  ground: Object.freeze(['desk, table, floor or soil', '#C98B5E']),
  'accent-1': Object.freeze(['warm object color (a heart, an apple, a flag): red or coral', '#F2734E']),
  'accent-2': Object.freeze(['fresh object color: green or teal', '#1E9E8F']),
  'accent-3': Object.freeze(['cool object color: blue or indigo', '#5B6CE0']),
  leaf: Object.freeze(['leaves and plants', '#3FBF9F']),
  metal: Object.freeze(['device bodies, poles and frames', '#E9ECF3']),
  screen: Object.freeze(['screens', '#1E2A4A']),
  paper: Object.freeze(['paper, walls and light surfaces', '#FBF7F0']),
  ink: Object.freeze(['dark details: bezels, caps, roads', '#1B2540']),
})

export const KIT_TOKEN_NAMES = Object.freeze(Object.keys(KIT_TOKENS))

/** The default color of each token (the markup's own colors). */
export const KIT_DEFAULTS = Object.freeze(Object.fromEntries(KIT_TOKEN_NAMES.map((name) => [name, KIT_TOKENS[name][1]])))
