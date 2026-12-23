// The "@" list of the comment drawer (react-mentions' style prop): a card in the page's own colors. Without a style the
// library paints it white and its names take the drawer's ink, which is white too in light mode. The picked row, by keyboard
// or mouse, has a tint and a bar at its left. palette: the MUI theme's, light or dark.
export function mentionListStyle(palette) {
  const { background, text, action, divider } = palette
  return {
    suggestions: {
      zIndex: 2,
      backgroundColor: background.paper,
      color: text.primary,
      border: `1px solid ${divider}`,
      borderRadius: 8,
      boxShadow: '0 6px 20px rgba(0,0,0,0.28)',
      overflow: 'hidden',
      minWidth: 160,
      maxWidth: 230,
      list: { maxHeight: 240, overflowY: 'auto', padding: '4px 0' },
      item: {
        cursor: 'pointer',
        padding: '10px 14px',
        overflowWrap: 'anywhere',
        '&focused': { backgroundColor: action.selected, boxShadow: `inset 3px 0 0 ${text.primary}` },
      },
    },
  }
}
