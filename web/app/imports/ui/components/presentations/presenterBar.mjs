// The presenter's control bar on a phone (BasePresent.jsx): at 360 to 414 pixels wide the owner's bar (Play, Previous,
// Next, Refine, Speaker notes, More and the step counter) is one row inside the screen, with the tools of the step on
// screen in a second one. Every button is 44px each way (Apple's guideline, muiThemes.js PHONE_TAP) and round, 2px apart, so
// no target lies on another's; Wear a style stands behind More, where it has the room. If a row still does not fit (the
// plan's "Use it" next to it), it wraps rather than running off the screen. Wider screens are unchanged.
// The rules sit on the bar, so they size the presenter's own buttons too (PresentSlate.jsx renderCustomControls).
//
// The published deck's logo (top left, BasePresent.jsx) sat under the caption at 390 (the caption spans the screen
// less 12px a side). captionPlaceSx keeps the caption clear of the logo on every width while the logo shows: the
// caption is as wide as the screen less the logo's room, and centered on the screen when that leaves it clear.
import { plainColor } from '../../../api/common/svg-values.mjs'
import { contrastRatio } from './presentationDim.mjs'

/** Below MUI's sm breakpoint (600px): theme.breakpoints.down('sm'). */
export const PHONE_BAR = '@media (max-width: 599.95px)'
/** The same width as a media query (useMediaQuery). */
export const PHONE_QUERY = '(max-width: 599.95px)'

/**
 * The presenter's bar (its tools, with the name and Play beside them) is one row from 700px on. Under 1180px its tools lose
 * their words and the name is smaller; the versions, the settings and the sharing of a presentation that plays its drawing
 * stand behind More up to 1360px, and its Publish up to 1000px. Under 700px the tools of the step on screen have a row of their own.
 */
export const TWO_ROWS = '@media (max-width: 699.95px)'
export const NARROW_BAR = '@media (max-width: 1179.95px)'
export const NARROW_QUERY = '(max-width: 1179.95px)'
export const ONE_ROW = Object.freeze({
  '@media (min-width: 700px)': { flexWrap: 'nowrap', '& > *:not(.sb-presentation-name, .sb-presentation-plan-notice)': { flexShrink: 0 } },
  // (what is said of its plan, while it is made, has no room beside the tools there)
  '@media (min-width: 700px) and (max-width: 899.95px)': { '&:has(> [class*="sb-presentation-plan"])': { flexWrap: 'wrap' } },
  [TWO_ROWS]: { '& [data-present-3d]': { position: 'static', order: 99, flexBasis: '100%' } },
})
/** The published player's bar is one row where it shows the title (from 900px on): the title gives way, never a button. */
export const NAME_GIVES_WAY = Object.freeze({ '@media (min-width: 900px)': { flexWrap: 'nowrap', '& > *:not(.sb-presentation-name)': { flexShrink: 0 } } })
/** Where the bar of a presentation that plays its drawing has room for Publish, and for its versions, settings and sharing too. */
export const ROOM_PUBLISH = '(min-width: 1000px)'
export const ROOM_VERSIONS = '(min-width: 1360px)'

/**
 * The bar under the stage while the scene panel is open (an sx fragment). width: the room it has there, in px. Its tools take about
 * 680px; the chip that says who directed the presentation has no room beside them on a small laptop (its words are behind More too).
 * On a window under 700px, where the tools of the step have a row of their own otherwise, all of them stand closer in this one row.
 */
export const ROOM_CHIP = 840
export const besidePanelSx = (width) => (width < ROOM_CHIP ? {
  '& .sb-presentation-plan-chip': { display: 'none' },
  [TWO_ROWS]: {
    gap: '2px', '& .sb-presentation-nav': { gap: '2px' }, '& .sb-presentation-steps': { width: 'auto', padding: '0 10px' },
    '& [data-present-3d]': { position: 'relative', order: 0, flexBasis: 'auto' },
  },
} : {})

/** A touch phone (muiThemes.js PHONE_TAP), where the theme's 44px minimum applies. */
export const PHONE_TAP = '@media (pointer: coarse) and (max-width:599.95px)'
/** The finger's target on a touch phone, in px (muiThemes.js PHONE_TAP_MIN). */
export const TAP = 44

/**
 * The bar's phone rules (an sx fragment, spread last). chrome: the style's player chrome (a pill), else null.
 * roomy: the published player's own bar (Play, Previous, Next and the counter, no presenter tools): it has the room, so
 * Play and the icons are 48px each way on a phone (PHONE_ROOMY).
 */
