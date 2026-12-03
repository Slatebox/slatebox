// Whether Join by phone (rooms) is turned on on this server. It ships dark until its load gate passes (1,000 phones:
// p95 view lag under 1.5 s, no lost answers). SLATEBOX_ROOMS=1 (or true/on) in the environment, or
// settings.rooms.on: true. Off by default. The server publishes its answer as Meteor.settings.public.rooms.on at
// start, so the page and the server read the same flag; where there is no Meteor (a plain Node script or test) the
// environment decides.
//
// Off: no Join by phone entry in the page, the rooms endpoints refuse with ROOMS_OFF, and the rooms actions are left
// out of the tool lists. Pure.

export const ROOMS_OFF = 'Join by phone is not turned on on this server.'

/** env: process.env; settings: Meteor.settings (server side). → whether the operator turned Join by phone on. */
export function roomsOn(env, settings) {
  return ['1', 'true', 'on'].includes(String(env?.SLATEBOX_ROOMS ?? '').trim().toLowerCase()) || settings?.rooms?.on === true
}

/** The flag as this process sees it: the published public flag where there is one, else the environment. */
export function roomsHere() {
  const published = globalThis.Meteor?.settings?.public?.rooms
  if (published && typeof published.on === 'boolean') return published.on
  return roomsOn(globalThis.process?.env, globalThis.Meteor?.settings)
}
