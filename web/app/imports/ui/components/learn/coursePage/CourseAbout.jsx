import React from 'react'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import Link from '@mui/material/Link'
import { minutesText } from '../../../../api/common/learn/course-model.mjs'
import { authorLine, licenseLine, versionLine } from '../../library/gallery/galleryCopy.mjs'
import { factSources, scriptArtifacts } from './courseCounts.mjs'
import { ARTIFACT_WORDS } from '../../../../api/common/learn/course-script.mjs'
import { LIBRARY_COURSE_PRE_READS } from '../../../../api/common/learn/library-courses/pre-reads.mjs'

const LEVEL_WORDS = { intro: 'Introductory', core: 'Core', advanced: 'Advanced' }
const PRE_READ_WORDS = { presentation: 'Presentation', course: 'Course' }

const sectionTitle = (id, text, fonts) => (
  <Typography component="h2" id={id} sx={{ fontFamily: fonts.display, fontWeight: 700, fontSize: { xs: 22, md: 26 }, mb: 1.5, mt: 4, '&:first-of-type': { mt: 0 } }}>{text}</Typography>
)

/** Every credit a script records (the course's own: faces and art; each step's; each video's), once each: a video's
 * step credit and its media share one address, so a link is credited once. */
function scriptCredits(script) {
  const seen = new Set()
  const out = []
  const add = (credit) => {
    if (!credit?.what) return
    const key = credit.url || `${credit.what}|${credit.who || ''}`
    if (seen.has(key)) return
    seen.add(key)
    out.push(credit)
  }
  for (const credit of script?.credits || []) add(credit)
  for (const step of script?.steps || []) {
    for (const credit of step.credits || []) add(credit)
    if (step.kind === 'video' && step.media) add({ what: step.media.title, who: step.media.publisher, license: step.media.credit || 'Official embed', url: step.media.url })
  }
  return out
}

/**
 * The About tab: what the course is, what it earns, how long it takes, its version and license, the artifacts it
 * cites (each a citation: title, authors or org, date, venue and link), every credit (videos, art and icons), and the
 * pages its facts come from.
 */
