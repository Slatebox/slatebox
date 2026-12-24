// Adding photos to a slate through a link, without an account: a second switch on top of the design studio's own
// (design/flag.mjs). Off by default. An operator turns it on, where the studio is on, with
// settings.design.photoLinks.on: true or SLATEBOX_PHOTO_LINKS=1. The server publishes its answer as
// Meteor.settings.public.design.photoLinks at start (server/photos/meteor.js), so the page and the server agree. Pure.
import { designHere, designOn } from '../design/flag.mjs'

export { designHere, designOn }

/** env: process.env; settings: Meteor.settings. */
export const photoLinksOn = (env, settings) => designOn(env, settings) &&
  (['1', 'true', 'on'].includes(String(env?.SLATEBOX_PHOTO_LINKS ?? '').trim().toLowerCase()) || settings?.design?.photoLinks?.on === true)

/** What this page was told by its server. */
export const photoLinksHere = () => designHere() && globalThis.Meteor?.settings?.public?.design?.photoLinks === true
