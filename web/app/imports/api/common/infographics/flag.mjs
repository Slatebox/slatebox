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

// The library's side of infographics (owner 2026-12-06: "/infographics ... publicly searchable and copyable, both for
// on prem users and cloud users"): listing, opening, copying, publishing and bringing in an infographic someone already
// made spends nothing, so it does not wait for the generation switch above. On unless the operator turns it off:
// SLATEBOX_LIBRARY_INFOGRAPHICS=0 (or false/off), or settings.library.infographics: false. A copy opens as an editable
// slate of notes either way; making a new one (infographics.*) still needs SLATEBOX_INFOGRAPHICS.

/** env: process.env; settings: Meteor.settings (server side). → whether the library holds infographics here. */
export function libraryInfographicsOn(env, settings) {
  if (['0', 'false', 'off'].includes(String(env?.SLATEBOX_LIBRARY_INFOGRAPHICS ?? '').trim().toLowerCase())) return false
  return settings?.library?.infographics !== false
}

/** The library flag as this process sees it: the published public flag where there is one, else env and settings. */
export function libraryInfographicsHere() {
  const published = globalThis.Meteor?.settings?.public?.libraryInfographics
  if (published && typeof published.on === 'boolean') return published.on
  return libraryInfographicsOn(globalThis.process?.env, globalThis.Meteor?.settings)
}
