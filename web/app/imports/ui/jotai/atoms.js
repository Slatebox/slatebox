import { atom } from 'jotai'
import CONSTANTS from '../../api/common/constants'
import { nextNotice } from './notices.mjs'

export const siteLocale = atom('en-US')

export const isMobileOrTouchDevice = atom(false)

// The slate's one AI surface, "Ask Slatebox": whether this slate offers it, and whether it is open.
// The canvas page sets both; the header's toggle and the panel's close button change `conversationOpen`.
export const conversationAvailable = atom(false)
// Below 1000px wide, a note or card carried on the canvas minimises Ask Slatebox to the bar under the
// canvas (sheet-drag.mjs): still open (what it holds is kept, a board stays in focus), out of sight.
// Opening it in any way (the bar, "Ask about this", "Change this board", Review proposal) brings it back.
export const conversationMinimised = atom(false)
// Ask Slatebox holds something that would be lost with it: words or files not sent yet, or an answer on its way (ConversationComposer
// says so). Closed then, it stays as it is, out of sight (Canvas.jsx).
export const conversationHolds = atom(false)
// The conversation a slate opened by itself as it loaded, until a tap or a close: { shownAt }, null
// until it first shows. Its button opens it, not closes it, until then (conversation-toggle.mjs).
export const conversationArrival = atom(null)
// Where a builder slate's status lives (library/build/BuildBar.jsx): a place in the canvas header, after the
// slate's name, and a place at the top of Ask Slatebox for its first words. Each is the element, set by the
// header and the panel as they mount (null while they are not there); nothing of the builder floats over the canvas.
export const builderHeaderSlot = atom(null)
export const conversationIntroSlot = atom(null)
const conversationOpenBase = atom(false)
export const conversationOpen = atom((get) => get(conversationOpenBase), (get, set, next) => {
  set(conversationMinimised, false)
  const open = typeof next === 'function' ? next(get(conversationOpenBase)) : next
  if (!open) set(conversationArrival, null)
  set(conversationOpenBase, open)
})

// Words to ask Ask Slatebox as if typed, from outside the conversation (a link that opens the slate's call card:
// ?huddle=join, CanvasToolbar): { text, nonce }. The conversation asks them once it is open.
export const chatAskAtom = atom(null)

export const isPresentOpen = atom(false)
// How many presenter frames are on screen (a presentation, a live one, a walkthrough): the app's
// own offers (installing Slatebox) wait while one is.
export const presentersOnScreen = atom(0)
// Whether one of the presenter's own windows (More, settings) is open. By itself: what the presentation plays by starts its clock again
// with every change.
export const presenterWindowOpen = atom(false)
// The room people can join by phone right now, on this presenter's screen (RoomChrome.jsx): its id, or null.
export const openRoom = atom(null)

export const callObj = atom(null)
export const canManageHuddleTranscription = atom(false)

export const isCanvasAICustomActionsOpen = atom({
  open: false,
  templates: [],
})

export const listeningForTranscriptionMessages = atom(false)

export const isAIActivelySpeaking = atom(false)

export const outstandingAIRequests = atom(false)

// The drawing the agent was asked for on this slate, until its first note is here (ai/SlateAIRunner.jsx):
// { state: 'drawing' | 'nothing', words, aid?, text?, action?, retry? }. Said on the empty slate's own card
// (SlateWelcome.jsx), which tells here that it shows it; anywhere else the runner says it.
export const slateDrawing = atom(null)
export const slateDrawingOnCard = atom(false)

export const currentUploadedFiles = atom([])


export const currentSlateAudioUrl = atom('')

// global registration
export const registrationDetails = atom({
  type: 'registration',
  registrationOpen: false,
  registrationMessage: 'Please register to continue using Slatebox.',
})

// global message: whatever sets it goes through notices.mjs, so that no notice takes the place of one that holds someone's words
const notices = atom({ shown: { visible: false, title: '', text: '', severity: 'info', autoHide: 10000 }, line: [] })
export const globalMessage = atom(
  (get) => get(notices).shown,
  (get, set, next) => {
    const state = get(notices)
    set(notices, nextNotice(state, typeof next === 'function' ? next(state.shown) : next))
  },
)

