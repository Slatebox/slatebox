// Whether infographics are turned on on this server (coordinator 2026-12-03: the feature ships dark until its
// quality gate passes). SLATEBOX_INFOGRAPHICS=1 (or true/on) in the environment, or settings.infographics.on: true.
// Off by default. The server publishes its answer as Meteor.settings.public.infographics.on at start
// (server/infographics/meteor.js), so the page and the server read the same flag; where there is no Meteor (a plain
// Node script or test) the environment decides.
//
// Off: no infographic entry in the page (More > Make an infographic, the Export card, an infographic slate's sections
// and deck), infographics.* refuse with INFOGRAPHICS_OFF and are left out of the tool lists, and neither Ask Slatebox
// nor the start conversation offers one. A slate that already holds an infographic record shows its notes as
// ordinary notes. Pure.

export const INFOGRAPHICS_OFF = 'Infographics are not turned on on this server.'

/** env: process.env; settings: Meteor.settings (server side). → whether the operator turned infographics on. */
export function infographicsOn(env, settings) {
  return ['1', 'true', 'on'].includes(String(env?.SLATEBOX_INFOGRAPHICS ?? '').trim().toLowerCase()) || settings?.infographics?.on === true
}

/** The flag as this process sees it: the published public flag where there is one, else the environment. */
export function infographicsHere() {
  const published = globalThis.Meteor?.settings?.public?.infographics
  if (published && typeof published.on === 'boolean') return published.on
  return infographicsOn(globalThis.process?.env, globalThis.Meteor?.settings)
}
