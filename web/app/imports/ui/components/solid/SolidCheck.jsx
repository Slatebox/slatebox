// "Ready to make?": what the engine finds wrong with the slate as a thing to make, in plain sentences, each with Show me
// and, where one change puts it right, that change. It looks again after every change while it is open.
import React, { useEffect, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { useSetAtom } from 'jotai'
import CheckCircleOutlinedIcon from '@mui/icons-material/CheckCircleOutlined'
import { accountKind } from '../../../api/common/account-kind.mjs'
import { cannotLines, checkTitle, filesFor, madeOf, real, realWords, reshapes, sortIssues } from '../../../api/common/solids/page.mjs'
import { registrationDetails } from '../../jotai/atoms'
import IssueList from './IssueList'

export default function SolidCheck({ engine, slate, known, editable, canExport, copyable = false, onShow, onPlan, onSize, onDownload }) {
  const [result, setResult] = useState(null)
  const [failed, setFailed] = useState('')
  const [again, setAgain] = useState(0)
  const turn = useRef(0)
  const account = useTracker(() => accountKind({ userId: Meteor.userId(), loggingIn: Meteor.loggingIn(), user: Meteor.user() }), [])
  useEffect(() => {
    const mine = ++turn.current
    const timer = setTimeout(() => engine.check({ slate: slate(), for: 'any' }).then((found) => { if (turn.current === mine) { setResult(found); setFailed('') } }, (error) => { if (turn.current === mine) setFailed(error?.code || error?.issues ? error.message : 'Something went wrong while looking it over.') }), result ? 150 : 0)
    return () => clearTimeout(timer)
  }, [known, again]) // eslint-disable-line react-hooks/exhaustive-deps

  if (failed) return <div className="sb-solid-check"><h2>It could not be checked</h2><p role="alert">{failed}</p>
    <div className="sb-solid-row"><button type="button" className="sb-primary" onClick={() => { setFailed(''); setAgain((n) => n + 1) }}>Try again</button></div></div>
  if (!result) return <div className="sb-solid-check" aria-busy="true"><h2>Looking it over…</h2></div>
  const sorted = sortIssues(result.issues)
  // A file that would be refused later is said now, with what stops it (absent from an engine that does not say).
  const cannot = cannotLines(result.cannot, sorted.stops), said = new Set(cannot.map((line) => line.message))
  const list = [...sorted.stops, ...sorted.warns.filter(reshapes), ...cannot.map((line) => ({ ...line, title: `No ${line.words} file` })), ...sorted.warns.filter((issue) => !reshapes(issue) && !said.has(issue.message))]
  const asksSize = !real(known?.space)
  const notes = madeOf(known)
  const files = filesFor({ canExport, account, editable, copyable })
  return (
    <div className="sb-solid-check">
      <h2 data-state={sorted.stops.length ? 'stop' : list.length ? 'warn' : 'ok'}>{!sorted.stops.length && !sorted.warns.some(reshapes) && <CheckCircleOutlinedIcon aria-hidden />}{checkTitle(sorted, result.bodies, cannot.flatMap((line) => line.formats))}</h2>
      <IssueList issues={list} editable={editable} onShow={onShow} onPlan={onPlan} onSize={onSize} />
      <p className="sb-solid-line">{notes === 1 ? 'Made of one note' : `Made of ${notes} notes`}{result.size ? `, ${realWords(result.size)} in all` : ''}. Words are not in the files, and only the web and game file has the lines.</p>
      {files && <p>{files.words}</p>}
      {(canExport || files?.sign || (asksSize && editable)) && <div className="sb-solid-row">
        {asksSize && editable && <button type="button" className="sb-quiet" onClick={onSize}>Set the real size</button>}
        {canExport && <button type="button" className="sb-primary" onClick={onDownload}>Download files</button>}
        {files?.sign && <SignUp />}
      </div>}
    </div>
  )
}

/** Makes the account over the slate, and comes back to it in 3D. */
function SignUp() {
  const setRegistration = useSetAtom(registrationDetails)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const start = async () => {
    setBusy(true)
    setFailed(false)
    try {
      if (!Meteor.userId()) await (await import('../../../api/client/createAnonymousUser')).default()
      setRegistration({ type: 'registration', registrationOpen: true, intent: 'signup', returnAfterSave: true, loginReturn: window.location.pathname + window.location.search,
        registrationMessage: 'Make your account, then go on with this slate.', savedNote: 'Your account is ready.' })
    } catch { setFailed(true) } finally { setBusy(false) }
  }
  return <>{failed && <span className="sb-error" role="alert">That did not work. Try again.</span>}<button type="button" className="sb-primary" disabled={busy} data-solid-signup="" onClick={start}>Make a free account</button></>
}
