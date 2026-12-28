// Work that may open only some web addresses: what is made from a file somebody attached opens none but those the person wrote
// (exec/addresses.mjs). Held around the work, and asked by the one fetch every reader of an address goes through
// (safe-fetch.mjs), so it does not matter in what form, or inside what, an address got there. Pure Node, no Meteor.
import { AsyncLocalStorage } from 'node:async_hooks'

const held = new AsyncLocalStorage()
export const ONLY_THEIRS = 'Only an address the person wrote themselves can be opened here. Do without it, or ask them to paste it.'

/** work(), with only the addresses may(address) says yes to; may null: any. */
export const withinAddresses = (may, work) => (may ? held.run(may, work) : work())
export const mayOpen = (address) => held.getStore()?.(address) !== false
