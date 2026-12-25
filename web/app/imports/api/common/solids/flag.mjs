// Whether 3D (a slate's notes as solids, its real size, files for printers and machine shops) is on on this server. It is
// on unless somebody who runs the server said no: settings.solids.on: false, or SLATEBOX_3D=0 in the environment. A no in
// other words is a no too (NO below, solids: false, solids.off: true): each of them kept 3D off while it had to be turned
// on. Where the two disagree, a word we know in the environment wins; an empty or unknown one says nothing. The
// server publishes its answer as Meteor.settings.public.solids.on at start (server/solids/meteor.js), so the page and the
// server read the same flag; where there is no Meteor (a plain Node script or test) the same rule holds.
//
// Off: the published plan (server/actions/slate-schemas.mjs) and every read and description leave note key solid and
// slate key space3d out, and a plan that names either is refused with solids_off. What a slate already stores stays
// stored, and an undo or a person's Keep still writes it. Notes go down to 20 units, as before 3D (noteLeast). Pure.

export const SOLIDS_OFF = '3D is turned off on this server, so solid (on a note) and space3d (on a slate) cannot be set. Leave them out.'

const NO = ['0', 'false', 'off', 'no']
const said = (value) => String(value ?? '').trim().toLowerCase()

/** env: process.env; settings: Meteor.settings (server side). → whether 3D is on: yes, unless the operator said no. */
export function solidsOn(env, settings) {
  const word = said(env?.SLATEBOX_3D), solids = settings?.solids
  if (NO.includes(word)) return false
  return ['1', 'true', 'on'].includes(word) || !(NO.includes(said(solids)) || NO.includes(said(solids?.on)) || said(solids?.off) === 'true')
}

/** The flag as this process sees it: the published public flag where there is one, else the rule above. */
export function solidsHere() {
  const published = globalThis.Meteor?.settings?.public?.solids
  if (published && typeof published.on === 'boolean') return published.on
  return solidsOn(globalThis.process?.env, globalThis.Meteor?.settings)
}

/** The least width and height of a note while 3D is off. With it on the engine's own limit holds (2: a peg, a small hole). */
export const NOTE_LEAST_OFF = 20
/** The engine option that says it: spread into every check of a plan, and every use of one that is not an undo or a saved one. */
export const noteLeast = (on = solidsHere()) => (on ? {} : { noteMin: NOTE_LEAST_OFF })
