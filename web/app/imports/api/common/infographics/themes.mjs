// Infographic themes as data (owner AppB, A2): THEME_SCHEMA rows for THEME_IDS, and the theme
// check (WCAG AA for every text/background pair the compiler draws, 2 to 4 accents, fonts from
// THEME_FONTS only). See docs/infographics-contract.md §4. Stub from the contract commit.

/** id → theme (THEME_SCHEMA). Empty until AppB lands the four MVP themes. */
export const THEMES = Object.freeze({})

export const themeById = (id) => THEMES[id] || null

/** → Array<{ path: string, message: string }> (empty when the theme passes). */
export function checkTheme(_theme) {
  throw new Error('infographics: checkTheme is not built yet (AppB)')
}
