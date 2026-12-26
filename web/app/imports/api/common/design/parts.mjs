// Three parts that go with the design studio (flag.mjs). Describing a drawing follows the studio's own switch: off with it, and on
// with it unless the operator says otherwise, in the settings or the environment. The museums' pictures have a switch of their
// own, off by default, with the studio and without it: a search there leaves this server.
//   drawings   "Describe a drawing": the drawing pane, a picture asked for in Ask Slatebox, shapes.draw, drawings.create and
//              drawings.place.  settings.design.drawings.on: false, or SLATEBOX_DESIGN_DRAWINGS=0
//   pictures   public domain and CC0 pictures from museums (server/pictures), in More > Picture, a slate's background, Ask
//              Slatebox, pictures.search and slates.addPicture.  On with settings.pictureSearch.museums: true, or
//              SLATEBOX_PICTURE_SEARCH=on (server/pictures/choice.mjs); settings.design.pictures.on: false, or
//              SLATEBOX_DESIGN_PICTURES=0, keeps them off whatever that says
//   cutOut     cutting a photo out (cutout.mjs): the photo's bar, Ask Slatebox and pictures.cutOut. It needs files a server fetches
//              once (docs/cut-out.md), so it is on with the studio where their folder is named, settings.design.cutout.dir or
//              SLATEBOX_CUTOUT_DIR, unless settings.design.cutout.on is false
// Off: nothing of the part shows, nothing is asked and no model is called; the chat and the picture search answer as they did
// before it. A drawing or a picture already on a slate stays and still shows, and a drawing a person keeps is still theirs to
// list, rename and remove while the studio is on.
// The server publishes its answers as Meteor.settings.public.design (publishedDesign), so the page and the server agree. Pure.
import { designOn } from './flag.mjs'

export const DRAWINGS_OFF = 'Describing a drawing is not turned on on this server.'
export const CUT_OUT_OFF = 'Cutting out a photo is not set up on this server.'

const said = (env, variable) => String(env?.[variable] ?? '').trim().toLowerCase()
// Whether the operator leaves the part out.
const leftOut = (name, variable, env, settings) => {
  const word = said(env, variable)
  return word ? ['0', 'false', 'off'].includes(word) : settings?.design?.[name]?.on === false
}

/** The folder the cut-out's files are in on this server, or '' where the operator named none. */
export const cutoutFolder = (env, settings) => String(env?.SLATEBOX_CUTOUT_DIR || settings?.design?.cutout?.dir || '').trim()
/** env: process.env; settings: Meteor.settings (server side). → whether the part is on. */
export const drawingsOn = (env, settings) => designOn(env, settings) && !leftOut('drawings', 'SLATEBOX_DESIGN_DRAWINGS', env, settings)
export const cutOutOn = (env, settings) => designOn(env, settings) && settings?.design?.cutout?.on !== false && Boolean(cutoutFolder(env, settings))
export function museumPicturesOn(env, settings) {
  const search = settings?.pictureSearch, word = said(env, 'SLATEBOX_PICTURE_SEARCH')
  if (word === 'off' || search?.source === 'off' || leftOut('pictures', 'SLATEBOX_DESIGN_PICTURES', env, settings)) return false
  return search?.museums === true || search?.source === 'open' || word === 'on'
}

// What the server published with the page's settings (publishedDesign); before that, its own settings.
const here = (published, on) => () => published(globalThis.Meteor?.settings?.public?.design) ?? on(globalThis.process?.env, globalThis.Meteor?.settings)

/** The same as this page (or the server) sees it. */
export const drawingsHere = here((design) => (typeof design?.on === 'boolean' ? design.on && design.drawings !== false : undefined), drawingsOn)
export const museumPicturesHere = here((design) => (typeof design?.on === 'boolean' ? design.pictures === true : undefined), museumPicturesOn)
export const cutOutHere = here((design) => (typeof design?.on === 'boolean' ? design.on && design.cutOut === true : undefined), cutOutOn)

// A presentation shows an https picture only: whether this server's own files have such an address (common/fileStore.js storedFileBase).
const filesOverHttps = (env, settings) => /^https:/i.test(String((settings?.aws?.imageBucket ? settings.aws.cloudUrl : env?.ROOT_URL) ?? 'https:'))

/** What the server publishes for the page: the studio's switch and its three parts', beside what is published already. picturesNeedHttps:
 *  only where pictures are on and a presentation can keep none, so that its page can say why. */
export const publishedDesign = (env, settings) => ({
  ...(settings?.public?.design || {}), on: designOn(env, settings), drawings: drawingsOn(env, settings), pictures: museumPicturesOn(env, settings), cutOut: cutOutOn(env, settings),
  ...(museumPicturesOn(env, settings) && !filesOverHttps(env, settings) && { picturesNeedHttps: true }),
})
/** Whether to say it on this page. */
export const picturesNeedHttpsHere = () => globalThis.Meteor?.settings?.public?.design?.picturesNeedHttps === true

