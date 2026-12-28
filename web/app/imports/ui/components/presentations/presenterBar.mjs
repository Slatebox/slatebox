// The presenter's control bar on a phone (BasePresent.jsx): at 360 to 414 pixels wide the owner's bar (Play, Previous,
// Next, Refine, Wear a style, Speaker notes, More and the step counter) is one row inside the screen. Its icon buttons
// are 32px, Play is 36px, the step counter is a small pill, and the gaps are 2px; if the row still does not fit (the
// plan's "Use it" next to it), it wraps to a second row rather than running off the screen. Wider screens are unchanged.
// The rules sit on the bar, so they size the presenter's own buttons too (PresentSlate.jsx renderCustomControls).
//
// On a touch phone the app's theme makes every button at least 44px each way (muiThemes.js PHONE_TAP, Apple's
// guideline). That rule won over the bar's sizes: Play (36px wide, a circle) became a 36x44 oval and the 32px icons
// grew to 44, which widened the row (v2.21.0 walk). On the bar the visual size stays (Play a 36px circle, the icons
// 32px circles) and the finger's target is still 44px: an invisible ::before, centered on the button and 44px each
// way, takes the tap for it (a pseudo-element's tap is its button's).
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

/** A touch phone (muiThemes.js PHONE_TAP), where the theme's 44px minimum applies. */
export const PHONE_TAP = '@media (pointer: coarse) and (max-width:599.95px)'
/** The finger's target on a touch phone, in px (muiThemes.js PHONE_TAP_MIN). */
export const TAP = 44

// A 44px target centered on a smaller button, which takes the button's taps and draws nothing. The buttons sit 2px
// apart, so neighbors' targets overlap; the targets lie under every button's face (z-index -1 in the bar, which
// isolation makes its own stacking layer, above its background), so a tap on a visible icon is always that icon's and
// only the gaps around it are shared.
const tapArea = { content: '""', position: 'absolute', top: '50%', left: '50%', width: `${TAP}px`, height: `${TAP}px`, transform: 'translate(-50%, -50%)', borderRadius: '50%', zIndex: -1 }

/**
 * The bar's phone rules (an sx fragment, spread last). chrome: the style's player chrome (a pill), else null.
 * roomy: the published player's own bar (Play, Previous, Next and the counter, no presenter tools): it has the room, so
 * Play and the icons are 48px each way on a phone, a finger's size with no hidden target (PHONE_ROOMY).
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
    // A touch phone: the theme's 44px minimum gives way to the bar's sizes; the 44px target is the ::before.
    [PHONE_TAP]: {
      isolation: 'isolate',
      '& .MuiIconButton-root, & .sb-presentation-play': { minWidth: 0, minHeight: 0, position: 'relative', overflow: 'visible' },
      '& .MuiIconButton-root::before, & .sb-presentation-play::before': tapArea,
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
 * The Refine wand on the bar (PresentSlate.jsx): round like the bar's other icons (it was a 4px square, so its focus
 * ring, hover and the "your slate has changed" glow were square beside round buttons). On a touch phone its 44px
 * target is the bar's ::before (phoneBarSx), as for every icon. glowing: the slate changed since the deck was made.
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
 * Where the caption over the presenter sits (an sx fragment): 12px from each side, at most 900px wide, centered. With
 * the logo shown it is as wide as the screen less the logo's room and 12px, and centered on the screen unless that
 * would put it under the logo (then it starts just after the logo).
 */
export function captionPlaceSx(logoShown) {
  if (!logoShown) return { left: '50%', transform: 'translateX(-50%)', width: 'min(900px, calc(100% - 24px))' }
  const width = `min(900px, calc(100% - ${LOGO_ROOM + 12}px))`
  return { left: `max(50%, calc(${LOGO_ROOM}px + ${width} / 2))`, transform: 'translateX(-50%)', width }
}
