import { useEffect, useState } from 'react'
import { askDraft, dropAskDraft } from '../../api/client/ask-draft.mjs'

/**
 * The words in Ask Slatebox's field, which begins with those kept for this slate (a link's, or typed before signing in).
 * They are let go of once the field stands: React may throw a first drawing away and begin again, and words taken out while it drew were lost with it.
 */
export function useAskDraft(shareId) {
  const [words, setWords] = useState(() => askDraft(shareId)), [first] = useState(words)
  useEffect(() => { dropAskDraft(shareId, first) }, [])
  return [words, setWords]
}
