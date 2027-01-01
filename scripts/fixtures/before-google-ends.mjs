// Google's picture search ended on 2027-01-01 (server/pictures/choice.mjs GOOGLE_PICTURES_END). The tests that hold what a picture found
// there costs, and who may look for one, run in the days before it: their clock starts at 2026-12-30, noon UTC, and goes on from there.
// Import this first. What happens after the end is held by picture-search.test.mjs.
const Real = globalThis.Date, back = Real.now() - Real.UTC(2026, 11, 30, 12)
globalThis.Date = class Date extends Real {
  constructor(...given) { if (given.length) super(...given); else super(Real.now() - back) }
  static now() { return Real.now() - back }
}
