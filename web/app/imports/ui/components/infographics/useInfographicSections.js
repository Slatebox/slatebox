// The canvas side of an infographic's sections (infographicSections.js), loaded when it is first needed: on the
// first local change to a slate that holds an infographic record. The listener brings the infographic compiler and
// its art, the largest part of the app no other slate needs (2026-12-06 first-load fix). Changes made while it
// loads wait and are followed in order, so nothing a person does is dropped.
import { useMemo, useRef } from 'react'

// contract.mjs SLATE_KEY: where a slate keeps its infographic record (scripts/first-load.test.mjs keeps them equal).
export const RECORD_KEY = 'infographic'
const loadSections = () => import('./infographicSections')

/**
 * { onPackage(pkg) } for one slate, like createInfographicSections, without loading it until a change reaches a
 * slate that holds a record (without one the listener ignores every change anyway).
 */
export function lazyInfographicSections({ getSlate, onConfirm = null, load = loadSections } = {}) {
  let real = null
  let loading = null
  const early = []
  return {
    onPackage(pkg) {
      if (real) return real.onPackage(pkg)
      if (!pkg?.type || !getSlate()?.options?.[RECORD_KEY]) return Promise.resolve()
      early.push(pkg)
      loading ??= load().then(async ({ createInfographicSections }) => {
        const listener = createInfographicSections({ getSlate, onConfirm })
        // Changes that arrive while these are followed join the queue: the order is kept.
        while (early.length) await listener.onPackage(early.shift())
        real = listener
      }).catch((error) => {
        loading = null
        early.length = 0
        console.error('The infographic could not follow that change:', error)
      })
      return loading
    },
  }
}

/**
 * The listener for the canvas's slate (a ref to the live slate). Canvas.jsx hands it every local
 * change package: infographicSections.onPackage(pkg).
 */
export default function useInfographicSections(slateRef, { onConfirm = null } = {}) {
  const confirmRef = useRef(onConfirm)
  confirmRef.current = onConfirm
  return useMemo(() => lazyInfographicSections({
    getSlate: () => slateRef.current,
    onConfirm: (ask) => confirmRef.current?.(ask),
  }), [slateRef])
}
