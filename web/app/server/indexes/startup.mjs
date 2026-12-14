// The start-up migrations that look for work at every build (server/startup-migrations.mjs) read by these, so the
// look is an index read, never a collection scan. A flagged migration whose run did not finish (a slate that failed)
// looks again at the next build, so its selector on slates is indexed too.
export default [
  // slate-style-001 (STYLED_DECKS): styled decks not worn by their slates yet. Only styled decks are in it, and
  // deck.version $ne 5 is two ranges of it, so the look touches only the decks not worn yet, never every deck.
  ['slatePresentations', { 'deck.version': 1 }, { name: 'styled_decks_unworn', partialFilterExpression: { 'style.id': { $exists: true } } }],
  // infographic-native: the v1 infographic slates still to make native. Sparse: only infographic slates are in it, so the
  // look after a failed run never scans every slate.
  ['slates', { 'options.infographic.v': 1 }, { name: 'infographic_slates', sparse: true }],
]
