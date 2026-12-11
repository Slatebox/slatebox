// The slates Slatebox puts in the library, beside the smart components (server/library/slate-pack.mjs
// seeds them at every start as builtin-slatepack-<slug>, kind slate, origin builtin). One file per
// library category (<category>.mjs, each exporting an array), joined here in category order, so a
// category's slates are added without touching another's file.
//
// An entry: { slug, title (<= 80), summary (<= 160), description (<= 2000), category (a
// LIBRARY_CATEGORIES id), synonyms (<= 12 search words), and one way to draw it:
//   spec()  → a drawing spec (security/views.mjs drawSpec: parts, flows, boundaries, frames,
//             stickies), laid out by the diagram planner; or
//   plans() → canvas operation plans ([{ message, operations }]) applied in order to an empty slate.
// Optional: board() → { workshop, origin } (a smart component as the slate's first board),
// cardsLike (the note id the board's cards look like), textPadding (px a framed note's words keep
// from its edge, as the engine's textInset; slate-pack.mjs padWords).
// }
// Never hand-written stored notes: each slate is made by the engine's own applier, so it opens as a
// slate the canvas made. Copy rules: "agent" not "AI", US spelling, plain words, no vendor or real
// people's names, no ALL-CAPS placeholder words.
import { PLAN_SLATES } from './plan.mjs'
import { DECIDE_SLATES } from './decide.mjs'
import { MEETINGS_SLATES } from './meetings.mjs'
import { TRACK_SLATES } from './track.mjs'
import { MAKE_PRINT_SLATES } from './make-print.mjs'
// The templates teams search for by name (retro, sprint, SWOT, lean canvas, story map, mind map,
// flowchart, journey map, agenda, decision log, RACI): last, so the slates above keep their order.
import { TEMPLATE_SLATES } from './templates.mjs'

export const LIBRARY_SLATES = Object.freeze([
  ...PLAN_SLATES,
  ...DECIDE_SLATES,
  ...MEETINGS_SLATES,
  ...TRACK_SLATES,
  ...MAKE_PRINT_SLATES,
  ...TEMPLATE_SLATES,
])
