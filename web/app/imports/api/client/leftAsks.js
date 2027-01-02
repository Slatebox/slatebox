// What this page asked the agent for and waits for, by slate, so that Stop reaches the server while it still works (server/metering/left-asks.mjs).
// By slate and not by chat: one chat may take the place of another while the answer is on its way (useHandOver.js).
import { Random } from 'meteor/random'
import { sendApart } from './leaveSave.js'

const waiting = new Map() // shareId → the names of what is on its way

/** call(name) asks, and can be stopped until it is answered. name: one it has already (view.lands). */
export async function askNamed(shareId, call, name = Random.id()) {
  const names = waiting.get(shareId) ?? waiting.set(shareId, new Set()).get(shareId)
  names.add(name)
  try { return await call(name) } finally { names.delete(name) }
}

/** They pressed Stop: what was not answered yet makes nothing, and is not counted. */
export function leaveAsks(shareId) {
  for (const ask of waiting.get(shareId) ?? []) sendApart('asks.leave', { ask })
}
