import { useMemo } from 'react'
import { hiddenNotes } from '../../common/hiddenNotes.mjs'
import { cleanCopy } from './stageCopy.mjs'

/**
 * What the stage may draw of a slate that is open on this page (BasePresent stageJSON): the copy put there last, whoever put
 * it there, without the notes a board hides by now.
 */
export function useCleanStage(slateJSON, slate) {
  const hiddenNow = [...hiddenNotes(slate)].sort().join('\n')
  return useMemo(() => cleanCopy(slateJSON, slate), [slateJSON, slate, hiddenNow]) // eslint-disable-line react-hooks/exhaustive-deps
}
