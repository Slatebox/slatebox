// The way to a video from anywhere (saveAsVideo.mjs): openVideo({ shareId, slateJSON, title, shape }) shows the dialog, and the chip while one is made.
// In a React root of its own (as the Confirm dialog), so the dialog that asked can close, and the slate too. Fetched when a person
// asks for a video and never before.
import React from 'react'
import { Meteor } from 'meteor/meteor'
import { createRoot } from 'react-dom/client'
import { CacheProvider } from '@emotion/react'
import { ThemeProvider } from '@mui/material/styles'
import { countVideo } from '../../../../api/client/ownCounts'
import noteDownload from '../../../../api/client/noteDownload'
import { exportFileName } from '../../../../api/common/export-layout.mjs'
import appEmotionCache from '../../../common/appEmotionCache.mjs'
import theme from '../../../common/muiThemes'
import { Guarded } from '../../../common/guarded'
import { askedAgain, isMaking, make } from './job.mjs'
import { SAVE_VIDEO } from '../saveAsVideo.mjs'
import { videoOf } from './source.mjs'
import VideoChip from './VideoChip.jsx'
import VideoSheet from './VideoSheet.jsx'

let root = null
/** What to do once the dialog that is open has gone. */
let gone = null
function save({ url, name }) {
  const link = document.createElement('a')
  link.href = url; link.download = name
  document.body.append(link); link.click(); link.remove()
}
function show(sheet) {
  if (!root) { const at = document.createElement('div'); document.body.append(at); root = createRoot(at) }
  const closed = gone
  gone = null
  root.render(
    <CacheProvider value={appEmotionCache()}>
      <ThemeProvider theme={theme} defaultMode="light">
        <VideoChip onSave={save} />
        {sheet && <Guarded what={SAVE_VIDEO} onClose={() => show(null)}>{sheet}</Guarded>}
      </ThemeProvider>
    </CacheProvider>,
  )
  closed?.()
}

/** The dialog goes, if it is open; a video that is being made goes on. */
export const closeVideo = () => { if (root) show(null) }

/** shareId: the slate; slateJSON: it as it is now, a string; shape: 'wide' | 'tall' | 'square'; presentationId: the version to film (the
 * newest one without it); onClose(): the dialog has gone, closed or for Make. → false while another video is being made */
export function openVideo({ shareId, slateJSON, title = '', shape = 'wide', presentationId = null, onClose = null }) {
  if (isMaking()) { show(null); askedAgain(); return false }
  const source = () => videoOf({ shareId, slateJSON, title, presentationId, call: (...args) => Meteor.callAsync(...args) })
  show(<VideoSheet key={`${shareId} ${Date.now()}`} source={source} shape={shape} nameFor={(as) => exportFileName(title, shareId, 'mp4', as)} onClose={() => show(null)} onMake={({ film, sound, can }) => {
    show(null)
    void make({ film, sound, can, fileName: exportFileName(title, shareId, 'mp4', film.layout), 
      onStart: () => countVideo('started', film), onDone: (job) => { save(job); noteDownload(shareId, 'mp4'); countVideo('finished', film, job) }, onFail: (error) => countVideo('failed', film, { error }) })
  }} />)
  gone = onClose
  return true
}
