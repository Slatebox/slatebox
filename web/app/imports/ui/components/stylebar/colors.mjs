// The colors of the style bar, its sheets and 3D's cards (bar.css, solid.css), from the page's theme.
export function barColors(theme) {
  const shell = theme.palette.shell ?? {}
  return {
    '--sb-surface': shell.surface ?? '#fffef8',
    '--sb-ink': shell.ink ?? '#193c2f',
    '--sb-secondary-ink': shell.secondaryInk ?? '#486351',
    '--sb-border': shell.border ?? '#c6d1bf',
    // A control's own edge (an outlined button, a shape tile): 3:1 on the surface, where --sb-border is a quiet divider.
    '--sb-edge': theme.palette.thematic?.borderColor ?? '#819786',
    '--sb-selected': shell.selected ?? '#dce9ce',
    '--sb-selected-ink': shell.selectedInk ?? '#183d28',
    '--sb-offset': shell.offset ?? '#edf0e5',
    '--sb-hover': shell.offset ?? '#edf0e5',
    '--sb-ask': theme.palette.mode === 'dark' ? (shell.selected ?? '#3c5344') : (shell.appBar ?? '#223e32'),
    // the edge of the one that is chosen, where it stands on a picture's own colors
    '--sb-pick': theme.palette.mode === 'dark' ? '#f2ce8b' : (shell.appBar ?? '#223e32'),
    '--sb-ask-ink': theme.palette.mode === 'dark' ? (shell.selectedInk ?? '#ffe0a4') : '#ffffff',
    '--sb-danger': theme.palette.mode === 'dark' ? '#ff8a80' : '#c62828',
    '--sb-focus': theme.palette.mode === 'dark' ? '#f2ce8b' : '#1f6feb',
    '--sb-add': theme.palette.primary?.main ?? '#254b3b',
    '--sb-add-ink': theme.palette.primary?.contrastText ?? '#ffffff',
  }
}
