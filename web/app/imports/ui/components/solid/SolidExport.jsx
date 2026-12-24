// "3D and fabrication" in the Export dialog, and by itself from "Ready to make?": the slate as a file for a shop, a
// printer or a page, listed by what it is for. Made here in the browser. The real size is said above the buttons,
// because a file made at the wrong size is the mistake people pay for. A file that would come out wrong is not made:
// what is in the way is said, with the change that puts it right.
import React, { useEffect, useRef, useState } from 'react'
import { useSetAtom } from 'jotai'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { exportFileName } from '../../../api/common/export-layout.mjs'
import noteDownload from '../../../api/client/noteDownload'
import { MAKE, NEEDS_SIZE, ROWS, VIEW_EVENT, learn, measured, real, realWords, refusalIssues, sizeOf, sizeWords } from '../../../api/common/solids/page.mjs'
import { hiddenWords } from '../../common/hiddenNotes.mjs'
import { slateOutputOpen } from '../../jotai/atoms'
import ExportCard from '../slate/ExportCard.jsx'
import { saveFile } from '../slate/slatePdf'
import '../stylebar/bar.css'
import './solid.css'
import { carryOut, solidEngine } from './here.mjs'
import { liveSlate } from './liveSlate.mjs'
import IssueList from './IssueList'
import SolidSize from './SolidSize'

/** A group's title and its files, each on a line the groups share: as many as the longest has, or two files stand on one. */
const LINES = 1 + Math.max(...MAKE.map(({ files }) => files.length))

