// The joiner card as drawn ("Keep what you made here", joiner-keep.mjs), from what JoinerKeepCard knows: no Meteor here,
// so it renders on its own (scripts/joiner-keep-render.test.mjs).
import React from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import Paper from '@mui/material/Paper'
import Typography from '@mui/material/Typography'
import CloseIcon from '@mui/icons-material/Close'
import BookmarkAdd from '@mui/icons-material/BookmarkAddOutlined'
import { JOINER_WORDS, joinerOffers, joinerStartHref } from '../../api/common/joiner-keep.mjs'

const big = { textTransform: 'none', fontWeight: 600, minHeight: 44, justifyContent: 'center' }

/**
 * The card itself, drawn from what the container knows (rendered on its own in scripts/joiner-keep-render.test.mjs).
 * moment: edit | live. canKeep: the server lets this visitor keep the slate. status: ready | keeping | kept | gone.
 */
export default function JoinerKeepView({ moment, canKeep = false, status = 'ready', message = '', armed = false, phone = false, cardRef = null, keepRef = null, onKeep, onStart, onSave, onDismiss }) {
  const offers = joinerOffers({ canKeep: canKeep && status !== 'gone' })
  const kept = status === 'kept'
  const keepTitle = offers.includes('keep') || kept
  return (
    <Paper ref={cardRef} elevation={6} role="region" aria-label={JOINER_WORDS.label} data-joiner-keep-card={moment}
      data-joiner-keep-armed={armed ? '' : undefined} data-joiner-keep-status={status}
      onKeyDown={(event) => { if (event.key === 'Escape') onDismiss?.() }}
      sx={{
        position: 'relative', width: phone ? 'calc(100vw - 32px)' : 320, maxWidth: 'min(100%, calc(100vw - 16px))',
        p: 2, pr: 5, borderRadius: 2, borderLeft: 4, borderColor: 'primary.main', boxSizing: 'border-box',
        // no press lands until it is armed: a click aimed at the canvas as it slid in
        pointerEvents: armed ? 'auto' : 'none',
        animation: 'sbJoinerKeepIn .22s ease-out',
        '@keyframes sbJoinerKeepIn': { from: { opacity: 0, transform: 'translateY(8px)' }, to: { opacity: 1, transform: 'none' } },
        '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
        '@media print': { display: 'none' },
      }}>
      <IconButton size="small" aria-label={JOINER_WORDS.dismiss} data-joiner-keep-dismiss="" onClick={onDismiss}
        sx={{ position: 'absolute', top: 4, right: 4, width: 36, height: 36 }}>
        <CloseIcon fontSize="small" />
      </IconButton>
      <Typography variant="subtitle1" component="h2" sx={{ fontWeight: 700, lineHeight: 1.3 }}>
        {kept ? JOINER_WORDS.kept : keepTitle ? JOINER_WORDS.title : JOINER_WORDS.titleStart}</Typography>
      <Typography
        variant="body2"
        role={kept ? 'status' : undefined}
        sx={{
          color: "text.secondary",
          mt: .5
        }}>
        {kept ? JOINER_WORDS.keptBody : keepTitle ? JOINER_WORDS.body : JOINER_WORDS.bodyStart}</Typography>
      <Box sx={{ display: 'grid', gap: 1, mt: 1.5 }}>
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
      </Box>
    </Paper>
  );
}
