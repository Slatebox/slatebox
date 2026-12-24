// Whether 3D (a slate's notes as solids, its real size, files for printers and machine shops) is turned on on this
// server. SLATEBOX_3D=1 (or true/on) in the environment, or settings.solids.on: true. Off by default. The server
// publishes its answer as Meteor.settings.public.solids.on at start (server/solids/meteor.js), so the page and the
// server read the same flag; where there is no Meteor (a plain Node script or test) the environment decides.
//
// Off: the published plan (server/actions/slate-schemas.mjs) and every read and description leave note key solid and
// slate key space3d out, and a plan that names either is refused with solids_off. What a slate already stores stays
// stored, and an undo or a person's Keep still writes it. Notes go down to 20 units, as before 3D (noteLeast). Pure.

export const SOLIDS_OFF = '3D is not turned on on this server, so solid (on a note) and space3d (on a slate) cannot be set. Leave them out.'

/** env: process.env; settings: Meteor.settings (server side). → whether the operator turned 3D on. */
export function solidsOn(env, settings) {
  return ['1', 'true', 'on'].includes(String(env?.SLATEBOX_3D ?? '').trim().toLowerCase()) || settings?.solids?.on === true
}

/** The flag as this process sees it: the published public flag where there is one, else the environment. */
export function solidsHere() {
  const published = globalThis.Meteor?.settings?.public?.solids
  if (published && typeof published.on === 'boolean') return published.on
  return solidsOn(globalThis.process?.env, globalThis.Meteor?.settings)
}

/** The least width and height of a note while 3D is off. With it on the engine's own limit holds (2: a peg, a small hole). */
export const NOTE_LEAST_OFF = 20
/** The engine option that says it: spread into every check of a plan, and every use of one that is not an undo or a saved one. */
export const noteLeast = (on = solidsHere()) => (on ? {} : { noteMin: NOTE_LEAST_OFF })
