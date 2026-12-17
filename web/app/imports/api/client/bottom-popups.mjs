// The foot of the screen's one owner, live (imports/api/common/bottom-popups.mjs says whose turn it is). A popup that
// wants to show calls useBottomTurn(kind, wanted) and draws only while it answers true; while it waits it stays mounted
// with its own state, and shows again once the popup above it goes. Counted per kind, so two of a kind (two growth
// cards) hold one turn between them.
import { useLayoutEffect, useSyncExternalStore } from 'react'
import { mayShow } from '../common/bottom-popups.mjs'

const wanting = new Map() // kind → how many mounted popups of that kind want a turn now
const listeners = new Set()
let snapshot = []

function changed() {
  snapshot = [...wanting.keys()].filter((kind) => wanting.get(kind) > 0)
  for (const listener of listeners) listener()
}

/** Asks for a turn for `kind`. → release (call it once, when it no longer wants one). */
export function wantBottomTurn(kind) {
  wanting.set(kind, (wanting.get(kind) || 0) + 1)
  changed()
  let done = false
  return () => {
    if (done) return
    done = true
    wanting.set(kind, Math.max(0, (wanting.get(kind) || 1) - 1))
    changed()
  }
}

/** The kinds that want a turn now. */
export const bottomWanting = () => snapshot

const subscribe = (listener) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Whether `kind` may show now; while `wanted`, it holds its place in the queue. */
export function useBottomTurn(kind, wanted = true) {
  const up = useSyncExternalStore(subscribe, bottomWanting, bottomWanting)
  useLayoutEffect(() => (wanted ? wantBottomTurn(kind) : undefined), [kind, wanted])
  return mayShow(kind, up)
}
