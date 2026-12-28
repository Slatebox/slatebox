import React, { useEffect, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import { useReleaseHold } from '../../api/client/release-hold.mjs'
import ChatTurn from './ChatTurn'
import { joined } from './useChatFiles'
import { PANE_WORDS } from '../../api/common/ask-pane.mjs'

/**
 * What the person sent while something was being made or kept: shown at once under the talk, and it goes when that is done.
 * blocked: something is still being done; refused: what was being done was refused, so the words are the person's again;
 * send(text, batch); setText: the box's own; input: its ref. → { hold(text, batch), giveBack(): what they were about is gone, so the words are in the box again,
 * turn: what is drawn at the end of the list }
 */
export default function useNextWords({ blocked, refused, send, setText, input }) {
  const [next, setNext] = useState(null)
  useReleaseHold(next)
  const back = (words) => { setText((now) => [words.text, now].filter((value) => value.trim()).join('\n')); words.batch?.back(); setNext(null) }
  useEffect(() => {
    if (!next || blocked) return
    if (refused) { back(next); return }
    setNext(null)
    send(next.text, next.batch)
  }, [next, blocked, refused])
  return {
    giveBack: () => { if (next) back(next) },
    hold: (text, batch = null) => setNext((was) => (was ? { text: [was.text, text].filter(Boolean).join('\n'), batch: joined(was.batch, batch) } : { text, batch })),
    turn: next && <ChatTurn who="you" data-next-words="" after={<Box sx={{ display: 'flex', alignItems: 'center', gap: .5, typography: 'caption', color: 'text.secondary' }}>{PANE_WORDS.next}
      <Button size="small" onClick={() => { back(next); requestAnimationFrame(() => input.current?.focus()) }}>{PANE_WORDS.takeBack}</Button></Box>}>{next.text || next.batch?.names}</ChatTurn>,
  }
}
