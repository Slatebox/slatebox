// Three featured quick runs (featured-quick-runs.mjs): on the library page (All and Courses, not while searching) and
// on the start page under "Learn something". Each card opens its course's quick run at once
// (/library/<slug>/play?run=quick): no course page in between. Nothing is drawn when the catalog has none (no dead
// control). The catalog is read through courses.catalog, the same read the MCP tools and the site use.
import React, { useEffect, useState } from 'react'
import { Link } from '../../router'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import PlayArrowRoundedIcon from '@mui/icons-material/PlayArrowRounded'
import coursesApi from '../../../api/client/courses'
import { QUICK_RUNS_WORDS, featuredQuickRuns, quickRunLabel } from '../../../api/common/learn/featured-quick-runs.mjs'
import { plainColors } from '../../../api/common/svg-values.mjs'

const FALLBACK = { bg: '#15110e', bg2: '#2b2119', ink: '#f6efe3', accent: '#e8b765', muted: '#cbbca5' }

/** The featured quick runs, read once: { runs, settled }. A failed read settles with none. */
export function useFeaturedQuickRuns() {
  const [state, setState] = useState({ runs: [], settled: false })
  useEffect(() => {
    let live = true
    coursesApi.catalog({ limit: 24 })
      .then((out) => { if (live) setState({ runs: featuredQuickRuns(out?.courses), settled: true }) },
        () => { if (live) setState({ runs: [], settled: true }) })
    return () => { live = false }
  }, [])
  return state
}

/** The cards. `surface` names the page (library, start); `heading` false leaves the heading to the page. */
export function QuickRunCards({ runs, surface, heading = true }) {
  if (!runs?.length) return null
  const headingId = `quick-runs-${surface}`
  return (
    <Box component="section" aria-labelledby={headingId} data-quick-runs={surface} sx={{ mb: 3 }}>
      <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 2, mb: 0.5, flexWrap: 'wrap' }}>
        <Typography id={headingId} component="h2" variant={heading ? 'h6' : 'subtitle1'} sx={{ fontWeight: 700 }}>{QUICK_RUNS_WORDS.heading}</Typography>
        <Box component={Link} to="/library?kind=course" data-quick-runs-all="" sx={{ fontSize: 14, fontWeight: 600, color: 'primary.main' }}>{QUICK_RUNS_WORDS.more}</Box>
      </Box>
      <Typography sx={{ fontSize: 14, color: 'text.secondary', mb: 1.5 }}>{QUICK_RUNS_WORDS.line}</Typography>
      <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, minmax(0, 1fr))' } }}>
        {runs.map((run) => {
          const p = { ...FALLBACK, ...plainColors(run.palette) }
          return (
            <Box
              key={run.slug}
              component={Link}
              to={run.href}
              aria-label={quickRunLabel(run)}
              data-quick-run={run.slug}
              sx={{
                display: 'grid', gridTemplateColumns: '1fr auto', alignItems: 'center', columnGap: 1.5, minHeight: 88,
                px: 2, py: 1.75, borderRadius: 3, textDecoration: 'none', color: p.ink,
                background: `radial-gradient(120% 140% at 100% 0%, ${p.bg2} 0%, ${p.bg} 62%)`,
                boxShadow: '0 1px 2px rgba(0,0,0,0.18)', transition: 'transform 160ms ease, box-shadow 160ms ease',
                '&:hover': { transform: 'translateY(-1px)', boxShadow: '0 8px 22px rgba(0,0,0,0.24)' },
                '&:focus-visible': { outline: `3px solid ${p.accent}`, outlineOffset: 2 },
                '@media (prefers-reduced-motion: reduce)': { transition: 'none', '&:hover': { transform: 'none' } },
              }}
            >
              <Box sx={{ minWidth: 0 }}>
                <Typography component="p" sx={{ fontWeight: 700, fontSize: 16, lineHeight: 1.25, color: p.ink, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{run.title}</Typography>
                <Typography component="p" sx={{ fontSize: 13, fontWeight: 600, color: p.accent, mt: 0.5 }}>{QUICK_RUNS_WORDS.offer}</Typography>
              </Box>
              <Box aria-hidden="true" sx={{ width: 40, height: 40, borderRadius: '50%', display: 'grid', placeItems: 'center', bgcolor: p.accent, color: p.bg }}>
                <PlayArrowRoundedIcon />
              </Box>
            </Box>
          )
        })}
      </Box>
    </Box>
  )
}

/**
 * The space the three cards take, held while the read is out (grey shells) and kept, blank, when the catalog has no
 * quick runs (a self-host with none), so the page never moves when the read settles. Nothing in it is a control.
 */
function QuickRunsSpace({ surface, empty }) {
  return (
    <Box aria-hidden="true" data-quick-runs-waiting={empty ? undefined : surface} data-quick-runs-empty={empty ? surface : undefined} sx={{ mb: 3 }}>
      <Box sx={{ height: 32, mb: 0.5 }} />
      <Box sx={{ height: { xs: 40, sm: 20 }, mb: 1.5 }} />
      <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, minmax(0, 1fr))' } }}>
        {[0, 1, 2].map((i) => <Box key={i} sx={{ minHeight: 88, borderRadius: 3, bgcolor: empty ? 'transparent' : 'action.hover' }} />)}
      </Box>
    </Box>
  )
}

/**
 * Reads and draws them (the start page; the library page reads them itself so its first draw holds them). While the
 * read is out, three empty shells hold their place, so the cards arriving never push the page down; a catalog with
 * none keeps the same space blank, so nothing below jumps up either.
 */
export default function QuickRuns({ surface }) {
  const { runs, settled } = useFeaturedQuickRuns()
  if (!settled) return <QuickRunsSpace surface={surface} />
  if (!runs.length) return <QuickRunsSpace surface={surface} empty />
  return <QuickRunCards runs={runs} surface={surface} />
}
