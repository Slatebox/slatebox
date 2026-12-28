// Where Report is offered: the last line of the slate's menu (CanvasToolbar), and the small Report beside "Made with
// Slatebox" on a public slate, an embed and a published presentation. The form is fetched when it opens.
// In another site's frame Report opens the slate in a tab of its own with the form up (?report=1): nothing is typed inside
// somebody else's page, and the browser may keep a frame signed out.
import React, { Suspense } from 'react'
import { useNavigate } from '../../router'
import { lazy } from '../../common/guarded'
import { holdPage, letPageGo } from './report-hold.mjs'

const ReportSlateDialog = lazy(() => import('./ReportSlateDialog'))
ReportSlateDialog.what = 'Report this slate'
export const REPORT_PARAM = 'report'
export const REPORT_LABEL = 'Report'

/**
 * → { open(), view }. where: { key, projectKey, presenting }. After a block the page leaves the slate: it no longer opens. From
 * Send until the form is put away the page stays where it is (report-hold.mjs).
 */
export function useReportSlate(where) {
  const [shown, setShown] = React.useState(false)
  const navigate = useNavigate()
  const form = React.useRef(null)
  form.current ??= {}
  React.useEffect(() => () => letPageGo(form.current, false), [])
  const close = ({ blocked } = {}) => {
    setShown(false)
    if (blocked) navigate('/', { replace: true }) // (still held until this page is gone: it is not led away twice)
    else letPageGo(form.current)
  }
  const onSend = (sending) => (sending ? holdPage : letPageGo)(form.current)
  return { open: () => setShown(true), view: shown ? <Suspense fallback={null}><ReportSlateDialog where={where} onClose={close} onSend={onSend} /></Suspense> : null }
}

/** The link; the mark beside it gives it its look (MadeWithSlatebox.jsx .sb-report-link). */
export function ReportSlateLink({ where, framed = false }) {
  const { open, view } = useReportSlate(where)
  const path = `/${where.presenting ? 'present' : 'canvas'}/${encodeURIComponent(where.key)}?${where.projectKey ? `p=${encodeURIComponent(where.projectKey)}&` : ''}${REPORT_PARAM}=1`
  return framed
    ? <a className="sb-report-link" href={path} target="_blank" rel="noopener" aria-label="Report this slate" data-report-slate="">{REPORT_LABEL}</a>
    : <><button type="button" className="sb-report-link" onClick={open} aria-haspopup="dialog" aria-label="Report this slate" data-report-slate="">{REPORT_LABEL}</button>{view}</>
}