export default function SolidExport({ slate, editable = true, alone = false }) {
  const v2 = slate.v2 ?? slate
  const live = useRef(null)
  live.current ??= liveSlate(v2, { forFile: true })
  const setOutput = useSetAtom(slateOutputOpen)
  const [known, setKnown] = useState(null)
  const [asking, setAsking] = useState(null) // the row waiting for a real size, or true
  const [making, setMaking] = useState('')
  const [told, setTold] = useState(null) // { words, issues, key }
  const [turn, setTurn] = useState(0)
  const [broke, setBroke] = useState('') // why the slate itself could not be worked out
  useEffect(() => live.current.watch(() => setTurn((n) => n + 1)), [])
  useEffect(() => {
    let here = true
    live.current.changed(null)
    solidEngine().build({ slate: live.current.get() }).then((build) => { if (here) { setBroke(''); setKnown(learn(null, build)) } }, (error) => { if (here) setBroke(error?.code ? error.message : 'This slate could not be worked out in 3D.') })
    return () => { here = false }
  }, [turn])

  // What keeps each format from being made, asked once the size is known and again after a change (CheckResult.cannot).
  const [cannot, setCannot] = useState({})
  useEffect(() => {
    if (!known?.parts.size) return undefined
    let here = true
    solidEngine().check({ slate: live.current.get(), for: 'any' }).then((found) => { if (here) setCannot(Object.fromEntries((found.cannot ?? []).filter((one) => one.code !== 'scale_needed').map((one) => [one.format, one.message]))) }, () => { /* asked for all the same, and refused then */ })
    return () => { here = false }
  }, [known])

  /** → whether it was saved; when it was not, why is said above the files. */
  const change = async (plan) => {
    try { await carryOut(slate, plan); setTold(null); return true } catch (error) { setTold({ words: error?.reason || error?.message || 'That could not be changed.', issues: [] }); return false } finally { setTurn((n) => n + 1) }
  }
  const show = (ids) => {
    const nodes = ids.map((id) => v2.getNode(id)).filter(Boolean)
    if (nodes.length) v2.selectNodes(nodes)
    setOutput(null)
    window.dispatchEvent(new CustomEvent(VIEW_EVENT, { detail: '3d' }))
  }
  // key: the row, in MAKE; two rows are DXF files.
  const make = async (key) => {
    if (making) return
    const { format, purpose } = ROWS.get(key)
    live.current.changed(null)
    const now = live.current.get()
    if (NEEDS_SIZE.has(format) && !real(now.options.space3d)) { setTold(null); setAsking(key); return }
    setMaking(key)
    setTold(null)
    try {
      const title = v2.options?.name || slate.options?.name || 'Slate'
      const file = await solidEngine().write({ slate: now, format, name: title, ...(purpose && { purpose }) })
      const { shareId } = slate
      saveFile(file.bytes, exportFileName(title, shareId, file.extension), file.mimeType)
      noteDownload(shareId, format)
      const warnings = file.warnings.filter((issue) => issue.code !== 'words_left_out')
      setTold({ words: [`Saved ${file.extension.toUpperCase()}${file.size ? `, ${realWords(file.size)}` : ''}.`, hiddenWords(v2)].filter(Boolean).join(' '), issues: warnings })
    } catch (error) {
      setTold({ words: error?.name === 'SolidRefusal' ? 'No file was made, because it would come out wrong.' : error?.message || 'The file could not be made.', issues: refusalIssues(error?.issues ?? []), key })
    } finally { setMaking('') }
  }

  const size = sizeOf(known), space = known?.space
  const nothing = (known && !known.parts.size) || (broke && !known)
  const about = asking && known ? measured((v2.nodes?.allNodes ?? []).map((node) => node.options).filter(({ id }) => !live.current.hides(id)), [], known) : null
  const Card = alone ? 'div' : ExportCard
  const card = alone ? { className: 'sb-solid-files' } : { title: '3D and fabrication', description: 'Your notes as solids, for a shop, a printer or a page.', 'data-export-card': 'solids' }
  return (
    <Card {...card}>
      <div className="sb-solid-real">
        {broke ? <><Typography variant="body2" role="alert" sx={{ flex: 1 }}>{broke}</Typography><Button size="small" color="secondary" onClick={() => { setBroke(''); setTurn((n) => n + 1) }}>Try again</Button></>
          : !known ? <Typography variant="body2" color="text.secondary">Working out its size…</Typography>
          : nothing ? <Typography variant="body2">Nothing on this slate stands up in 3D yet. Notes with a fill color do.</Typography>
          : <><Typography variant="body1" sx={{ fontWeight: 700 }}>{real(space) ? sizeWords(size.x, size.y, size.z, space) : 'No real size yet'}</Typography>
            {editable && !asking && <Button size="small" color="secondary" onClick={() => setAsking(true)}>{real(space) ? 'Change' : 'Set the real size'}</Button>}</>}
      </div>
      {about && editable && <div className="sb-solid-asks"><SolidSize note={about} space={space} slate={live.current.get()} onPlan={change} onDone={() => { setAsking(null); if (NEEDS_SIZE.has(ROWS.get(asking)?.format)) make(asking) }} /></div>}
      {asking && !editable && <Typography variant="body2" role="alert">This file needs the slate’s real size. Someone who can edit the slate sets it.</Typography>}
      {told && <div className="sb-solid-told" role="status"><Typography variant="body2" sx={{ fontWeight: 600 }}>{told.words}</Typography>
        <IssueList issues={told.issues} editable={editable} onShow={show} onPlan={change} onSize={() => setAsking(told.key ?? true)} /></div>}
      {!nothing && <Box className="sb-solid-groups" style={{ '--sb-solid-lines': LINES }}>
        {MAKE.map((group) => (
          <section key={group.key} aria-label={group.title}>
            <Typography component="h4" variant="subtitle2" sx={{ fontWeight: 700 }}>{group.title}</Typography>
            <ul>{[...ROWS].filter(([, file]) => group.files.includes(file)).map(([key, file]) => (
              <li key={key} data-export-row={key}>
                <div><Typography variant="body2" sx={{ fontWeight: 600 }}>{file.label}</Typography><Typography variant="body2" color="text.secondary">{cannot[file.format] ? 'Not possible as the slate is. Press it to see why.' : file.about}</Typography></div>
                <Button variant="outlined" color="secondary" size="small" disabled={!known || Boolean(making)} aria-label={`Download ${file.label}`} onClick={() => make(key)}>{making === key ? 'Making…' : 'Download'}</Button>
              </li>
            ))}</ul>
          </section>
        ))}
      </Box>}
      {!nothing && <Typography variant="body2" color="text.secondary">Words are not in files yet.</Typography>}
    </Card>
  )
}
