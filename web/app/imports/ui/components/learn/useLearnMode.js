// Learn mode on the canvas: the course this slate was opened from (?learn=<projectId>, or the one kept for this tab).
// Its own small module: every canvas reads it, while the course bar (LearnBar) and its parts load only when a slate
// is opened from a course (first load, 2026-12-06).
import React from 'react'
import { useSearchParams } from '../../router'
import learnApi, { recalledLearning, rememberLearning } from '../../../api/client/learn'
import { learnPlace } from '../projects/courseModel.mjs'

/** The course this slate was opened from, and where the slate sits in it; null outside learn mode. */
export default function useLearnMode(shareId) {
  const [params] = useSearchParams()
  const fromAddress = params.get('learn')
  const linkFromAddress = params.get('p')
  const [answer, setAnswer] = React.useState(null)
  const remembered = React.useMemo(() => recalledLearning(), [shareId, fromAddress])
  const projectId = fromAddress || remembered?.projectId || null
  const linkKey = fromAddress ? (linkFromAddress || (remembered?.projectId === fromAddress ? remembered.linkKey : null)) : remembered?.linkKey || null

  React.useEffect(() => {
    if (!projectId || !shareId) return undefined
    let live = true
    learnApi.progress({ projectId, ...(linkKey && { linkKey }) }).then((a) => { if (live) setAnswer(a) }, () => { if (live) setAnswer(null) })
    return () => { live = false }
  }, [projectId, linkKey, shareId])

  const place = answer?.course?.projectId === projectId ? learnPlace(answer.course, shareId, remembered?.stepId) : null
  React.useEffect(() => {
    if (fromAddress && place) rememberLearning({ projectId, linkKey, stepId: place.step.stepId })
  }, [fromAddress, projectId, place?.step.stepId])
  const leave = () => { rememberLearning(null); setAnswer(null) }
  return { projectId, linkKey, answer, setAnswer, place, leave }
}
