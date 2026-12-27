// "My learning" on the Projects page (Slatebox Learn): the courses this person has started, with how far along they
// are and Continue, and the certificates they earned with when each lapses (View opens its /verify page). Nothing
// shows until they have started one. Read through learn.mine and learn.certificates, the actions tokens call too.
import React, { useEffect, useState } from 'react'
import { Link } from '../../router'
import Box from '@mui/material/Box'
import LinearProgress from '@mui/material/LinearProgress'
import Typography from '@mui/material/Typography'
import MuiLink from '@mui/material/Link'
import learnApi from '../../../api/client/learn'
import { plainColor } from '../../../api/common/svg-values.mjs'
import CertificateMove, { bringAsked, heldMove } from './CertificateMove'

const day = (iso) => new Date(iso).toLocaleDateString('en-US', { dateStyle: 'medium', timeZone: 'UTC' })

export default function MyLearning({ grid }) {
  const [courses, setCourses] = useState([])
  const [certificates, setCertificates] = useState([])
  // library courses taken in the guided player (enrollments: no copy of the course)
  const [taking, setTaking] = useState([])
  // a move of a class account's certificates (CertificateMove): the list is read again after one
  const [moved, setMoved] = useState(0)
  useEffect(() => {
    let live = true
    learnApi.mine().then((a) => { if (live) setCourses(a.courses || []) }, () => {})
    learnApi.player.mine().then((a) => { if (live) setTaking(a.courses || []) }, () => {})
    learnApi.certificates().then((a) => { if (live) setCertificates(a.certificates || []) }, () => {})
    return () => { live = false }
  }, [moved])
  // the newest certificate of each course
  const byCourse = new Map()
  for (const c of certificates) if (!byCourse.has(c.course.projectId)) byCourse.set(c.course.projectId, c)
  // (a step of a certificate move this tab holds shows even before anything was started here)
  if (!courses.length && !certificates.length && !taking.length && !bringAsked() && !heldMove()) return null
  return (
    <Box component="section" aria-labelledby="my-learning" data-my-learning="">
      <Typography id="my-learning" component="h2" variant="h6" sx={{ mb: 1 }}>My learning</Typography>
      <Box sx={{ mb: 1 }}><CertificateMove onMoved={() => setMoved((n) => n + 1)} /></Box>
      <Box sx={grid}>
        {taking.map((c) => (
          // no step in the address: the player picks up from the enrollment itself (its stop and camera)
          <Box key={c.itemId} component={Link} to={`/library/${c.slug}/play`} data-learning-enrollment={c.slug}
            sx={{ display: 'grid', gap: 0.75, p: 2, border: 1, borderColor: 'divider', borderRadius: 2, color: 'text.primary', textDecoration: 'none',
              '&:hover': { borderColor: 'primary.main' }, '&:focus-visible': { outline: '3px solid', outlineColor: 'primary.main' } }}>
            <Typography fontWeight={700} noWrap>{c.title}</Typography>
            <LinearProgress variant="determinate" value={c.percent} aria-label={`${c.percent}% done`} sx={{ height: 6, borderRadius: 3 }} />
            <Typography variant="caption" color="text.secondary">{c.complete ? 'Finished · review your answers' : [`${c.done} of ${c.required} steps done`, c.place?.text, 'Continue'].filter(Boolean).join(' · ')}</Typography>
          </Box>
        ))}
        {courses.map((c) => (
          <Box key={c.projectId} component={Link} to={`/projects/${c.projectId}?tab=course`} data-learning-card={c.projectId}
            sx={{ display: 'grid', gap: 0.75, p: 2, border: 1, borderColor: 'divider', borderRadius: 2, color: 'text.primary', textDecoration: 'none',
              '&:hover': { borderColor: 'primary.main' }, '&:focus-visible': { outline: '3px solid', outlineColor: 'primary.main' } }}>
            <Typography fontWeight={700} noWrap>{c.title}</Typography>
            <LinearProgress variant="determinate" value={c.percent} aria-label={`${c.percent}% done`} sx={{ height: 6, borderRadius: 3 }} />
            <Typography variant="caption" color="text.secondary">
              {[c.complete ? 'Finished' : `${c.done} of ${c.required} steps done`, c.minutesText].filter(Boolean).join(' · ')}
            </Typography>
          </Box>
        ))}
      </Box>
      {byCourse.size > 0 && (
        <Box component="ul" aria-label="My certificates" data-my-certificates="" sx={{ listStyle: 'none', p: 0, m: 0, mt: 1.5, display: 'grid', gap: 0.75 }}>
          {[...byCourse.values()].map((cert) => (
            <Box component="li" key={cert.certificateId} sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
              <Box aria-hidden="true" sx={{ width: 14, height: 14, borderRadius: '50%', bgcolor: plainColor(cert.badge?.color, 'primary.main'), flex: 'none' }} />
              <Typography fontWeight={600}>{cert.badge?.name || cert.course.title}</Typography>
              <Typography variant="body2" color={cert.expired ? 'warning.main' : 'text.secondary'}>
                {cert.expired ? `Lapsed ${day(cert.expiresAt)}: take the course again to renew it` : cert.expiresAt ? `Lapses ${day(cert.expiresAt)}` : `Earned ${day(cert.issuedAt)}`}
              </Typography>
              {cert.movedAway
                ? <Typography variant="body2" color="text.secondary" data-certificate-moved="">Moved to your own account</Typography>
                : <MuiLink href={cert.verifyUrl} target="_blank" rel="noopener" variant="body2">View certificate</MuiLink>}
            </Box>
          ))}
        </Box>
      )}
    </Box>
  )
}
