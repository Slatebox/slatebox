// The hero art as inline SVG (public pages first paint, 2026-12-11). As an <img> of a data: URL the kit's scene was
// the largest thing a course page or the catalog ever painted, and it painted last (after the page's chunk and the kit's),
// so it set the page's Largest Contentful Paint at 9-10 s on a phone while the words had long been readable. The art is
// decorative (the words carry the meaning): drawn inline it is no image to wait for, and the page's largest paint is
// its words, which the server sends in the HTML. Each copy gets its own ids, so two scenes on one page (the catalog's
// cards) never borrow each other's gradients.
//
// Pure: no React, no Meteor (scripts/learn-course-page.test.mjs).

/**
 * A kit scene's SVG ready to sit inline: its own ids (prefix), no <title> (it is decorative: no tooltip, nothing read
 * aloud), hidden from screen readers, and filling its box as a cover picture would (slice).
 * @param {string} svg a kit scene, painted (kit.paintTokens)
 * @param {string} prefix unique on the page (React useId)
 */
export function inlineHeroArt(svg, prefix) {
  const p = `a${String(prefix ?? '').replace(/[^A-Za-z0-9_-]/g, '')}`
  return String(svg ?? '')
    .replace(/<title>[\s\S]*?<\/title>/g, '')
    .replace(/\sid="([^"]+)"/g, (_m, id) => ` id="${p}-${id}"`)
    .replace(/url\(#([^)\s]+)\)/g, (_m, id) => `url(#${p}-${id})`)
    .replace(/(\s(?:xlink:)?href)="#([^"]+)"/g, (_m, attr, id) => `${attr}="#${p}-${id}"`)
    .replace(/^\s*<svg\b/, '<svg width="100%" height="100%" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false"')
}
