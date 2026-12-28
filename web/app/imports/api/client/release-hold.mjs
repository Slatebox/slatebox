// What only a screen knows it holds, and a reload would lose: a preview waiting for Keep, a step already filled in, a
// secret shown once, an upload on its way. While anything is held, a page does not load a newer release by itself
// (release-reload.js); its notice's button still does, when the person asks for it. No Meteor (release-reload.test.mjs).
import { useEffect } from 'react'

const held = new Set()
const staged = new Set() // somebody is being shown something: nothing is said over it either

/** Hold the page; call the returned function to let go. */
export function holdRelease(where = held) {
  const one = {}
  where.add(one)
  return () => { where.delete(one) }
}

export const releaseHeld = () => held.size > 0
export const stageHeld = () => staged.size > 0

/** Held while `on`, and never after the screen has gone. */
export function useReleaseHold(on) {
  const holding = Boolean(on)
  useEffect(() => (holding ? holdRelease() : undefined), [holding])
}

/** The same for a talk that is followed or recorded here: the page is a stage (release-reload.mjs `showing`). */
export function useStageHold(on = true) {
  const holding = Boolean(on)
  useEffect(() => (holding ? holdRelease(staged) : undefined), [holding])
}

/** The same, as an element: for a screen that knows only further down, past an early return, whether it holds anything. */
export function ReleaseHold({ on }) {
  useReleaseHold(on)
  return null
}
