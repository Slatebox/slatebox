// How the server's reads leave out what a row keeps for the server alone (presentation-private.mjs), for models.js, which
// wraps them on the server only. A browser wraps nothing, and models.js is in every page's first load: web/app/package.json
// "browser" puts hidden-reads.browser.mjs in this file's place there (scripts/first-load-server-parts.test.mjs).
export { presentationReadOptions, slateReadOptions } from './presentation-private.mjs'
