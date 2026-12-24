// Whether this server offers the design starters (index.mjs). They are part of the design studio: in its library while the
// studio is on (settings.design.on, or SLATEBOX_DESIGN=1: ../design/flag.mjs), read at start. An operator who wants the
// studio without them says settings.design.starters.on: false, or SLATEBOX_DESIGN_STARTERS=0 in the environment.
// Off: they are in no gallery, search or tool answer. Turned off again, the next start takes them out of the library;
// a copy someone already opened is theirs and stays. Pure.
import { designOn } from '../design/flag.mjs'

/** env: process.env; settings: Meteor.settings (server side). */
export function designStartersOn(env, settings) {
  if (!designOn(env, settings)) return false
  const said = String(env?.SLATEBOX_DESIGN_STARTERS ?? '').trim().toLowerCase()
  return said ? !['0', 'false', 'off'].includes(said) : settings?.design?.starters?.on !== false
}
