// What the meter says when today's free amount is used up, in the language it was asked in (api/common/used-up-words.mjs). The table comes when
// the first such line is shown, and the line waits for it (its room is kept); without it the line stays as the server said it.
import React, { useEffect, useState } from 'react'

const WAITS_MS = 1500

/** message: the server's own words; asked: what they had written. */
export default function RefusalWords({ message, asked }) {
  const [said, setSaid] = useState(null)
  useEffect(() => {
    if (!asked || !message) return undefined
    let here = true
    const say = (next) => { if (here) { here = false; setSaid({ of: message, ...next }) } }
    const timer = setTimeout(() => say({ words: message }), WAITS_MS)
    import('../../api/common/used-up-words.mjs').then(({ refusalFor, requestLanguage }) => {
      const words = refusalFor(message, asked)
      say({ words, ...(words !== message && { lang: requestLanguage(asked) }) })
    }).catch(() => say({ words: message }))
    return () => { here = false; clearTimeout(timer) }
  }, [message, asked])
  if (!asked || !message) return message ?? null
  const now = said?.of === message ? said : null
  return <span lang={now?.lang} style={now ? undefined : { visibility: 'hidden' }}>{now?.words ?? message}</span>
}
