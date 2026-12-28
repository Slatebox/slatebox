// /checking/:key: what the address of a slate that is being checked shows (server/slate-reports). The canvas and the
// presentation page send people here. Its owner reads what happens next; a visitor, that it is closed for now; anyone who
// could not open it before learns nothing (the canvas's own answer).
import React, { useEffect, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from '../router'
import Box from '@mui/material/Box'
import CircularProgress from '@mui/material/CircularProgress'
import AppPage from '../common/AppPage'
import EmptyState from '../components/EmptyState'
import slateReportsApi from '../../api/client/slateReports'
import { inFrame } from '../../api/common/made-with.mjs'

export default function SlateChecking() {
  const { key } = useParams()
  const [search] = useSearchParams()
  const presenting = search.get('present') === '1'
  const projectKey = search.get('p')
  const navigate = useNavigate()
  const [answer, setAnswer] = useState(undefined)
  const [framed] = useState(() => inFrame())
  useEffect(() => {
    let live = true
    slateReportsApi.closed({ key, presenting, ...(projectKey && { projectKey }) })
      .then((found) => { if (live) setAnswer(found || null) })
      .catch(() => { if (live) setAnswer(null) })
    return () => { live = false }
  }, [key, presenting])
  // decided meanwhile, or never theirs to see: the slate's own page says which
  useEffect(() => { if (answer === null) navigate(`/${presenting ? 'present' : 'canvas'}/${encodeURIComponent(key)}${projectKey ? `?p=${encodeURIComponent(projectKey)}` : ''}`, { replace: true }) }, [answer])
  const page = answer
    ? <Box data-slate-checking={answer.state}><EmptyState variant="lost" headingLevel="h1" title={answer.title} body={<>{answer.yours && <><strong>{answer.name}</strong><br /></>}{answer.text}</>}
        action={framed ? null : { label: answer.yours ? 'My slates' : 'Open Slatebox', to: '/' }} /></Box>
    : <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}><CircularProgress aria-label="Opening the slate" /></Box>
  return framed ? page : <AppPage>{page}</AppPage>
}
