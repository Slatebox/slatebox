// The chat cards Ask Slatebox answers an intent with (chat-intents/index.mjs: each row names its card
// kind). One map from kind to component: a unit that adds a card adds its file here and one line
// below. The conversation's own cards (catalog, recipe, feedback, hint, preview, InfographicLooks,
// SuggestionChoice) stay where they are, in NativeCanvasConversation.jsx.
// Every card gets { intent, shareId, onSettled(reply) }: onSettled says what happened in words, as
// the turn's reply (and what a voice session hears).
import React from 'react'
import ConnectCard from './ConnectCard'
import DisconnectCard from './DisconnectCard'
import ConnectedListCard from './ConnectedListCard'
import InviteCard from './InviteCard'
import SaveToCard from './SaveToCard'
import DownloadCard from './DownloadCard'
import MermaidCard from './MermaidCard'
import EmbedCard from './EmbedCard'
import CourseFromResourcesCard from './CourseFromResourcesCard'
import TeachCard from './TeachCard'
import TogetherTeamChatCard from './TogetherTeamChatCard'
import { lazyInside as lazy } from '../../common/guarded'

// My courses reads the learner's courses (the Continue cards and their client): its own chunk, loaded when asked for
// (the conversation renders cards under Suspense).
const MyCoursesCard = lazy(() => import('./MyCoursesCard'))
MyCoursesCard.what = 'My courses'
// Classes reads the teacher's classes (classes.list): its own chunk too.
const ClassesCard = lazy(() => import('./ClassesCard'))
ClassesCard.what = 'Your classes'

export const CHAT_CARDS = Object.freeze({
  connect: ConnectCard,
  disconnect: DisconnectCard,
  connected: ConnectedListCard,
  invite: InviteCard,
  // Export, download and Save to (unit 3): "export to Canva", "download as PDF", "give me the Mermaid", "make an embed"
  'save-to': ({ intent, shareId }) => <SaveToCard shareId={shareId} to={intent?.args?.to || ''} format={intent?.args?.format || null} />,
  download: ({ intent, shareId }) => <DownloadCard shareId={shareId} format={intent?.args?.format || null} />,
  mermaid: ({ shareId }) => <MermaidCard shareId={shareId} />,
  embed: ({ shareId }) => <EmbedCard shareId={shareId} />,
  // a course from the person's own posts, notes or this slate (owner 2026-12-05): opens the course builder's conversation
  course: CourseFromResourcesCard,
  // My courses: "show my courses", "continue my course" (courses.myCourses)
  'my-courses': MyCoursesCard,
  // "I'm a teacher" (owner 2026-12-05): free Pro for teachers, verified by school email in Profile › Education
  teach: TeachCard,
  // "show my classes" (classes.list): the person's classes and a button to the Classes page
  classes: ClassesCard,
  // "add everyone here to my team", "make a project for this" (team.fromSlate): the owner's worked-together card
  'together-team': TogetherTeamChatCard,
})

export const isChatCard = (kind) => typeof kind === 'string' && Object.prototype.hasOwnProperty.call(CHAT_CARDS, kind)

/** The card for an intent, or nothing for a kind this build has no card for. */
export default function ChatIntentCard({ intent, shareId = null, onSettled = null }) {
  const Card = isChatCard(intent?.card) ? CHAT_CARDS[intent.card] : null
  return Card ? <Card intent={intent} shareId={shareId} onSettled={onSettled} /> : null
}