// how many slates a page of a list shows (what is chosen, searched for and which page: the address, slates/listAddress.js)
export const slateFiltering = atom({
  slateRecordsPerPage: 12,
  slateMinimumPerPage: 4,
})

export const currentPresentation = atom({
  isPlaying: false,
  currentView: -1,
  isAnalyzing: false,
  slateSVG: null,
  // A styled deck: the slate copy its live canvas plays and its look ({ direction, style }).
  slateJSON: null,
  deckLook: null,
  // A board's deck over the slate's drawing: the style it is dressed in (presentationPlan.mjs boardDress), else null.
  boardStyle: null,
  orientData: null,
  presentationData: null,
  presentationName: '',
  viewpoints: [],
  // A design presented page by page: the step of the presentation each page stands for (designPlay.mjs), else null.
  stepsOfPages: null,
  autoplayOnPublish: false,
  isEmbedded: false,
  playOnHover: false,
  isPublic: false,
  showNarrative: true,
  restartTrigger: -1,
})

export const slateRererender = atom(null)
// Bumped after a project is made, renamed, shared or deleted: the sidebar and project pages ask again.
export const projectsVersion = atom(0)

// canvas
export const onCanvas = atom(false)

// slate drawer
export const isSlateDrawerOpen = atom(false)
// Export or Embed, opened from the slate menu: null, 'export' or 'embed'
export const slateOutputOpen = atom(null)
// The kind of file a link asked Export to open at (/canvas/<id>?download=png): 'png', 'svg', 'pdf', 'pptx' or null
export const exportFormatAsked = atom(null)

// The Mermaid dialog: null (closed), 'export' or 'import'.
export const mermaidDialog = atom(null)
// Import a diagram (draw.io, Visio, Lucidchart, Miro and more): false (closed), true, 'picture' (opened from
// Ask Slatebox at a picture or document the agent reads), or { source: entryId } (opened from a + menu row of a
// connected tool's import, agent places import.from: that source is shown first).
export const importDiagramDialog = atom(false)

// extensions drawer
export const isExtensionsDrawerOpen = atom(false)

export const whichSlatePanelIsExpanded = atom('settingsPanel')

// team invites
export const organizationInvites = atom([])

export const orgCreated = atom(null)

// mainDrawerOpen
export const mainDrawerOpen = atom(true)

export const currentSlate = atom(null)

// Whether the slate open now has its live connection, so the people in collaborationUsers are all who are here:
// { up: () => boolean }, asked when a menu needs it (Canvas.jsx sets it).
export const slateRoom = atom({ up: () => false })

export const currentSlateName = atom('')
// Why the name last typed for a slate was not taken (a workshop names its slate and has rules for the name).
export const slateNameProblem = atom('')

export const slateBackgroundColorAtom = atom('#ffffff')

export const slateHuddleType = atom('disabled')

export const huddleEnabled = atom(false)

// Huddle hidden for a visitor who only views someone else's slate with no saved account (huddle-visitor.mjs): the
// canvas page sets it, the header (CanvasToolbar) and the phone's bar under the canvas read it.
export const huddleVisitorHidden = atom(false)

export const slatePrivacy = atom({})

// How many answers to a check this page has handed in: what waits for the learner's answer is read again (the slate's
// walkthroughs in the header, useWalkthroughs).
export const checksAnswered = atom(0)

export const isSlateEmbedded = atom(false)

// The slate open now, while a phone views it in view mode (Canvas.jsx, phoneView.mjs phoneBannerSlate): { offerEdit },
// or null (no slate, a slate the phone is editing, a course's step). The phone banner, which speaks of view mode and
// Edit, shows only while it is set (growth tick 64: it had shown on every page but an edited slate).
export const phoneViewSlate = atom(null)

export const slateLastEmbedTemplate = atom(null)

export const slateEmbedSize = atom(600)

export const slateEmbedIsIFrame = atom(true)

export const canManageSlate = atom(false)

// The slate the canvas has drawn whole, every board on it with its lanes (pages/Canvas.jsx): its share id, else null.
// Present's link waits for it (CanvasToolbar.jsx), so the presenter never plans a slate that is still being drawn.
export const slateDrawnFor = atom(null)

export const createSlateWithAIContent = atom(null)

export const autoPopulateTemplate = atom(null)

export const autoInvokeConversation = atom(null)

export const isShareDialogOpen = atom(false)

