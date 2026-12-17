// The joiner card as drawn ("Keep what you made here", joiner-keep.mjs), from what JoinerKeepCard knows: no Meteor here,
// so it renders on its own (scripts/joiner-keep-render.test.mjs).
import React from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import BookmarkAdd from '@mui/icons-material/BookmarkAddOutlined'
import { JOINER_WORDS, joinerOffers, joinerStartHref } from '../../api/common/joiner-keep.mjs'
import BalancedCard from './cards/BalancedCard'

const big = { textTransform: 'none', fontWeight: 600, minHeight: 44, justifyContent: 'center' }

/**
 * The card itself, drawn from what the container knows (rendered on its own in scripts/joiner-keep-render.test.mjs).
 * moment: edit | live. canKeep: the server lets this visitor keep the slate. status: ready | keeping | kept | gone.
 */
export default function JoinerKeepView({ moment, canKeep = false, status = 'ready', message = '', armed = false, phone = false, cardRef = null, keepRef = null, onKeep, onStart, onSave, onDismiss }) {
  const offers = joinerOffers({ canKeep: canKeep && status !== 'gone' })
  const kept = status === 'kept'
  const keepTitle = offers.includes('keep') || kept
  // a BalancedCard (card-tokens.mjs): the X inline on the title's first line, the same padding on every side
  return <BalancedCard ref={cardRef} kind="joiner-keep" role="region" aria-label={JOINER_WORDS.label} data-joiner-keep-card={moment}
    data-joiner-keep-armed={armed ? '' : undefined} data-joiner-keep-status={status}
    onKeyDown={(event) => { if (event.key === 'Escape') onDismiss?.() }}
    title={<Typography component="h2" sx={{ font: 'inherit' }}>{kept ? JOINER_WORDS.kept : keepTitle ? JOINER_WORDS.title : JOINER_WORDS.titleStart}</Typography>}
    onClose={onDismiss} closeLabel={JOINER_WORDS.dismiss} closeProps={{ 'data-joiner-keep-dismiss': '' }}
    actions={<Box sx={{ display: 'grid', gap: 1, width: '100%' }}>
      {kept
        ? <>
          <Button variant="contained" fullWidth data-joiner-keep-save="" onClick={onSave} sx={big}>{JOINER_WORDS.save}</Button>
          <Button variant="outlined" fullWidth component="a" href="/" data-joiner-keep-open="" sx={big}>{JOINER_WORDS.open}</Button>
        </>
        : <>
          {offers.includes('keep') && <Button ref={keepRef} variant="contained" fullWidth data-joiner-keep-keep="" startIcon={<BookmarkAdd />}
            disabled={status === 'keeping'} onClick={onKeep} sx={big}>{status === 'keeping' ? JOINER_WORDS.keeping : JOINER_WORDS.keep}</Button>}
          <Button variant={offers.includes('keep') ? 'outlined' : 'contained'} fullWidth component="a" href={joinerStartHref(moment)}
            data-joiner-keep-start="" onClick={onStart} sx={big}>{JOINER_WORDS.start}</Button>
        </>}
      {message && <Typography variant="body2" color="error" role="alert">{message}</Typography>}
    </Box>}
    sx={{
      width: phone ? 'calc(100vw - 32px)' : 320, maxWidth: 'min(100%, calc(100vw - 16px))',
      // no press lands until it is armed: a click aimed at the canvas as it slid in
      pointerEvents: armed ? 'auto' : 'none',
      animation: 'sbJoinerKeepIn .22s ease-out',
      '@keyframes sbJoinerKeepIn': { from: { opacity: 0, transform: 'translateY(8px)' }, to: { opacity: 1, transform: 'none' } },
      '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
      '@media print': { display: 'none' },
    }}>
    <Box component="span" role={kept ? 'status' : undefined}>{kept ? JOINER_WORDS.keptBody : keepTitle ? JOINER_WORDS.body : JOINER_WORDS.bodyStart}</Box>
  </BalancedCard>
}
