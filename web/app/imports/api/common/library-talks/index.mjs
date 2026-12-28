// The eight 3D talks: presentations that start flat, rise where depth says what the flat slate cannot, and end flat.
// Each is a real slate (shapes, drawings and the words of every step are notes, drawn by the engine's applier) and a
// deck (version 5) whose steps say when and how to rise (docs/3d.md). `npm run talks` (scripts/build-talks.mjs) builds
// them again into files; server/library/catalog-decks.mjs seeds them as library presentations on every server where 3D is
// turned on (seededTalks), and one on HELD_TALKS on previews only.
// Every company, place and person in them is invented and said to be; facts are listed with their sources in `sources`.
import { PREVIEW_ENVS } from '../learn/library-courses/index.mjs'
import { solidsHere } from '../solids/flag.mjs'
import { buildTalk, talkOpens } from './kit.mjs'
import { dsql } from './dsql.mjs'
import { festival } from './festival.mjs'
import { flybys } from './flybys.mjs'
import { garden } from './garden.mjs'
import { harbor } from './harbor.mjs'
import { outage } from './outage.mjs'
import { ownHome } from './ownhome.mjs'
import { placed } from './placed.mjs'
import { route } from './route.mjs'
import { speaker } from './speaker.mjs'
import { station } from './station.mjs'
import { trials } from './trials.mjs'
import { trench } from './trench.mjs'

const INVENTED = 'An illustrative example: the names and numbers in it are made up.'
const source = (title, author, url) => ({ title, author, url, license: 'Facts, in our own words', licenseUrl: null })
const entry = (draw, slug, tags, description, sources = []) => {
  const { title, summary } = draw()
  return Object.freeze({
    slug, title, summary, description, tags, draw, sources, build: Object.assign((apply) => buildTalk(draw(), apply), { opens: () => talkOpens(draw()) }),
    attribution: { text: `${title}. Drawn by Slatebox.${sources.length ? ` Facts from ${sources.map(({ author }) => author).join(', ')}.` : ''}`, sources, licenseRead: '2026-12-22', readBy: 'Slatebox' },
  })
}

export const LIBRARY_TALKS = Object.freeze([
  entry(trench, 'how-deep-is-the-ocean', ['ocean', 'science', 'lesson', '3d'], 'A science lesson: the Mariana Trench opens on the slate, one plate for every 1,000 meters, with what lives at each depth. It ends with the animals taken off the map for the class to put back.', [
    source('Constraining the maximum depth and location of the Challenger Deep', 'NOAA', 'https://repository.library.noaa.gov/view/noaa/33477'),
    source('Layers of the ocean', 'NOAA', 'https://www.noaa.gov/jetstream/ocean/layers-of-ocean'),
    source('Sperm whale', 'NOAA Fisheries', 'https://www.fisheries.noaa.gov/species/sperm-whale'),
    source('Deepest ever fish filmed at a depth of 8,336 metres', 'Natural History Museum', 'https://www.nhm.ac.uk/discover/news/2023/april/deepest-ever-fish-filmed-depth-8336-metres.html'),
    source('Mariana Trench', 'Wikipedia', 'https://en.wikipedia.org/wiki/Mariana_Trench'),
  ]),
  entry(harbor, 'eight-blocks-by-the-water', ['planning', 'city', 'architecture', '3d'], `A planning review: a street plan that stands up, and the shade its tower drops on the park, hour by hour. ${INVENTED}`),
  entry(festival, 'lantern-field-saturday', ['event', 'operations', 'crowd', '3d'], `A crew briefing: a park map whose crowd stands up hour by hour, and what the crew does about the gate everyone picks. A story, not a safety plan. ${INVENTED}`, [
    source('Crowd density', 'Keith Still', 'https://gkstill.com/Support/crowd-density/CrowdDensity-1.html'),
  ]),
  entry(route, 'the-short-road-is-the-slow-one', ['decision', 'logistics', 'map', '3d'], `A route decision: the map shows distance, and in 3D the short road climbs two thousand meters. ${INVENTED}`),
  entry(speaker, 'murmur-one', ['launch', 'product', 'design review', '3d'], `A product launch: six parts laid flat come together into one tower that a single screw holds. ${INVENTED}`),
  entry(outage, 'forty-seven-minutes', ['incident', 'postmortem', 'operations', '3d'], `An incident review: four healthy diagrams, stacked, and the one line that runs through them all. ${INVENTED}`, [
    source('Data center temperature and humidity guidelines', 'TechTarget', 'https://www.techtarget.com/searchdatacenter/tip/Data-center-temperature-and-humidity-guidelines'),
  ]),
  entry(station, 'three-plans-one-station', ['research', 'wayfinding', 'architecture', '3d'], `A wayfinding study: three floor plans lift apart and the riders who got lost pile up on one stair. ${INVENTED}`),
  entry(garden, 'what-we-grow-in-2027', ['roadmap', 'planning', 'product', '3d'], `A roadmap as a garden: the beds are the quarters, and each stem is as tall as the people who asked. ${INVENTED}`),
])
/**
 * Briefs of slatebox.com told in 3D (server/library/briefs.mjs): each takes the place of the site's own package while the
 * package is the one its numbers were read from (`digest`) and 3D is on; otherwise the package plays as it is.
 */
