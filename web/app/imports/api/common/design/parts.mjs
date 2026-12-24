// Two parts of the design studio (flag.mjs) that an operator may leave out while the studio is on. Each follows the
// studio's own switch: off with it, and on with it unless the operator says otherwise, in the settings or the environment.
//   drawings   "Describe a drawing": the drawing pane, a picture asked for in Ask Slatebox, shapes.draw, drawings.create and
//              drawings.place.  settings.design.drawings.on: false, or SLATEBOX_DESIGN_DRAWINGS=0
//   pictures   public domain and CC0 pictures from museums (server/pictures), in More > Picture, a slate's background, Ask
//              Slatebox, pictures.search and slates.addPicture.  settings.design.pictures.on: false, or SLATEBOX_DESIGN_PICTURES=0
// Off: nothing of the part shows, nothing is asked and no model is called; the chat and the picture search answer as they did
// before it. A drawing or a picture already on a slate stays and still shows, and a drawing a person keeps is still theirs to
// list, rename and remove while the studio is on.
// The server publishes its answers as Meteor.settings.public.design (publishedDesign), so the page and the server agree. Pure.
import { designOn } from './flag.mjs'

export const DRAWINGS_OFF = 'Describing a drawing is not turned on on this server.'

const partOn = (name, variable) => (env, settings) => {
  if (!designOn(env, settings)) return false
  const said = String(env?.[variable] ?? '').trim().toLowerCase()
  return said ? !['0', 'false', 'off'].includes(said) : settings?.design?.[name]?.on !== false
}

/** env: process.env; settings: Meteor.settings (server side). → whether the part is on. */
export const drawingsOn = partOn('drawings', 'SLATEBOX_DESIGN_DRAWINGS')
export const museumPicturesOn = partOn('pictures', 'SLATEBOX_DESIGN_PICTURES')

const partHere = (name, on) => () => {
  const published = globalThis.Meteor?.settings?.public?.design
  if (published && typeof published.on === 'boolean') return published.on && published[name] !== false
  return on(globalThis.process?.env, globalThis.Meteor?.settings)
}

/** The same as this page (or the server) sees it. */
export const drawingsHere = partHere('drawings', drawingsOn)
export const museumPicturesHere = partHere('pictures', museumPicturesOn)

/** What the server publishes for the page: the studio's switch and its two parts', beside what is published already. */
export const publishedDesign = (env, settings) => ({
  ...(settings?.public?.design || {}), on: designOn(env, settings), drawings: drawingsOn(env, settings), pictures: museumPicturesOn(env, settings),
})

