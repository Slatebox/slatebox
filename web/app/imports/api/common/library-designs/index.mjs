// Finished designs to start from, by use. Thirty are for a screen, five for each use, each one slate with three pages:
// a post (1080 x 1350), a story (1080 x 1920) and a wide picture (1920 x 1080); fourteen of those are shown (WAITING,
// below). Fourteen are the things people ask for by name, at their real sizes on paper: invitations with a story to send,
// flyers, a menu, a folded card, business cards
// (KINDS in kit.mjs holds the pages of each). Each starter has its own file here and is drawn with kit.mjs;
// CREDITS.json says who made every drawing and which font each one uses, with their licenses
// (scripts/design-starters.test.mjs fails on a part with no row).
//
// Off unless this server turns them on (flag.mjs), and loaded only then: nothing but slate-pack.mjs imports this file,
// and it does so when it needs it ("What should we make?" fetches single designs, each when it is shown: make/starters.mjs). On, they are library slates like the ones in ../library-slates, seeded by
// server/library/slate-pack.mjs, so opening one, by hand or by asking, is the library's "Open a copy".
import aLot from './a-lot.mjs'
import bikeCheck from './bike-check.mjs'
import bunday from './bunday.mjs'
import coldSwim from './cold-swim.mjs'
import didTheThing from './did-the-thing.mjs'
import digIn from './dig-in.mjs'
import eggTimes from './egg-times.mjs'
import emptySeat from './empty-seat.mjs'
import fallFair from './fall-fair.mjs'
import firstBowls from './first-bowls.mjs'
import fringeBenefits from './fringe-benefits.mjs'
import fullBloom from './full-bloom.mjs'
import gymPlanets from './gym-planets.mjs'
import hatDinosaur from './hat-dinosaur.mjs'
import houseNumber from './house-number.mjs'
import keepGoing from './keep-going.mjs'
import { designStarter } from './kit.mjs'
import longLeash from './long-leash.mjs'
import longLunch from './long-lunch.mjs'
import loudNeighbors from './loud-neighbors.mjs'
import newMug from './new-mug.mjs'
import nightBaker from './night-baker.mjs'
import oneMorePeg from './one-more-peg.mjs'
import oneSkewer from './one-skewer.mjs'
import oneVoiceShort from './one-voice-short.mjs'
import openLate from './open-late.mjs'
import overgrown from './overgrown.mjs'
import paperWedding from './paper-wedding.mjs'
import pistachioBar from './pistachio-bar.mjs'
import quietFridays from './quiet-fridays.mjs'
import reefKnot from './reef-knot.mjs'
import roadTested from './road-tested.mjs'
import ruinTheCloth from './ruin-the-cloth.mjs'
import setOff from './set-off.mjs'
import sideB from './side-b.mjs'
import slow5k from './slow-5k.mjs'
import tenMinutes from './ten-minutes.mjs'
import tenYears from './ten-years.mjs'
import thankYouGloves from './thank-you-gloves.mjs'
import toasted from './toasted.mjs'
import twoBrushes from './two-brushes.mjs'
import twoLeftFeet from './two-left-feet.mjs'
import unzipped from './unzipped.mjs'
import wetPaint from './wet-paint.mjs'
import wontForget from './wont-forget.mjs'

const uses = {
  Events: [sideB, fallFair, loudNeighbors, wetPaint, slow5k],
  Offers: [bunday, overgrown, fringeBenefits, roadTested, twoLeftFeet],
  News: [firstBowls, quietFridays, openLate, newMug, pistachioBar],
  'Thanks and celebration': [longLunch, thankYouGloves, didTheThing, tenYears, paperWedding],
  'Join us': [oneVoiceShort, digIn, coldSwim, nightBaker, tenMinutes],
  'Tips and quotes': [aLot, bikeCheck, eggTimes, setOff, keepGoing],
  Invitations: [reefKnot, fullBloom, twoBrushes, toasted, hatDinosaur, oneMorePeg, ruinTheCloth],
  'Flyers and posters': [unzipped, emptySeat, gymPlanets],
  'Menus and cards': [oneSkewer, wontForget, longLeash, houseNumber],
}
// Drawn, and not shown yet: on each of these a press brings one part in front of another, or a note cuts its drawing
// (scripts/design-starters-rules.mjs). One that is put right leaves this list; design-starters.test.mjs says when.
const WAITING = new Set(['bike-check', 'cold-swim', 'egg-times', 'fringe-benefits', 'keep-going', 'loud-neighbors', 'new-mug', 'one-voice-short', 'open-late', 'overgrown', 'road-tested', 'set-off', 'slow-5k', 'ten-minutes', 'two-left-feet', 'wet-paint'].map((slug) => `design-${slug}`))
const byUse = (shown) => Object.freeze(Object.fromEntries(Object.entries(uses).map(([use, starters]) => [use, Object.freeze(starters.filter((s) => WAITING.has(s.slug) !== shown).map(designStarter))])))
/** The starters by what they are for: { Events: [starter, …], … }. */
export const DESIGN_USES = byUse(true)
export const WAITING_USES = byUse(false)
export const DESIGN_STARTERS = Object.freeze(Object.values(DESIGN_USES).flat())