// Why Share was opened, when it was for a link to copy (copy-link.mjs COPY_SOURCE): Share opens at its copy step.
export const shareDialogAsk = atom(null)

export const getSlateCheckmarks = atom([])

export const getSVGCheckmarks = atom([])

export const isSnapshotOpen = atom(false)
// Signed-off versions (server/attestations): null or 'review' (Mark as reviewed). Import a diagram has its own, importDiagramDialog.
export const signOffDialog = atom(null)
// Raised after a sign-off, so an open Versions panel reads its list again.
export const signOffCount = atom(0)

export const isHuddlePropertiesOpen = atom({
  open: false,
})

// What is included this month and Slatebox Pro (meter.summary), refreshed after AI runs.
export const allowance = atom(null)

export const initialPrompt = atom(null)

export const currentAISettings = atom({
  // (names of ai-words.mjs, whose words no page needs at first)
  layoutStrategy: 'mindmap',
  tone: 'informative',
  templateId: '',
  url: '',
  levelOfDetail: 1,
  wordsPerNode: 5,
})

export const aiSettingsModalOpen = atom(false)

export const videoGuideOpen = atom(false)

export const nodeShapeDetails = atom({
  shapeItems: [],
  iconPackIconIds: [],
  searchShapeVal: '',
  searchLimit: 15,
  shapePage: 0,
  hasMoreShapes: false,
})

export const collaborationUsers = atom([])
// Who is speaking in the slate's huddle call now (the huddle sets it): { you } for this person, { name }
// for someone else, null when nobody is or no call is on. The corner's people group rings them.
export const huddleSpeaking = atom(null)
// Listen to this huddle is on screen beside the call's buttons: Listen to a call in the corner's dock then steps aside, so
// one listen button shows at a time.
export const huddleListenShown = atom(false)

// The style bar over a selection: colours used lately on each slate (per viewer), the style
// copied with More → Copy style, and the note(s) "Ask Slatebox" was opened about.
export const recentColoursBySlate = atom({})
export const copiedNoteStyle = atom(null)
export const askAboutNotes = atom(null)
// The ids of the open slate's notes a recipe keeps up to date (enterprise/ fills it from recipes.notesOn;
// empty where enterprise code is locked). Such a note is not edited on the canvas: its style bar is the
// "updates automatically" notice with Stop updating, Open and Ask Slatebox, until a person stops it.
export const maintainedNoteIds = atom(new Set())


// The invited agents on the open slate that Ask Slatebox can reach by "@name" (enterprise/ fills it;
// empty where enterprise code is locked): { agentId, name, color, mine, inviterName, canAsk,
// ask(request) }. ask resolves to what the agent did ({ items, say, left }); canAsk is true only on
// its inviter's screen while it can be asked.
export const askableAgentsAtom = atom([])

// "Ask in chat" on an invited agent's chip: open Ask Slatebox replying to that agent. { agentId, nonce },
// taken (set back to null) by the conversation once it has read it.
export const openChatWithAtom = atom(null)

// An agent starter picked on a slate (AgentStarters.jsx): Ask Slatebox sends its words as they stand.
// { shareId, text, nonce }, taken (set back to null) by that slate's conversation once it has sent it.
export const agentStarterRun = atom(null)
// what one chat of a slate was waiting for when another took its place (useHandOver.js)
export const answerOnItsWay = atom(null)

// The agent's own example waiting on a slate (WorkshopConversation.jsx, growth tick 55): its Keep and Discard, for the
// note above the conversation (AgentStarters.jsx), so the decision sits where the guest reads first.
// { shareId, disabled, keep(), discard() } while the example's preview waits, otherwise null.
export const exampleDecision = atom(null)

// Send feedback (components/feedback/FeedbackDialog.jsx, mounted once in Main.jsx): null while closed;
// open with { text?, kind?, via?: 'app' | 'chat' } (Help and support opens it empty, Ask Slatebox's
// feedback card opens it with the draft to edit).
export const feedbackOpenAtom = atom(null)

// Connect your agent (MCP) (components/ConnectAgentSheet.jsx, mounted once in Main.jsx): opened from the slate menu and
// the canvas menu, guests included. Its words come from the chat answer (connect-agent-sheet.mjs).
export const connectAgentOpen = atom(false)
