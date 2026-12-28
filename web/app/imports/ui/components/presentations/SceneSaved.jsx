import React from 'react'

export const NOT_SAVED_YET = 'Not saved yet.'
export const NOT_SAVED = 'Not saved. Check your connection and try again.'

/**
 * Whether what was changed about the scenes is saved: said so only once the server has it. edits: useSceneEdits.jsx.
 * published: visitors play this version, as it was published, until it is published again. copy: null, or, for a talk with no saved copy yet (its plan did not come), { state: '' | 'busy' | 'failed', save() }.
 */
export default function SceneSaved({ edits, copy = null, published = false }) {
  if (copy) return copy.state === 'busy'
    ? <p className="sb-scene-hint sb-scene-saved" role="status" data-scene-saved="no">Saving…</p>
    : <p className="sb-scene-trouble" role={copy.state === 'failed' ? 'alert' : 'status'} data-scene-saved="no">{copy.state === 'failed' ? NOT_SAVED : NOT_SAVED_YET}<button type="button" onClick={() => void copy.save()} data-scene-save>Save</button></p>
  if (edits.words) return <p className="sb-scene-trouble" role="alert" data-scene-saved="no">{edits.words}{edits.failed > 0 && <button type="button" onClick={() => edits.again()}>Try again</button>}</p>
  return <p className="sb-scene-hint sb-scene-saved" data-scene-saved={edits.waiting ? 'no' : 'yes'}>{edits.waiting ? 'Saving…' : published ? 'Every change is saved. Visitors see it when you publish.' : 'Every change is saved.'}</p>
}
