// The eight 3D talks: presentations that start flat, rise where depth says what the flat slate cannot, and end flat. And the films
// (`told: 'film'`): in 3D from the first second to the last, which holds the address and the sentence to try.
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
import { dataflow } from './dataflow.mjs'
import { merge } from './merge.mjs'
import { outage } from './outage.mjs'
import { ownHome } from './ownhome.mjs'
import { placed } from './placed.mjs'
import { route } from './route.mjs'
import { speaker } from './speaker.mjs'
import { invoice } from './invoice.mjs'
import { saturday } from './saturday.mjs'
import { station } from './station.mjs'
import { trials } from './trials.mjs'
import { three } from './three.mjs'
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

/** A presentation a video was exported from: a kind of its own, with checks of its own (scripts/present-shapes.test.mjs). */
const film = (...told) => Object.freeze({ ...entry(...told), told: 'film' })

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
  // The films (docs/presentation-video.md): each is the presentation its video was exported from, for the video's own link to open.
  film(merge, 'can-i-merge-this', ['code review', 'agents', 'architecture', '3d'], "A review of an agent's change: 32 files on one slate, each as high as the lines it changed, and the one question only a person asked. The change is Slatebox's own, from December 28, 2026: exports draw Chinese, Arabic, emoji and more. Its check was really run, with the fonts of the published image and with those before it. Dana and her question are made up. Open a copy and draw your own change on it.", [
    source('Letters no font of ours holds (32 files)', 'Slatebox', 'https://github.com/Slatebox/slatebox/commit/cd5fd3239b'),
  ]),
  film(dataflow, 'where-does-our-data-go', ['architecture', 'agents', 'data flow', '3d'], 'A customer asks where their data goes. An agent draws six parts and seven connections from the code, the slate marks eleven things code can’t show, and the people who know fill them in. The parts and the questions are what Slatebox really draws and asks for such a project; the company, Noor and the customer are made up. Open a copy and ask your agent to draw yours.'),
  film(invoice, 'same-invoice-twice', ['agents', 'planning', 'engineering', '3d'], 'An invoice run crashed, started again, and 1,140 customers got the same invoice twice. An agent draws its repair before it touches the code and asks the one thing it can’t know: hold an invoice that may have gone out? Late is fine, twice is not, says Mara, and that is what it builds. The shop, Mara and the customers are made up; the test with 49 crashes is real. Open a copy and have your own agent draw its repair on it.'),
  film(saturday, 'one-door-sticks', ['event', 'floor plan', 'accessibility', '3d'], 'The plan of a repair fair is a long email. An agent draws it as the hall, and the person who knows the hall says what no email says: one door sticks. The queue would stand on the wheelchair route, so she turns it; the agent counts five tables on one power box and shares them out. The fair, Ines and every number are made up. Open a copy and put your own event on it.'),
  film(three, 'three-agents-one-slate', ['agents', 'planning', 'team', '3d'], 'How three agents stop undoing each other: each draws its part on one slate, a person moves one border and says who goes first. The slate shows every agent as a named pointer and turns away an edit of a note that has changed since the agent read it; it holds no agent to its part. The shop and Priya are made up. Open a copy and put your own agents on it.'),
])
/**
 * Briefs of slatebox.com told in 3D (server/library/brief-telling.mjs): each takes the place of the site's own package while the
 * package is the one its numbers were read from (`digest`) and 3D is on; otherwise the package plays as it is.
 */
const brief = (draw, slug, tags, description, digest) => Object.freeze({ ...entry(draw, slug, tags, description), digest })
export const BRIEF_TALKS = Object.freeze([
  brief(() => placed(flybys(), { scale: 0.5 }), 'brief-earth-flybys-2026-12-21', ['space', 'data story', '3d'], 'Fourteen passes within 0.05 AU of Earth in one week, to scale.', 'sha256:a6602dcb484439e449d42c383b3ba3a46c2afed099c236f32f872fdfdf6e86a1'),
  brief(() => placed(flybys('2026-12-27'), { scale: 0.5 }), 'brief-earth-flybys-2026-12-27', ['space', 'data story', '3d'], 'Eight passes within 0.05 AU of Earth in one week, to scale.', 'sha256:bc42e8a5989019daf7969efddd76e1dea4cc5ce75dc3568a4f23b710235d9bf7'),
  brief(() => placed(dsql(), { scale: 0.8 }), 'brief-aurora-dsql-third-region', ['database', 'cloud', '3d'], 'Aurora DSQL can now run three active regions.', 'sha256:d7bceea629a2cf438d320c14565ca4ecac29cdeeca1af9331f338461d348b980'),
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
export const HELD_TALKS = Object.freeze(new Set(['can-i-merge-this', 'three-agents-one-slate', 'where-does-our-data-go', 'one-door-sticks', 'same-invoice-twice']))

/** The talks a server seeds: none where 3D is off; all of them on a preview, the ones nobody holds elsewhere. */
export const seededTalks = (env, on = solidsHere()) => (on ? LIBRARY_TALKS.filter(({ slug }) => PREVIEW_ENVS.has(env) || !HELD_TALKS.has(slug)) : [])

/**
 * The name a server's library seeding goes by, so that it runs once (startup-lease.mjs). A build that has seeded with 3D
 * off seeds again when 3D goes on, and once more when it goes off: turning it on is a restart of the same build.
 */
export const seedingOf = (build, on = solidsHere()) => (on ? `${build} with 3D` : build)
