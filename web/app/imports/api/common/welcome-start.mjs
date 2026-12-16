// The start page's words for a launch-day welcome (Show HN, Product Hunt; first-slate-route.mjs launchWelcome): the line
// under the question, greeted by name, and the example button that opens "Where Slatebox fits". Only the start page
// (FirstSlate.jsx, its own chunk) reads them, so they stay out of every page's first download, where
// first-slate-route.mjs sits (r26-1216 bundle gate).
//
// MIT, no Meteor, no React (scripts/first-slate.test.mjs).

/** The line under "What should your first slate do?" for a welcome arrival. */
export const welcomeLine = (name) => `Welcome, ${name}. Say what you need, or pick a job below. No account needed.`

/** The start page's example board for a launch-day welcome: it opens "Where Slatebox fits". */
export const WELCOME_EXAMPLE = 'See where Slatebox fits'
