// Whether a presentation can have sound on this server. SLATEBOX_PRESENTATION_SOUND=1 (or true/on) in the environment, or
// settings.presentationSound.on: true. Off by default. The server publishes its answer as
// Meteor.settings.public.presentationSound.on (server/sound/flag.js), so the page and the server read the same flag. Music that is
// made for a slate has a switch and a key of its own (server/sound/gate.mjs): sound works without it. Pure.
export function soundOn(env, settings) {
  return ['1', 'true', 'on'].includes(String(env?.SLATEBOX_PRESENTATION_SOUND ?? '').trim().toLowerCase()) || settings?.presentationSound?.on === true
}
export function soundHere() {
  const published = globalThis.Meteor?.settings?.public?.presentationSound
  if (published && typeof published.on === 'boolean') return published.on
  return soundOn(globalThis.process?.env, globalThis.Meteor?.settings)
}
