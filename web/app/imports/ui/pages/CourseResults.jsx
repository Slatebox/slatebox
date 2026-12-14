// A library course's results, for its owner (/library/<slug>/results: its author, or a server administrator for
// Slatebox's own courses): how many started and finished, each step's reach and median time, each question's totals,
// and each learner's place and answers under a label (never a name or an address). Reflections are only counted.
import React, { useEffect, useState } from 'react'
import { Link as RouterLink, useParams } from '../router'
import AppPage from '../common/AppPage'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Skeleton from '@mui/material/Skeleton'
import LinearProgress from '@mui/material/LinearProgress'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import learnApi from '../../api/client/learn'

const seconds = (ms) => (ms === null || ms === undefined ? '—' : ms < 60000 ? `${Math.round(ms / 1000)} s` : `${Math.round(ms / 6000) / 10} min`)
const pct = (n, of) => (of ? Math.round((n / of) * 100) : 0)

function Bars({ labels, counts }) {
  const total = counts.reduce((a, b) => a + b, 0)
  return (
    <Box sx={{ display: 'grid', gap: 0.5, mt: 1 }}>
      {labels.map((label, i) => (
        <Box key={label} sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 14em) 1fr 3.5em', gap: 1, alignItems: 'center' }}>
          <Typography variant="body2" noWrap title={label}>{label}</Typography>
          <LinearProgress variant="determinate" value={pct(counts[i], total)} aria-label={`${label}: ${counts[i]} of ${total}`} sx={{ height: 8, borderRadius: 4 }} />
          <Typography
            variant="body2"
            sx={{
              color: "text.secondary",
              textAlign: 'right'
            }}>{counts[i]}</Typography>
        </Box>
      ))}
    </Box>
  );
}

export default function CourseResults() {
  const { slug } = useParams()
  const [results, setResults] = useState(null)
  const [error, setError] = useState(null)
  useEffect(() => {
    let gone = false
    learnApi.player.results({ itemId: slug }).then((out) => { if (!gone) setResults(out) }, (err) => { if (!gone) setError(err?.reason || 'The results could not be loaded.') })
    return () => { gone = true }
  }, [slug])
  // the script's own words label the totals (results.script: no answer keys)
  const stepOf = (stepId) => results?.script?.steps?.find((s) => s.id === stepId)
  return (
    <AppPage titleId="results-title" title={results ? `Results: ${results.item.title}` : 'Course results'}
      eyebrow={<Button component={RouterLink} to={`/library/${slug}`} startIcon={<ArrowBackIcon />} size="small" sx={{ mb: 1 }}>The course</Button>}>
      {error && <Alert severity="info">{error}</Alert>}
      {!results && !error && <Skeleton variant="rounded" height={320} />}
      {results && (
        <Box sx={{ display: 'grid', gap: 3 }} data-course-results="">
          <Typography>{`${results.learners} ${results.learners === 1 ? 'learner' : 'learners'} started version ${results.item.version}; ${results.completed} finished. Learners are shown by label, never by name. Reflections are private: only counted.`}</Typography>
          <Box component="section" aria-labelledby="by-step">
            <Typography id="by-step" variant="h6" component="h2" sx={{ mb: 1 }}>Step by step</Typography>
            <Box sx={{ display: 'grid', gap: 1.5 }}>
              {results.steps.map((row) => {
                const s = stepOf(row.stepId)
                return (
                  <Box key={row.stepId} sx={{ p: 2, border: 1, borderColor: 'divider', borderRadius: 2 }} data-result-step={row.stepId}>
                    <Typography sx={{
                      fontWeight: 700
                    }}>{row.title}</Typography>
                    <Typography variant="body2" sx={{
                      color: "text.secondary"
                    }}>{`${row.kind} · reached by ${row.reached} · median time ${seconds(row.medianMs)}${row.answered !== undefined ? ` · answered by ${row.answered}` : ''}${row.correct !== undefined ? ` · right ${row.correct} (${pct(row.correct, row.answered)}%)` : ''}${row.passed !== undefined ? ` · passed ${row.passed}, mean ${row.meanPercent ?? '—'}%` : ''}${row.mean !== undefined && row.mean !== null ? ` · mean ${row.mean}` : ''}`}</Typography>
                    {row.counts && s && <Bars labels={s.kind === 'poll' ? s.options : s.kind === 'confidence' ? row.counts.map((_, i) => String(i + 1)) : s.kind === 'predict' ? s.choices : s.question?.type === 'truefalse' ? ['True', 'False'] : (s.question?.choices || [])} counts={row.counts} />}
                  </Box>
                );
              })}
            </Box>
          </Box>
          <Box component="section" aria-labelledby="by-learner">
            <Typography id="by-learner" variant="h6" component="h2" sx={{ mb: 1 }}>Learners</Typography>
            <Box component="table" sx={{ width: '100%', borderCollapse: 'collapse', '& th, & td': { textAlign: 'left', p: 1, borderBottom: 1, borderColor: 'divider', typography: 'body2' } }}>
              <thead><tr><th>Learner</th><th>Done</th><th>Steps seen</th><th>Minutes</th><th>Answers</th></tr></thead>
              <tbody>
                {results.people.map((p) => (
                  <tr key={p.label}>
                    <td>{p.label}{p.guest ? ' (guest)' : ''}</td>
                    <td>{p.complete ? 'Finished' : `${p.percent}%`}</td>
                    <td>{p.seen}</td>
                    <td>{p.minutes}</td>
                    <td>{Object.values(p.answers).filter((a) => a.correct === true).length} right of {Object.values(p.answers).filter((a) => a.correct !== null && a.correct !== undefined).length} graded · {Object.keys(p.answers).length} answered</td>
                  </tr>
                ))}
              </tbody>
            </Box>
          </Box>
        </Box>
      )}
    </AppPage>
  );
}
