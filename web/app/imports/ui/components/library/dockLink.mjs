// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The + menu's link buttons (See all, Import a diagram, Import from Google Drive, the Zoom entries): on the
// desktop dock's dark panel (`dark`) they take the dark mode's amber in either mode, so every one reads on
// the navy (owner 2026-12-02: "Import from Google Drive" was the light theme's dark green on navy, about
// 1.3:1). Elsewhere (the phone sheet) the theme's own primary.

/** The open desktop dock's background (QuickNodeActions DOCK). */
export const DOCK_BACKGROUND = '#112c44'

/** The link color for a dock link: a theme callback for an sx color. */
export const dockAccent = (dark) => (theme) => (dark ? (theme.colorSchemes?.dark ?? theme).palette.primary.main : theme.palette.primary.main)

/** Shared spacing for the library link and import actions. */
export const dockLinkSx = (dark) => ({
  whiteSpace: 'nowrap', fontSize: 13, lineHeight: 1.3, minHeight: 34, px: 1, py: 0.5, fontWeight: 600, borderRadius: 1, color: dockAccent(dark),
  '&:hover': { backgroundColor: 'rgba(255,255,255,.08)' },
  '&:focus-visible': { outline: '2px solid', outlineColor: dockAccent(dark) },
})

/** WCAG relative luminance of a #rrggbb color. */
export function luminance(hex) {
  const n = String(hex).replace('#', '')
  const full = n.length === 3 ? [...n].map((c) => c + c).join('') : n
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** WCAG contrast ratio of two #rrggbb colors. */
export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}
