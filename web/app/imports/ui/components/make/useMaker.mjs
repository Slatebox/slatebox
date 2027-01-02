import { useRef, useState } from 'react'
import { gap, readMake } from '../../../api/common/make/read.mjs'
import { makeOf } from '../../../api/common/make/list.mjs'
import { asksPair } from '../../../api/common/make/pair.mjs'
import { pastedDiagram } from '../../../api/common/pasted-diagram.mjs'
import { tooLongBy } from '../../../api/common/words-limit.mjs'
import { designHere } from '../../../api/common/design/flag.mjs'

/**
 * What a press or Enter does on the page and on the card, once for both. door: useDoor's. do: what each end is there:
 *   say(words)          their own words, made as they are read       board(row)   a working board, at once
 *   hand({make,text})   Slatebox's own turn in the conversation      empty()      an empty slate
 *   both(words, make)   a design and a board in one breath, planned together; null where there is no start conversation
 * Something still missing is asked for in the box, never on another page: { asked } is that question, with the words that go
 * on without an answer.
 */
export default function useMaker({ door, text, inputRef, act }) {
  const [asked, setAsked] = useState(null)
  const skipped = useRef(false)
  const focus = () => requestAnimationFrame(() => inputRef.current?.focus())
  const clear = () => { door.setTag(null); setAsked(null); skipped.current = false; focus() }
  const tag = (row) => { door.setTag(row.id); setAsked(null); skipped.current = false; focus() }
  // too many words are not taken anywhere: the box says so, and the keyboard goes back to it
  const long = Boolean(tooLongBy(text))
  const pick = (row) => {
    if (row.opens === 'empty') return act.empty()
    if (row.opens === 'job') return text.trim() && readMake(text).kinds.includes(row.id) ? long ? focus() : act.say(text.trim(), row.id) : act.board(row)
    if (row.opens === 'entry' || row.opens === 'picture') return act.hand({ make: row.id, text: '' })
    return tag(row)
  }
  const submit = () => {
    if (long) return focus()
    const words = text.trim()
    if (pastedDiagram(words)) return act.say(words)
    const read = readMake(words, { tag: door.tag })
    const row = makeOf(read.kinds[0])
    if (!row && !words) return door.enter === 'empty' ? act.empty() : undefined
    // a design named on a server without them is still a sentence, and goes as one
    if (!row || (row.when === 'designs' && !designHere())) return act.say(words, row?.id)
    if (row.opens === 'job' && !words) return act.board(row)
    if (act.both && asksPair(words, { tag: door.tag })) return act.both(words, row.id)
    const missing = skipped.current ? null : gap(row, read)
    // (what a newsletter tells of is asked in Ask Slatebox, where the answer goes with what was said: useMakeTurn.mjs)
    if (missing && missing.need !== 'story') { door.setTag(row.id); setAsked(missing); focus(); return undefined }
    if (row.opens === 'job' || row.opens === 'steps') return act.say(words, row.id)
    return act.hand({ make: row.id, text: words })
  }
  // A message sent before the app was here (pages/shellHandover.mjs): it stays sent, so what is still missing is asked for in the
  // conversation it opens. → what does it, or null: more words than are read at once, and they belong in the box again.
  const sent = (words, tag = null) => {
    if (tooLongBy(words)) return null
    if (pastedDiagram(words)) return () => act.say(words)
    const read = readMake(words, { tag }), row = makeOf(read.kinds[0])
    if (!row || (row.when === 'designs' && !designHere())) return () => act.say(words, row?.id)
    if (act.both && asksPair(words, { tag })) return () => act.both(words, row.id)
    if (gap(row, read)) return () => act.hand({ make: row.id, text: words, asks: true })
    return row.opens === 'job' || row.opens === 'steps' ? () => act.say(words, row.id) : () => act.hand({ make: row.id, text: words })
  }
  const design = (one) => (long ? focus() : act.design(one))
  return { pick, design, submit, sent, clear, asked, skip: () => { skipped.current = true; submit() }, ready: Boolean(text.trim() || door.tag || door.enter === 'empty') }
}
