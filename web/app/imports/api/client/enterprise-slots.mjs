// Where the browser half of the enterprise/ code plugs into the MIT app. The app
// leaves named slots (<EnterpriseSlot name="..."/>, imports/ui/common/EnterpriseSlot.jsx); where
// enterprise code runs (Slatebox Cloud, and every self-hosted install whose build carries it: the
// server says so in settings.public.enterprise), client/enterprise.js loads
// enterprise/client with import() (its own chunk, never part of the first load) and its
// register(api, context) fills slots. Where it does not run the chunk is never requested and every
// slot renders nothing.
import { editionOf, enterpriseState } from '../common/edition.mjs'

export function createSlots() {
  const components = new Map()
  const listeners = new Set()
  // Limits on what this page has (api/client/outside-apps.mjs): each names the only slots it leaves.
  const limits = new Map()
  const left = (name) => [...limits.values()].every((names) => names.includes(name))
  const notify = () => listeners.forEach((listener) => listener())
  // where loading the enterprise module stands: idle (not asked yet), loading, loaded, or off (locked here,
  // missing from this build, or it failed), so a page can wait instead of saying it is not here
  let status = 'idle'
  return {
    status: () => status,
    setStatus(next) {
      if (status === next) return
      status = next
      notify()
    },
    api: Object.freeze({
      fill(name, component) {
        if (typeof name !== 'string' || !name) throw new Error('enterprise: a slot needs a name')
        if (components.has(name)) throw new Error(`enterprise: slot ${name} is filled twice`)
        components.set(name, component)
        notify()
      },
    }),
    get: (name) => (left(name) && components.get(name)) || null,
    // names: the only slots left while this limit stands, whatever fills the others now or later; null lifts it
    limit(key, names) {
      if ((limits.get(key) ?? null) === (names ?? null)) return
      if (names) limits.set(key, names)
      else limits.delete(key)
      notify()
    },
    limited: () => limits.size > 0,
    // The server answered enterprise_locked (Cloud's key ended while it ran): every slot empties for the
    // rest of this page's life, so nothing offers what the server now refuses. True when it did.
    lockIfRefused(error) {
      if (error?.error !== 'enterprise_locked' && error?.code !== 'enterprise_locked') return false
      if (components.size) {
        components.clear()
        notify()
      }
      return true
    },
    names: () => [...components.keys()],
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

export const enterpriseSlots = createSlots()

/**
 * Loads the enterprise browser module where the server says enterprise code is unlocked.
 * @param {{ settings: object, load: () => Promise<object>, slots?: ReturnType<typeof createSlots> }} options
 */
export async function loadEnterpriseClient({ settings, load, slots = enterpriseSlots }) {
  const edition = editionOf(settings)
  const state = enterpriseState(settings)
  const done = (status, out) => { slots.setStatus?.(status); return out }
  if (!state.unlocked) return done('off', { edition, loaded: false, reason: 'locked' })
  slots.setStatus?.('loading')
  let mod
  try {
    mod = await load()
  } catch {
    return done('off', { edition, loaded: false, reason: 'missing' })
  }
  if (typeof mod?.register !== 'function') return done('off', { edition, loaded: false, reason: 'stub' })
  try {
    mod.register(slots.api, { edition, via: state.via, features: state.features, agentInvite: state.features.includes('agents.invite') })
  } catch (error) {
    slots.setStatus?.('off')
    throw error
  }
  return done('loaded', { edition, loaded: true })
}

/** Whether the enterprise module may still fill slots on this page (the server unlocks it and it has not settled). */
export function enterpriseStillLoading(settings, slots = enterpriseSlots) {
  return enterpriseState(settings).unlocked && ['idle', 'loading'].includes(slots.status())
}
