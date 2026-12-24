// Three news talks as the site wrote them on 2026-12-23 (its talk(): slate, steps, and the number behind each measured
// height): earth-flybys-2026-12-21, eu-accession-ukraine-moldova, renewables-2030-gap. A measure is
// { id, value, units, from, at }: the note is value x units high and stands at from + at x units.
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'

export const NEWS_TALKS = JSON.parse(gunzipSync(readFileSync(new URL('./news-talks-3d.json.gz', import.meta.url))).toString('utf8'))
