// The server's page first in the body (library item LCP, 2026-12-14). The library's pages and /courses arrive with their
// words in the HTML (#sb-ssr, seo/library-crawl.mjs). server-render appends to the body, so they came after
// client/main.html's static body: the boot splash and its inline script. That script waits for the page's stylesheets;
// when they came in, Chrome sometimes painted a frame before the parser reached #sb-ssr, so the first paint was the
// splash's "Opening Slatebox…" and the words came a frame later. Lighthouse counts a text LCP painted in the same frame
// as the first paint on the first paint's path, and any later one on a slower path that waits for every request before
// it: PROD /library/rag-vs-fine-tuning read 0.93 s or 1.60 s by which way that race went (r15, 5 of 5 slow 2026-12-14,
// each with the splash line as the first paint and the page's paragraph one frame later).
//
// Now the page goes in front of the static body, so the first frame that paints anything paints the words. #sb-ssr
// is fixed over the splash and hides on html.sb-drawn (no sibling selector), so its place in the body changes nothing
// else; /new's question (#sb-new) stays after #react-target, as its `#react-target:not(:empty)~#sb-new` rule needs.
//
// MIT, no Meteor (scripts/first-load.test.mjs); server/startup.js registers it as a boilerplate data callback.

/**
 * Puts `lead` (the server's page: its style, its <main> and its script) at the start of this request's body. `data` is
 * the request's own boilerplate data (webapp copies the build's for each request), so the build's body is never
 * changed. → whether it changed anything.
 */
export function withPageLead(data, lead) {
  if (!data || typeof lead !== 'string' || !lead) return false
  // eslint-disable-next-line no-param-reassign
  data.body = lead + (typeof data.body === 'string' ? data.body : '')
  return true
}