export const PHONE_ROOMY = 48
export function phoneBarSx(chrome = null, { roomy = false } = {}) {
  if (roomy) {
    return {
      [PHONE_BAR]: {
        gap: '4px',
        paddingLeft: '6px',
        paddingRight: '6px',
        maxWidth: 'calc(100% - 12px)',
        flexWrap: 'wrap',
        ...(chrome && { borderRadius: '30px' }),
        '& .MuiIconButton-root': { padding: '12px', width: `${PHONE_ROOMY}px`, height: `${PHONE_ROOMY}px` },
        '& .sb-presentation-play': { width: `${PHONE_ROOMY}px`, height: `${PHONE_ROOMY}px` },
        '& .sb-presentation-nav': { gap: '4px' },
        '& .sb-presentation-steps': {
          width: 'auto', minWidth: 0, height: '32px', padding: '0 10px', fontSize: '13px', fontWeight: 700, borderRadius: '999px', whiteSpace: 'nowrap',
        },
      },
    }
  }
  return {
    [PHONE_BAR]: {
      // (seven tools of 44px and the counter, up to '12 / 12', are one row on a phone of 390)
      gap: 0,
      paddingLeft: '4px',
      paddingRight: '4px',
      maxWidth: 'calc(100% - 12px)',
      flexWrap: 'wrap',
      ...(chrome && { borderRadius: '26px' }),
      '& .MuiIconButton-root': { padding: '10px', width: `${TAP}px`, height: `${TAP}px` },
      '& .sb-presentation-play': { width: `${TAP}px`, height: `${TAP}px` },
      '& .sb-presentation-nav': { gap: 0 },
      '& .sb-presentation-steps': {
        width: 'auto', minWidth: 0, height: '28px', padding: '0 8px', fontSize: '12px', fontWeight: 700, borderRadius: '999px', whiteSpace: 'nowrap',
      },
    },
  }
}

/**
 * The styled bar's glass over a slate whose ground is `ground` (a CSS color). Its words and arrows are white: over a dark
 * ground a thin dark glass is enough, over a light one (paper, cream) it came out a pale gray they could hardly be read
 * on (2.8 to 3.2 to 1), so there it is deeper: 4.5 to 1 and more for every word, over a white note and on the bar's
 * own chips too. → { deep, bg }
 */
export const GLASS = 'rgba(0,0,0,0.38)'
export const DEEP_GLASS = 'rgba(0,0,0,0.64)'
export function barGlass(ground) {
  const white = contrastRatio('#ffffff', ground)
  const deep = white !== null && white < 4.5
  return { deep, bg: deep ? DEEP_GLASS : GLASS }
}

/** One of the presenter's tools, in the bar or in its dark menu: the color of its icon and words. While it waits (the talk is being
 * planned) it is that color too, the bar's own in the bar, only paler: the theme's dark gray for what is locked can't be read there. */
export const toolColor = (color, { readable = false } = {}) => {
  const own = plainColor(color)
  return { color: own || 'common.white', '&.Mui-disabled': { color: `var(--sb-bar-ink, ${own || '#fff'})`, opacity: readable ? 1 : 0.6 } }
}

/**
 * A switch on one of the presenter's dark sheets and menus, in either theme: lit when it is on. The app's own switch is dark
 * green in the light theme, which on near black looks off while it is on.
 */
export const DARK_SWITCH = Object.freeze({
  '& .MuiSwitch-switchBase.Mui-checked': { color: '#fde68a' }, '& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track': { bgcolor: '#fde68a', opacity: 0.5 }, '& .MuiSwitch-track': { bgcolor: '#fff', opacity: 0.3 },
})

/**
 * The Refine wand on the bar (PresentSlate.jsx): round like the bar's other icons (it was a 4px square, so its focus
 * ring, hover and the "your slate has changed" glow were square beside round buttons). glowing: the slate changed since the deck was made.
 */
export function refineButtonSx(color, glowing = false) {
  return {
    borderRadius: '50%',
    animation: glowing ? 'iconGlowPulse 2s infinite' : 'none',
    '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
    ...toolColor(color),
  }
}

/**
 * Whether a phone shows the deck's one ask (Made with Slatebox, Copy this, Create your own, folded into one chip):
 * from step 3, or at the end of a shorter deck. Before that the steps have the screen to themselves.
 */
export const PHONE_ASK_FROM = 3
export const phoneAskShown = ({ step = 0, total = 0 } = {}) => step >= PHONE_ASK_FROM || (total > 0 && step >= total)

/** The published deck's logo box, top left of the stage (BasePresent.jsx): its place and width, in px. */
export const LOGO = Object.freeze({ top: 10, left: 10, width: 50 })
// The room the logo takes at the stage's left edge, with a gap after it.
const LOGO_ROOM = LOGO.left + LOGO.width + 8

/**
 * Where the presenter's caption sits (an sx fragment, over captionPlaceSx): clear of the button that closes, which floats
 * over the stage's top right corner. The frame says how (PresenterFrame.jsx): the caption leaves the button's width free on
 * both sides, or comes under it where words stand beside it ("Presenting to everyone here").
 */
export const CAPTION_BY_CLOSE = {
  top: { xs: 'var(--sb-caption-top, 8px)', sm: 'var(--sb-caption-top, 12px)' },
  width: 'min(900px, calc(100% - var(--sb-caption-sides, 24px)))',
}

/**
 * Where the caption over the presenter sits (an sx fragment): 12px from each side, at most 900px wide, centered. With
 * the logo shown it is as wide as the screen less the logo's room and 12px, and centered on the screen unless that
 * would put it under the logo (then it starts just after the logo).
 */
export function captionPlaceSx(logoShown) {
  if (!logoShown) return { left: '50%', transform: 'translateX(-50%)', width: 'min(900px, calc(100% - 24px))' }
  const width = `min(900px, calc(100% - ${LOGO_ROOM + 12}px))`
  return { left: `max(50%, calc(${LOGO_ROOM}px + ${width} / 2))`, transform: 'translateX(-50%)', width }
}
