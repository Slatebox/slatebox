// Whether a presentation can have sound on this server: yes, on Slatebox Cloud and on your own server alike, unless an operator
// turned it off with settings.presentationSound.on: false or SLATEBOX_PRESENTATION_SOUND=0 (or false/off) in the environment, which
// counts first. A slate is silent all the same until somebody turns its sound on. The server publishes its answer as
// Meteor.settings.public.presentationSound.on (server/sound/flag.js), so the page and the server read the same flag. Music that is
// made for a slate has a switch and a key of its own (server/sound/gate.mjs): sound works without it. Pure.
export function soundOn(env, settings) {
  const said = String(env?.SLATEBOX_PRESENTATION_SOUND ?? '').trim().toLowerCase()
  if (['0', 'false', 'off'].includes(said)) return false
  return ['1', 'true', 'on'].includes(said) || settings?.presentationSound?.on !== false
}
export function soundHere() {
  const published = globalThis.Meteor?.settings?.public?.presentationSound
  if (published && typeof published.on === 'boolean') return published.on
  return soundOn(globalThis.process?.env, globalThis.Meteor?.settings)
}
