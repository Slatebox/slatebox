// The account pages' spacing scale and shared looks (common/AccountLayout.jsx re-exports them): plain values, no React
// and no MUI, so the first load (the loading screen, SlateLoading.jsx) reads them without the account parts and their tabs.
// Spacing comes from one small scale, in theme units of 8px: 0.5 = 4px, 1 = 8px, 1.5 = 12px, 2 = 16px, 3 = 24px, 4 = 32px,
// 6 = 48px.
export const SPACE = {
  hair: 0.5, // 4px: a label and its own detail
  tight: 1, // 8px: a heading and its first line
  text: 1.5, // 12px: lines, fields and buttons inside a section
  group: 2, // 16px: copy and the buttons under it
  block: 3, // 24px: title to tabs; tab to tab; buttons to the fine print under them
  section: 4, // 32px: tabs to content; section to section
  page: 6, // 48px: the page's own top and side margin on a wide screen
}
// The same scale by a lower-case name, for components whose source keeps clear of capitals
// (the welcome is checked for all-caps words: scripts/first-minute.test.mjs).
export const space = SPACE

// a section's heading on a page of sections (the start page's Yours, Made for you and its jobs): one look for all of them
export const SECTION_HEADING = Object.freeze({ fontWeight: 800, fontSize: { xs: 20, sm: 24 }, letterSpacing: '-.02em', lineHeight: 1.25 })
export const sectionHeading = SECTION_HEADING

// commands and code to copy: monospace, so flags such as --no-install read as typed
export const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace'

// the column: readable lines on a wide screen (the stand-alone pages and the admin cards)
export const COLUMN_WIDTH = 760