export default function CourseAbout({ award, item, version, content, script, look }) {
  const course = content?.course || {}
  // a course its author made from their own posts, notes or slates says so ("Based on <title> by <author>")
  const basedOn = (Array.isArray(course.basedOn) ? course.basedOn : Array.isArray(item?.course?.basedOn) ? item.course.basedOn : []).slice(0, 5)
  const { fonts } = look
  const artifacts = [...new Map(scriptArtifacts(script).map((a) => [a.url, a])).values()]
  const credits = scriptCredits(script)
  const sources = factSources(content)
  // a library course's pre-reads, by library slug: a self-hosted copy links its own copies
  const preReads = (item?.origin === 'builtin' && LIBRARY_COURSE_PRE_READS[item.slug]) || []
  return (
    <Box data-course-about="" sx={{ display: 'grid', gap: { xs: 3, md: 6 }, gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 2fr) minmax(260px, 1fr)' }, alignItems: 'start' }}>
      <Box sx={{ minWidth: 0 }}>
        {sectionTitle('about-what', 'About this course', fonts)}
        <Typography sx={{ fontFamily: fonts.text, fontSize: { xs: 17, md: 19 }, lineHeight: 1.7, whiteSpace: 'pre-line', maxWidth: '40em' }}>{item.description || course.summary}</Typography>

        {preReads.length > 0 && (<>
          {sectionTitle('about-before', 'Before you start', fonts)}
          <Box component="ul" aria-labelledby="about-before" data-course-pre-reads="" sx={{ pl: 3, m: 0, display: 'grid', gap: 0.5 }}>
            {preReads.map((r) => (
              <Typography component="li" key={r.slug} sx={{ fontFamily: fonts.text, fontSize: 17 }}>
                <Link href={`/library/${encodeURIComponent(r.slug)}`}>{r.title}</Link>
                <Typography component="span" variant="body2" color="text.secondary">{` (${PRE_READ_WORDS[r.kind] || 'Library'})`}</Typography>
              </Typography>
            ))}
          </Box>
        </>)}

        {award?.name && (<>
          {sectionTitle('about-earn', 'What you earn', fonts)}
          <Typography sx={{ fontFamily: fonts.text, fontSize: 17, maxWidth: '40em' }}>
            {award.kind} · <strong>{award.name}</strong>
          </Typography>
          <Typography sx={{ fontFamily: fonts.text, fontSize: 17, maxWidth: '40em', mt: 1 }}>
            {award.requirements} {award.detail}
          </Typography>
          {course.badge?.criteria && <Typography sx={{ fontFamily: fonts.text, fontSize: 16, maxWidth: '40em', mt: 1 }}>
            <strong>Badge criteria</strong> · {course.badge.criteria}
          </Typography>}
        </>)}

        {artifacts.length > 0 && (<>
          {sectionTitle('about-artifacts', 'Artifacts', fonts)}
          <Box component="ol" aria-labelledby="about-artifacts" sx={{ listStyle: 'none', p: 0, m: 0, display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(3, minmax(0, 1fr))' } }}>
            {artifacts.map((a) => (
              <Box component="li" key={a.url} sx={{ borderLeft: 3, borderColor: 'divider', pl: 2 }}>
                <Typography variant="overline" component="p" sx={{ lineHeight: 1.6, color: 'text.secondary' }}>{[ARTIFACT_WORDS[a.type] || 'Source', a.date, a.venue].filter(Boolean).join(' · ')}</Typography>
                <Link href={a.url} target="_blank" rel="noopener noreferrer" sx={{ fontFamily: fonts.display, fontWeight: 600, fontSize: 18 }}>{a.title}</Link>
                {(a.authors || a.org) && <Typography variant="body2" color="text.secondary">{a.authors || a.org}</Typography>}
              </Box>
            ))}
          </Box>
        </>)}

        {sources.length > 0 && (<>
          {sectionTitle('about-sources', 'Sources', fonts)}
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>Every dated fact in the course links to the page it comes from.</Typography>
          <Box component="ol" aria-labelledby="about-sources" sx={{ pl: 3, m: 0, display: 'grid', gap: 0.5, columns: { lg: 2 }, '& li': { breakInside: 'avoid' } }}>
            {sources.map((s) => <li key={s.url}><Link href={s.url} target="_blank" rel="noopener noreferrer" variant="body2">{s.label}</Link></li>)}
          </Box>
        </>)}

        {credits.length > 0 && (<>
          {sectionTitle('about-credits', 'Credits', fonts)}
          <Box component="ul" aria-labelledby="about-credits" sx={{ pl: 3, m: 0, display: 'grid', gap: 0.5 }}>
            {credits.map((c) => (
              <Typography component="li" variant="body2" key={`${c.what}|${c.who}`}>
                {c.url ? <Link href={c.url} target="_blank" rel="noopener noreferrer">{c.what}</Link> : c.what}{c.who ? `, ${c.who}` : ''}{c.license ? ` (${c.license})` : ''}
              </Typography>
            ))}
          </Box>
        </>)}
      </Box>

      <Box component="dl" sx={{ m: 0, display: 'grid', gridTemplateColumns: 'max-content 1fr', columnGap: 2, rowGap: 1, typography: 'body2', borderRadius: 3, border: 1, borderColor: 'divider', p: 2.5, '& dt': { color: 'text.secondary' }, '& dd': { m: 0 } }}>
        {course.minutes ? <><dt>Length</dt><dd>{minutesText(course.minutes)}</dd></> : null}
        {course.level ? <><dt>Level</dt><dd>{LEVEL_WORDS[course.level] || course.level}</dd></> : null}
        <dt>Steps</dt><dd>{(course.path || []).length}</dd>
        <dt>Made by</dt><dd>{authorLine(item)}</dd>
        {basedOn.length > 0 && (<><dt>Based on</dt><dd data-course-based-on="">{basedOn.map((b, i) => (
          <span key={`${b.url}|${i}`}>{i > 0 ? '; ' : ''}{/^https:\/\//.test(b.url || '') ? <Link href={b.url} target="_blank" rel="noopener noreferrer">{b.title}</Link> : b.title}{b.author ? ` by ${b.author}` : ''}</span>
        ))}</dd></>)}
        <dt>Version</dt><dd>{versionLine(item, version) || '—'}</dd>
        <dt>License</dt><dd data-library-license="">{licenseLine(item)}</dd>
      </Box>
    </Box>
  )
}
