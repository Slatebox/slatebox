import React, { useEffect, useMemo, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import ButtonBase from '@mui/material/ButtonBase'
import Typography from '@mui/material/Typography'
import { roveCards } from '../../common/roveCards.mjs'
import { loadStarter, startersFit, wordStarter } from '../../../api/common/make/starters.mjs'
import { CARD_SX } from './MakeTile'
import { OWN } from './art'
import StarterPage from './StarterPage'

/** The design just picked, large and in sight while its slate is made: what opens is what was pressed. */
function Opening({ title, page }) {
  const { width, height } = page.shape
  return <Box component="main" sx={{ minHeight: '100svh', bgcolor: 'background.default', color: 'text.primary', display: 'grid', placeItems: 'center', alignContent: 'center', gap: 2, p: 3 }}>
    <Box sx={{ width: `min(86vw, 520px, ${Math.round((68 * width) / height)}svh)`, boxShadow: '0 2px 6px rgb(20 40 30 / 16%), 0 18px 50px rgb(20 40 30 / 18%)' }}><StarterPage page={page} label={title} /></Box>
    <Typography role="status" sx={{ color: 'text.secondary', fontSize: 16 }}>Opening your design</Typography>
  </Box>
}

const MATS = ['#e6ecdf', '#f3e7da', '#e3e9f0', '#efe4ea']
/**
 * The finished designs of a kind in the words said so far, drawn again as they type. Pressing one opens it filled: no agent.
 * onDraw: the last card, one drawn for them from their words, a peer of the others (it does what Make it does).
 */
export default function MakeStarters({ make, text = '', onPick, onDraw = null, cols, gap = 1, big = false }) {
  const { said, names } = useMemo(() => startersFit(make, text), [make, text])
  const [loaded, setLoaded] = useState({})
  useEffect(() => {
    let live = true
    for (const name of names) if (!loaded[name]) loadStarter(name).then((starter) => { if (live && starter) setLoaded((all) => ({ ...all, [name]: starter })) }).catch(() => { /* the others show */ })
    return () => { live = false }
  }, [names.join()]) // eslint-disable-line react-hooks/exhaustive-deps
  const made = useMemo(() => Object.fromEntries(names.filter((name) => loaded[name]).map((name) => [name, wordStarter(loaded[name], make, said)])), [names, loaded, make, said])
  const buttons = useRef([])
  const [active, setActive] = useState(0)
  const count = names.length + (onDraw ? 1 : 0)
  buttons.current.length = count
  return <Box component="ul" aria-label="Ready to change" data-make-starters={make} sx={{ listStyle: 'none', p: 0, m: 0, display: 'grid', gridTemplateColumns: cols, gap, gridAutoRows: '1fr' }}>
    {names.map((name, index) => {
      const one = made[name]
      const page = one && (one.starter.pages.find(({ shape }) => shape.id === one.page) ?? one.starter.pages[0])
      const wide = page && page.shape.width > page.shape.height
      return <Box component="li" key={name} sx={{ minWidth: 0 }}>
        <ButtonBase ref={(node) => { buttons.current[index] = node }} disabled={!one} data-make-starter={name} data-filled={one?.filled ? '' : undefined} tabIndex={index === Math.min(active, count - 1) ? 0 : -1}
          onFocus={() => setActive(index)} onKeyDown={(event) => roveCards(event, buttons.current, index, setActive)} onClick={() => onPick({ name, ...one, picture: <Opening title={one.starter.title} page={page} /> })}
          aria-label={one ? `${one.starter.title}${one.filled ? ', in your words' : ''}. Open it` : 'A design is on its way'} sx={{ ...CARD_SX, p: big ? 1 : .75 }}>
          <Box sx={{ aspectRatio: '1', borderRadius: '8px', display: 'grid', placeItems: 'center', bgcolor: MATS[index % MATS.length], overflow: 'hidden', flex: 'none' }}>
            {page && <Box sx={{ width: wide ? '84%' : `${Math.min(80, 84 * (page.shape.width / page.shape.height))}%`, boxShadow: '0 1px 2px rgb(20 40 30 / 16%), 0 8px 20px rgb(20 40 30 / 16%)' }}><StarterPage page={page} /></Box>}
          </Box>
          <Typography component="span" sx={{ display: 'block', px: big ? .75 : .5, pt: big ? 1 : .75, pb: big ? .75 : .25, fontWeight: 700, fontSize: big ? { xs: 14, sm: 15 } : 13, lineHeight: 1.3 }}>{one?.starter.title ?? '\u00a0'}</Typography>
        </ButtonBase>
      </Box>
    })}
    {onDraw && <Box component="li" sx={{ minWidth: 0 }}>
      <ButtonBase ref={(node) => { buttons.current[names.length] = node }} data-make-draw="" tabIndex={active >= names.length ? 0 : -1} onFocus={() => setActive(names.length)}
        onKeyDown={(event) => roveCards(event, buttons.current, names.length, setActive)} onClick={onDraw} aria-label="One of your own. Slatebox draws it from your words" sx={{ ...CARD_SX, p: big ? 1 : .75 }}>
        <Box aria-hidden="true" sx={{ aspectRatio: '1', borderRadius: '8px', overflow: 'hidden', lineHeight: 0, flex: 'none' }}>{OWN}</Box>
        <Typography component="span" sx={{ display: 'block', px: big ? .75 : .5, pt: big ? 1 : .75, pb: big ? .75 : .25, fontWeight: 700, fontSize: big ? { xs: 14, sm: 15 } : 13, lineHeight: 1.3 }}>One of your own</Typography>
      </ButtonBase>
    </Box>}
  </Box>
}
