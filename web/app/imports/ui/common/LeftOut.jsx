// What an import or a move to Slatebox Cloud left out (api/common/import-left-out.mjs): said first, in a warning, never as a
// success. Each thing by its name and why, then where it still is and what to do. The report file holds the codes, for us.
import React from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Link from '@mui/material/Link'
import Typography from '@mui/material/Typography'
import { REPORT_TO } from '../../api/common/import-left-out.mjs'

const FIRST = 20
const FEW = 8 // names in one sentence
const STILL = { all: 'All of it is still in the team it came from.', rest: 'The rest is still in the team it came from.', none: '' }

function download(report) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2) + '\n'], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'slatebox-import-report.json'
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// "3 board rules are switched off here: Launch plan (2), Retro. To turn …", the first names and the rest behind one press.
function Unfinished({ part: { line, names, todo } }) {
  const [all, setAll] = React.useState(false)
  const said = all ? names : names.slice(0, FEW)
  return (
    <Typography variant="body2" component="div" sx={{ overflowWrap: 'anywhere' }}>
      <b>{line}{names.length ? ': ' : '.'}</b>{said.join(', ')}
      {said.length < names.length ? (
        <>{' '}<Button size="small" color="inherit" onClick={() => setAll(true)} sx={{ minWidth: 0, '&&': { minHeight: 0 }, p: 0, verticalAlign: 'baseline', textTransform: 'none', textDecoration: 'underline', font: 'inherit' }}>and {names.length - said.length} more</Button>.</>
      ) : names.length > 0 && '.'} {todo}
    </Typography>
  )
}

/** What came and still needs somebody (toFinish's answer): quizzes without answers are a warning; board rules, links with a key and slates that lost their link are to know. */
export function ToFinish({ finish }) {
  if (!finish) return null
  return (
    <Alert severity={finish.quizzes ? 'warning' : 'info'} data-testid="to-finish" sx={{ '& .MuiAlert-message': { minWidth: 0, flex: 1, display: 'grid', gap: 1 } }}>
      {finish.quizzes && <Unfinished part={finish.quizzes} />}
      {finish.rules && <Unfinished part={finish.rules} />}
      {finish.closed && <Unfinished part={finish.closed} />}
      {finish.links && <Unfinished part={finish.links} />}
    </Alert>
  )
}

/** left: importLeftOut's answer. children: the sentence said first. todo: what to do before sending us the report. open: the list shows at once. */
export default function LeftOut({ left, report, todo = '', open = false, children }) {
  const [shown, setShown] = React.useState(open)
  const [all, setAll] = React.useState(false)
  const id = React.useId()
  const listed = all ? left.named : left.named.slice(0, FIRST)
  const still = left.one && left.still === 'all' ? 'It is still in the team it came from.' : STILL[left.still]
  const ask = todo ? 'If something is still left out, send us the report' : 'To get it across, send us the report'
  return (
    <Alert severity="warning" data-testid="left-out" sx={{ '& .MuiAlert-message': { minWidth: 0, flex: 1 } }}>
      <Typography variant="body2" component="div">{children}</Typography>
      {!open && (
        <Button size="small" color="inherit" aria-expanded={shown} aria-controls={id} onClick={() => setShown(!shown)} data-testid="left-out-show" sx={{ ml: -0.625, mt: 0.5, textTransform: 'none', fontWeight: 700, textDecoration: 'underline' }}>
          {shown ? 'Hide what was skipped' : 'See what was skipped'}
        </Button>
      )}
      {shown && (
        <Box id={id} data-testid="left-out-list" sx={{ display: 'grid', gap: 1, mt: 1 }}>
          {left.words && left.warnings.map((line) => <Typography key={line} variant="body2">{line}</Typography>)}
          {listed.length > 0 && (
            <Box component="ul" sx={{ m: 0, pl: 2.5, display: 'grid', gap: 0.75, overflowWrap: 'anywhere' }}>
              {listed.map((row) => <Typography component="li" variant="body2" key={row.key}><b>{row.name}</b>: {row.why}</Typography>)}
            </Box>
          )}
          {listed.length < left.named.length && <Box><Button size="small" color="inherit" onClick={() => setAll(true)} sx={{ ml: -0.625, textTransform: 'none', textDecoration: 'underline' }}>Show all {left.named.length}</Button></Box>}
          {left.more > 0 && <Typography variant="body2">And {left.more} more without a name in the report.</Typography>}
          {left.also && <Typography variant="body2">Left out too: {left.also}.</Typography>}
          {!left.again ? still && <Typography variant="body2">{still}</Typography> : (
            <Typography variant="body2">
              {[still, todo].filter(Boolean).join(' ')} {ask}: <Link href={`mailto:${REPORT_TO}`} color="inherit">{REPORT_TO}</Link>.
            </Typography>
          )}
          <Box><Button size="small" variant="outlined" color="inherit" onClick={() => download(report)} data-testid="left-out-report" sx={{ textTransform: 'none' }}>Download the report</Button></Box>
        </Box>
      )}
    </Alert>
  )
}
