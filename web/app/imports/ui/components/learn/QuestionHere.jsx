// The question strip of a slate for whoever edits it (QuestionStrip.jsx), brought in only where a board here asks a question.
// boards: the slate's boards as they stand; the rest is the strip's own.
import React from 'react'
import { lazy } from '../../common/guarded'
import { asksHere } from '../../../api/common/learn/check-taking.mjs'

const QuestionStrip = lazy(() => import('./QuestionStrip'))
QuestionStrip.what = 'The question'

export default function QuestionHere({ boards, ...strip }) {
  return asksHere(boards) ? <React.Suspense fallback={null}><QuestionStrip {...strip} /></React.Suspense> : null
}
