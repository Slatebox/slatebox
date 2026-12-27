// The canvas's side of Cut out: it opens the card on a note and puts the answer on it, as one change (one undo). Mounted
// once by the canvas where cutting out is set up (design/parts.mjs); the card itself loads when it is first opened.
import React from 'react'
import { useAtomValue, useSetAtom } from 'jotai'
import { useSearchParams } from '../../../router'
import { globalMessage, maintainedNoteIds } from '../../../jotai/atoms'
import { canCutOut, cutOutPackages, originalPackages } from '../../../../api/common/design/cutout.mjs'
import { cutOutHere } from '../../../../api/common/design/parts.mjs'
import { lazy } from '../../../common/guarded'
import { setCutOutHost } from './cutoutBus.mjs'

const CutOutDialog = lazy(() => import('./CutOutDialog'))
CutOutDialog.what = 'Cut out'

/**
 * slate: the canvas's slate; ready: whether it has loaded, so what this person may do is known; editable: whether this person may change its notes now; mayEdit: whether they could after
 * pressing Edit (a phone opens a slate to look at); selected: () => the selected notes; updateNode: the canvas's one
 * way to change notes.
 */
function Host({ slate, ready = true, editable, mayEdit = editable, selected, updateNode }) {
  const [asked, setAsked] = React.useState(null) // { id, what, picture: the note's when it was opened }
  const setMessage = useSetAtom(globalMessage)
  const maintained = useAtomValue(maintainedNoteIds)
  const [params, setParams] = useSearchParams()
  const now = React.useRef(null)
  // As the bars have it: a note a board or a recipe keeps is not this person's to change (StyleBar.jsx).
  const theirs = (n) => Boolean(n) && !slate?.v2?.governanceOf?.(n) && !maintained.has(n.options?.id)
  const takes = (n) => theirs(n) && canCutOut(n.options)
  now.current = { slate, selected, updateNode, theirs }
  const node = asked ? slate?.v2?.getNode?.(asked.id) ?? null : null
  const say = (text, severity = 'info') => setMessage({ visible: true, title: '', text, severity, autoHide: 8000 })

  React.useEffect(() => {
    if (!editable) { setAsked(null); return undefined }
    return setCutOutHost({
      notes: () => (now.current.slate?.v2?.nodes?.allNodes ?? []).filter((n) => now.current.theirs(n)).map((n) => n.options),
      selected: () => (now.current.selected?.() ?? []).map((n) => n.options?.id),
      open: (id, { what = '' } = {}) => setAsked({ id, what, picture: now.current.slate?.v2?.getNode?.(id)?.options?.image }),
    })
  }, [editable])

  // A link an agent gave its person: /canvas/<slate>?cutout=<note>. It opens once, then the address is itself again.
  const wanted = params.get('cutout')
  React.useEffect(() => {
    // (before the slate has loaded, nobody may edit it yet: a link read then would be refused to its own owner)
    if (!wanted || !ready || !slate?.v2) return
    const target = slate.v2.getNode?.(wanted)
    if (!editable && mayEdit && target) { say('Choose Edit to cut out this photo.'); return }
    if (editable && takes(target)) setAsked({ id: wanted, what: '', picture: target.options.image })
    else if (editable) say(target ? 'That note has no photo to cut out.' : 'That photo is no longer on this slate.')
    else say('Only someone who can edit this slate can cut out its photos.')
    const next = new URLSearchParams(params)
    next.delete('cutout')
    setParams(next, { replace: true })
  }, [wanted, ready, editable, mayEdit, Boolean(slate?.v2)])

  // The note went, or someone locked it, while the card was open: said, never a card that just vanishes.
  const lost = Boolean(asked) && editable && !takes(node)
  React.useEffect(() => {
    if (!lost) return
    say(node ? 'That photo can no longer be changed here: the note was locked or its photo was taken off.' : 'That photo is no longer on this slate.')
    setAsked(null)
  }, [lost])

  if (!asked || !node || !editable || lost) return null
  const { picture } = asked
  const sizeNow = () => ({ width: node.options.imageOrigWidth ?? node.options.width, height: node.options.imageOrigHeight ?? node.options.height })
  const put = (packages, said) => {
    if (node.options.image !== picture) throw Object.assign(new Error('Someone changed this photo meanwhile. Close this card and open Cut out again.'), { code: 'changed' })
    if (packages.length) { updateNode(packages, [node]); say(said) }
    setAsked(null)
  }
  return (
    <React.Suspense fallback={null}>
      <CutOutDialog key={asked.id} picture={picture} alt={node.options.photo?.alt || node.options.text || ''} what={asked.what}
        onClose={() => setAsked(null)}
        onSave={(address) => {
          const packages = cutOutPackages({ address, picture, ...sizeNow(), options: node.options })
          if (!packages.length) throw new Error('The photo\'s address is too long to keep with it.')
          put(packages, 'The background is gone. Undo brings it back, and so does Put the original back in Cut out.')
        }}
        onOriginal={() => put(originalPackages({ picture, ...sizeNow(), options: node.options }), 'The original photo is back.')} />
    </React.Suspense>
  )
}

export default function CutOutHost(props) {
  return cutOutHere() ? <Host {...props} /> : null
}