const brief = (draw, slug, tags, description, digest) => Object.freeze({ ...entry(draw, slug, tags, description), digest })
export const BRIEF_TALKS = Object.freeze([
  brief(() => placed(flybys(), { scale: 0.5 }), 'brief-earth-flybys-2026-12-21', ['space', 'data story', '3d'], 'Fourteen passes within 0.05 AU of Earth in one week, to scale.', 'sha256:ba5897c65b38511b93105d78e99a389dc22c24c1f79ec7081860bf136f89d3cc'),
  brief(() => placed(flybys('2026-12-27'), { scale: 0.5 }), 'brief-earth-flybys-2026-12-27', ['space', 'data story', '3d'], 'Eight passes within 0.05 AU of Earth in one week, to scale.', 'sha256:c829f0a78be177da8f5452021c03ae98b42b5b03405665ca54a7a52d1bfafe0d'),
  brief(() => placed(dsql(), { scale: 0.8 }), 'brief-aurora-dsql-third-region', ['database', 'cloud', '3d'], 'Aurora DSQL can now run three active regions.', 'sha256:d9e721d9dde97792b013eb88484ffe726a78e3e05f304ccea6ef7b729a51e691'),
])
/**
 * Showcase presentations (server/library/showcase.mjs) told in 3D: each takes the place of the site's own where 3D is on, under
 * the same address and name; where it is off the site's plays as it always did.
 */
export const SHOWCASE_TALKS = Object.freeze([
  entry(ownHome, 'self-host', ['self-host', 'server', 'open source', '3d'], 'How your own Slatebox runs: one command, one container with the app, live editing and the database, your team address through a secure tunnel, and a backup every night. Open a copy to plan your install with your team. The people and the quote in it are made up.'),
  entry(() => placed(trials()), 'trial-research', ['research', 'survey', 'product', '3d'], 'A research readout: 212 survey answers lie about, are sorted, and stand up in three piles as tall as their counts, each with a quote. Use it to turn your own interview notes into a story. An illustrative example: the company, the people and every number in it are made up.'),
])
/** Talks not shown to everyone yet: on previews only. */
export const HELD_TALKS = Object.freeze(new Set([]))

/** The talks a server seeds: none where 3D is off; all of them on a preview, the ones nobody holds elsewhere. */
export const seededTalks = (env, on = solidsHere()) => (on ? LIBRARY_TALKS.filter(({ slug }) => PREVIEW_ENVS.has(env) || !HELD_TALKS.has(slug)) : [])

/**
 * The name a server's library seeding goes by, so that it runs once (startup-lease.mjs). A build that has seeded with 3D
 * off seeds again when 3D goes on, and once more when it goes off: turning it on is a restart of the same build.
 */
export const seedingOf = (build, on = solidsHere()) => (on ? `${build} with 3D` : build)
