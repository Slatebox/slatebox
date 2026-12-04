// "Continue where you left off": the library courses this person (a member or a guest) started and has not finished,
// each a card in its era's colors naming the era and the stop they left, opening the player right there (the player
// picks up from the enrollment: the stop and the camera, on any device). Shown in Library, in My slates and, for its
// own course, on the course page; nothing at all until there is a place to continue from (no dead control).
// Read through learn.myEnrollments (learnApi.player.mine), the action tokens, MCP and the CLI call too.
import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { Link } from '../../router'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import PlayArrowRoundedIcon from '@mui/icons-material/PlayArrowRounded'
import learnApi from '../../../api/client/learn'
import { continueEntries, continueLabel } from '../../../api/common/learn/course-continue.mjs'

const FALLBACK = { bg: '#15110e', bg2: '#2b2119', ink: '#f6efe3', accent: '#e8b765', muted: '#cbbca5' }

/** The cards, drawn from entries (continueEntries): the part a page and a preview share. */
export function ContinueCards({ entries, surface, heading = 'Continue where you left off', compact = false }) {
  if (!entries.length) return null
  const headingId = `continue-${surface}`
  return (
    <Box component="section" aria-labelledby={headingId} data-continue-courses={surface} sx={{ mb: compact ? 0 : 3 }}>
      {!compact && <Typography id={headingId} component="h2" variant="h6" sx={{ mb: 1 }}>{heading}</Typography>}
      {compact && <Typography id={headingId} component="h2" sx={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>{heading}</Typography>}
      <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', sm: 'repeat(auto-fill, minmax(360px, 1fr))' } }}>
        {entries.map((e) => {
          const p = { ...FALLBACK, ...(e.palette || {}) }
          return (
            <Box
              key={e.itemId}
              component={Link}
              to={e.to}
              aria-label={continueLabel(e)}
              data-continue-entry={e.slug}
              sx={{
                position: 'relative', overflow: 'hidden', display: 'grid', gridTemplateColumns: '1fr auto', alignItems: 'center', columnGap: 2,
                px: 2.5, pt: 2, pb: 2.75, borderRadius: 3, textDecoration: 'none', color: p.ink,
                background: `radial-gradient(120% 140% at 100% 0%, ${p.bg2} 0%, ${p.bg} 62%)`,
                boxShadow: '0 1px 2px rgba(0,0,0,0.18)', transition: 'transform 160ms ease, box-shadow 160ms ease',
                '&:hover': { transform: 'translateY(-1px)', boxShadow: '0 8px 22px rgba(0,0,0,0.24)' },
                '&:focus-visible': { outline: `3px solid ${p.accent}`, outlineOffset: 2 },
                '@media (prefers-reduced-motion: reduce)': { transition: 'none', '&:hover': { transform: 'none' } },
              }}
            >
              <Box sx={{ minWidth: 0 }}>
                <Typography component="p" sx={{ fontFamily: '"JetBrains Mono", ui-monospace, monospace', fontSize: 11, letterSpacing: '0.14em', textTransform: 'uppercase', color: p.muted, mb: 0.75 }} noWrap>
                  {[e.span, e.step].filter(Boolean).join(' · ') || 'Continue'}
                </Typography>
                <Typography component="p" sx={{ fontWeight: 700, fontSize: 18, lineHeight: 1.25, color: p.ink }} noWrap>{e.title}</Typography>
                <Typography component="p" data-continue-place="" sx={{ fontSize: 14, lineHeight: 1.35, color: p.muted, mt: 0.5, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                  {e.era && <Box component="span" sx={{ color: p.accent, fontWeight: 600 }}>{e.era}</Box>}
                  {e.era && e.stop ? ' · ' : ''}{e.stop || (!e.era ? e.line : '')}
                </Typography>
              </Box>
              <Box aria-hidden="true" sx={{ width: 48, height: 48, borderRadius: '50%', display: 'grid', placeItems: 'center', bgcolor: p.accent, color: p.bg, boxShadow: `0 0 0 6px ${p.accent}22` }}>
                <PlayArrowRoundedIcon />
              </Box>
              <Box aria-hidden="true" sx={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 4, bgcolor: 'rgba(255,255,255,0.10)' }}>
                <Box data-continue-along={e.along} sx={{ width: `${Math.max(2, e.along)}%`, height: '100%', bgcolor: p.accent }} />
              </Box>
            </Box>
          )
        })}
      </Box>
    </Box>
  )
}

/**
 * The entries for this page: `surface` names where they are (library, my-slates, course), `itemId` keeps only that
 * course (its page), `limit` caps them.
 */
export default function ContinueCourses({ surface, itemId = null, limit = 3, compact = false }) {
  const userId = useTracker(() => Meteor.userId(), [])
  const [courses, setCourses] = useState([])
  useEffect(() => {
    setCourses([])
    if (!userId) return undefined
    let live = true
    learnApi.player.mine().then((out) => { if (live) setCourses(out?.courses || []) }, () => {})
    return () => { live = false }
  }, [userId])
  const entries = continueEntries(courses, { itemId, limit })
  if (!entries.length) return null
  return <ContinueCards entries={entries} surface={surface} compact={compact} />
}
