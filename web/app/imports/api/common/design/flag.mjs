// Whether the design studio is turned on on this server: Meteor.settings.public.design.on. Off by default, and off
// means nothing of it shows. An operator turns it on with settings.design.on: true, or SLATEBOX_DESIGN=1. Pure.

/** env: process.env; settings: Meteor.settings (server side). → whether the operator turned the design studio on. */
export function designOn(env, settings) {
  return ['1', 'true', 'on'].includes(String(env?.SLATEBOX_DESIGN ?? '').trim().toLowerCase()) ||
    settings?.design?.on === true || settings?.public?.design?.on === true
}

/** The museums' pictures as the server published them beside it (parts.mjs publishedDesign): true or false, or undefined where it
 *  published nothing. Here because every page asks as it opens (ui/withStudio.mjs), and parts.mjs is the server's rules. */
export function picturesPublished() {
  const published = globalThis.Meteor?.settings?.public?.design
  return typeof published?.on === 'boolean' ? published.pictures === true : undefined
}

/** The switch as this page (or the server) sees it: the published one, else the environment and settings. */
export function designHere() {
  const published = globalThis.Meteor?.settings?.public?.design
  if (published && typeof published.on === 'boolean') return published.on
  return designOn(globalThis.process?.env, globalThis.Meteor?.settings)
}
