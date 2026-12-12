// Which library items the marketing site has a page for (agent reach 2026-12-13). An item page here names the site's
// /gallery/<slug>/ as its canonical page only when the site has built that page: the site writes its gallery from a
// snapshot (slatebox-home scripts/build-library-gallery.mjs), so an item published after the last build had a canonical
// that answered 404 (12 built-in templates on 2026-12-11: raci-chart, swot-analysis, lean-canvas, ...), and search engines
// dropped both pages. The site's published manifest, <site>/assets/library/index.json, lists every item it has a gallery
// page for (all but courses, which have /courses/<slug>/ pages of their own). This reads it at most once per ten
// minutes; when it cannot be read, the answer is null and every item is canonical here (and in this server's sitemap).
//
// MIT, runs without Meteor (scripts/crawlable-library.test.mjs); server/seo/meteor.js and server/startup.js use the one
// shared reader, siteGallery.
export const SITE_MANIFEST_PATH = '/assets/library/index.json'
export const SITE_GALLERY_LIMITS = Object.freeze({ ttlMs: 10 * 60_000, failMs: 60_000, timeoutMs: 3000, bytes: 4_000_000, items: 5000 })

// The slug rule the site's gallery build keeps (build-library-gallery.mjs): anything else gets no page there.
const SLUG = /^[a-z0-9][a-z0-9-]{0,99}$/

/** The slugs a site manifest gives a gallery page: a Set, or null when the manifest is not one. */
export function gallerySlugs(manifest) {
  const items = Array.isArray(manifest?.items) ? manifest.items : null
  if (!items) return null
  const slugs = new Set()
  for (const item of items.slice(0, SITE_GALLERY_LIMITS.items)) {
    if (!item || typeof item.slug !== 'string' || !SLUG.test(item.slug) || item.kind === 'course') continue
    slugs.add(item.slug)
  }
  return slugs
}

/**
 * The reader. `siteOrigin()` is the site's address (null on a self-hosted server: no site, so null), `fetch` the
 * global one. slugs() answers the Set of slugs with a gallery page, or null when there is no site or its manifest could
 * not be read. A fresh answer is kept ten minutes; past that, the last answer is still given while a new read runs (at
 * most one at a time), so no page waits on the site. A failed read is retried after a minute, also behind a null answer;
 * only the very first read (server/seo/meteor.js starts it at startup) is waited on.
 */
export function createSiteGallery({ siteOrigin = () => null, fetch: fetchImpl = globalThis.fetch, now = () => Date.now(), limits = SITE_GALLERY_LIMITS, log = () => {} } = {}) {
  let held = null // { site, slugs, until, stale }
  let reading = null

  async function read(site) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), limits.timeoutMs)
    try {
      const res = await fetchImpl(`${site}${SITE_MANIFEST_PATH}`, { signal: controller.signal, headers: { accept: 'application/json' }, redirect: 'follow' })
      if (!res || res.status !== 200) throw new Error(`status ${res?.status}`)
      const text = await res.text()
      if (text.length > limits.bytes) throw new Error('too large')
      const slugs = gallerySlugs(JSON.parse(text))
      if (!slugs) throw new Error('no items')
      return slugs
    } finally {
      clearTimeout(timer)
    }
  }

  function refresh(site) {
    if (!reading) {
      reading = read(site)
        .then((slugs) => { held = { site, slugs, until: now() + limits.ttlMs, stale: now() + 2 * limits.ttlMs }; return slugs })
        .catch((error) => {
          log(`[site-gallery] ${site}${SITE_MANIFEST_PATH} could not be read (${error?.message}); items are canonical here`)
          held = { site, slugs: null, until: now() + limits.failMs, stale: now() + limits.failMs }
          return null
        })
        .finally(() => { reading = null })
    }
    return reading
  }

  return {
    async slugs() {
      const raw = siteOrigin()
      const site = raw ? String(raw).trim().replace(/\/+$/, '') : ''
      if (!site) return null
      const at = now()
      if (held && held.site === site) {
        if (at < held.until) return held.slugs
        // a little past its ten minutes: the last answer now, a new read behind it
        if (held.slugs && at < held.stale) { refresh(site); return held.slugs }
        // the last read failed: still null now (every item canonical here), the retry behind it, so a site that is
        // down or slow never holds an item page for the timeout once a minute
        if (!held.slugs) { refresh(site); return null }
      }
      return refresh(site)
    },
  }
}
