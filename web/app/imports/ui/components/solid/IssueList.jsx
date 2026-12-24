// What the engine found, in its own plain sentences: each with Show me and, where one change puts it right, that change.
import React, { useState } from 'react'
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline'
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined'

const SHOWN = 4

export default function IssueList({ issues, editable, onShow, onPlan, onSize }) {
  const [all, setAll] = useState(false)
  if (!issues.length) return null
  const shown = all ? issues : issues.slice(0, SHOWN)
  return <>
    <ul className="sb-solid-issues">
      {shown.map((issue, i) => (
        <li key={`${issue.code}-${issue.noteIds.join()}-${i}`}>
          {issue.level === 'stop' ? <ErrorOutlineIcon aria-label="To fix" className="sb-solid-stop" /> : <InfoOutlinedIcon aria-label="To look at" />}
          <div><p>{issue.title && <b>{issue.title}. </b>}{issue.message}</p>
            <span className="sb-solid-acts">
              {onShow && issue.noteIds.length > 0 && <button type="button" onClick={() => onShow(issue.noteIds)}>Show me</button>}
              {issue.code === 'scale_needed' ? editable && onSize && <button type="button" onClick={onSize}>Set the real size</button>
                : issue.fix && editable && <button type="button" onClick={() => onPlan({ message: issue.fix.label, operations: issue.fix.operations })}>{issue.fix.label}</button>}
            </span></div>
        </li>
      ))}
    </ul>
    {issues.length > shown.length && <button type="button" className="sb-solid-auto" onClick={() => setAll(true)}>{`Show ${issues.length - shown.length} more`}</button>}
  </>
}
