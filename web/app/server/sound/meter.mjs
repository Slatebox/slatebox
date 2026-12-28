// What a piece of music costs somebody. It is charged once the piece is on their slate (core.mjs make), and one of the two always
// holds: the piece stays, or nothing was charged. Pure apart from what it is given, so that a test can break the ledger.
//
//   createMusicMeter({ runAIAction, chargeFixed, log }) → (order, make) → what make gave
//     order   { userId, ref, costMicros, model }
//     throws  only when nothing was charged: make failed, or the person can not pay (a refusal, which has a name in `error`)

// (not allOrNothing, whose charges wait until the request ends: by then the piece is on the slate, and a refusal would come too late)
/** One piece is one use of generated media with a fixed price, as a generated picture is: the included amount, then the balance. */
export function createMusicMeter({ runAIAction, chargeFixed, log = null }) {
  return async function meter({ userId, ref, costMicros, model }, make) {
    let kept = null
    try {
      return await runAIAction({ feature: 'presentation-music', kind: 'imageGeneration', userId, estimateMicros: costMicros }, async () => {
        const piece = await make()
        try { await chargeFixed({ ref, kind: 'imageGeneration', costMicros, model }) } catch (error) {
          if (typeof error?.error === 'string') throw error
          // the ledger broke while it was written, and may have the charge already: the piece stays
          log?.warn?.(`[sound] ${ref} may not be charged: ${error?.message}`)
        }
        kept = { piece }
        return piece
      })
    } catch (error) {
      if (!kept) throw error
      log?.warn?.(`[sound] ${ref} was not closed: ${error?.message}`)
      return kept.piece
    }
  }
}
