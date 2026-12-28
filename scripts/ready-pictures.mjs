// The real pictures of our best infographics and presentations on "What should we make?" (make/ready.mjs BEST;
// web/app/public/images/ready/<slug>.webp) are taken from the running app. ready-pictures.json holds, for each, the hash of
// what it shows, so a presentation told anew can't go out with its older picture (start-ready.test.mjs).
//
// To take one again, in the app at 1440 x 900: a presentation at the step in its middle (/library/<slug>/play), the part of
// 1360 x 765 at 70, 50, as 544 x 306; an infographic from its slate, the part that is the drawing, as 480 x 360; WebP, at most 24 KB. Then:
//   node --import ./scripts/one-engine.mjs scripts/ready-pictures.mjs <slug>...    say that these pictures are new (all: every one)
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { BEST } from '../web/app/imports/api/common/make/ready.mjs'
import { LIBRARY_TALKS } from '../web/app/imports/api/common/library-talks/index.mjs'
import { LIBRARY_INFOGRAPHICS } from '../web/app/imports/api/common/library-infographics/index.mjs'

export const HASHES = new URL('./ready-pictures.json', import.meta.url)
const hashOf = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16)
/** What each picture shows now: { slug: hash }. */
export const shownNow = () => Object.fromEntries([
  ...BEST.presentations.map((slug) => [slug, hashOf(LIBRARY_TALKS.find((entry) => entry.slug === slug).draw())]),
  ...BEST.infographics.map((slug) => [slug, hashOf(LIBRARY_INFOGRAPHICS.find((entry) => entry.slug === slug))]),
])

if (import.meta.url === new URL(process.argv[1], 'file:').href) {
  const now = shownNow(), slugs = process.argv.slice(2), taken = slugs.includes('all') ? Object.keys(now) : slugs
  const unknown = taken.filter((slug) => !now[slug])
  if (!taken.length || unknown.length) { console.error(unknown.length ? `Not among our best: ${unknown.join(', ')}` : 'Name the pictures you took again, or all.'); process.exit(1) }
  const was = slugs.includes('all') ? {} : JSON.parse(readFileSync(HASHES, 'utf8'))
  writeFileSync(HASHES, JSON.stringify(Object.fromEntries(Object.keys(now).map((slug) => [slug, taken.includes(slug) ? now[slug] : was[slug]])), null, 2) + '\n')
  console.log(`Kept for ${taken.length}.`)
}
