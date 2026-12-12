// The presenter's control bar on a phone (BasePresent.jsx): at 360 to 414 pixels wide the owner's bar (Play, Previous,
// Next, Refine, Wear a style, Speaker notes, More and the step counter) is one row inside the screen. Its icon buttons
// are 32px, Play is 36px, the step counter is a small pill, and the gaps are 2px; if the row still does not fit (the
// plan's "Use it" next to it), it wraps to a second row rather than running off the screen. Wider screens are unchanged.
// The rules sit on the bar, so they size the presenter's own buttons too (PresentSlate.jsx renderCustomControls).

/** Below MUI's sm breakpoint (600px): theme.breakpoints.down('sm'). */
export const PHONE_BAR = '@media (max-width: 599.95px)'

/** The bar's phone rules (an sx fragment, spread last). chrome: the style's player chrome (a pill), else null. */
export function phoneBarSx(chrome = null) {
  return {
    [PHONE_BAR]: {
      gap: '2px',
      paddingLeft: '6px',
      paddingRight: '6px',
      maxWidth: 'calc(100% - 12px)',
      flexWrap: 'wrap',
      ...(chrome && { borderRadius: '22px' }),
      '& .MuiIconButton-root': { padding: '4px' },
      '& .sb-presentation-play': { width: '36px', height: '36px' },
      '& .sb-presentation-nav': { gap: '2px' },
      '& .sb-presentation-steps': {
        width: 'auto', minWidth: 0, height: '28px', padding: '0 8px', fontSize: '12px', fontWeight: 700, borderRadius: '999px', whiteSpace: 'nowrap',
      },
    },
  }
}
