// Every name the app keeps in this browser (localStorage, sessionStorage, IndexedDB, the service worker's caches), with
// whose it is, whether it holds words (what someone typed, a slate's or a person's words, names, links), and when it goes.
// scripts/browser-storage.test.mjs reads the app's code for the names it stores under: a new one that is not here fails,
// and so does one here that the code no longer uses. Plain data, shared by the sign-out (imports/api/client/signOut.js)
// and its tests.
//
// whose: 'person' (one signed-in person's: their id is in the name or the value), 'device' (anyone at this browser),
// 'slate' (one slate's, whoever opens it). store: 'local' | 'session' | 'indexeddb' | 'cache'.
// cleared, any of:
//   'sign-out'     their own Sign out (signOutNow), and a class's sign-in card handing the computer on (signOutHere forget)
//   'session-end'  any end of a session, the server's too (Accounts.onLogout)
//   'gone'         their account is deleted (askIfGone)
//   'taken'        read once and removed
//   'expiry'       its own time runs out
//   'tab'          sessionStorage: the tab is closed
//   'never'        nothing removes it (a preference, a flag, a day)
// by: the function that clears it at a sign-out, where that is not forgetWordsHere below.
// Rule: what holds words goes at the person's own Sign out, a class card change and a deleted
// account, or is taken as it is read; when only the server ended the session, a person's words stay for that same person
// (their id is in the name) and are never shown to another.

const e = (key, store, whose, words, cleared, extra = {}) => Object.freeze({ key, store, whose, words, cleared: Object.freeze(cleared), prefix: /[:._-]$/.test(key), ...extra })

export const BROWSER_STORAGE = Object.freeze([
  // the session itself (Meteor's own names; clearSession in sign-out.mjs)
  e('Meteor.loginToken', 'local', 'person', false, ['sign-out', 'session-end'], { vendor: 'meteor', by: 'clearSession' }),
  e('Meteor.userId', 'local', 'person', false, ['sign-out', 'session-end'], { vendor: 'meteor', by: 'clearSession' }),
  e('Meteor_Reload', 'session', 'device', false, ['taken'], { vendor: 'meteor' }),
  e('slatebox:own-names', 'local', 'person', true, ['sign-out', 'session-end', 'expiry'], { by: 'forgetNames' }),
  e('slatebox:member', 'local', 'person', false, ['sign-out', 'session-end'], { by: 'clearSession' }),
  e('slatebox:signed-out', 'local', 'device', false, ['taken']),
  e('slatebox:left:', 'local', 'person', false, ['expiry']),
  e('slatebox:forget-device', 'local', 'device', false, ['taken']),
  e('slatebox:ask-gone', 'local', 'person', false, ['gone']),
  // who was signed in as a launch asked whether its person is new here (ui/lti/hand-on.mjs): their id, until somebody says so
  e('slatebox:lti-before', 'local', 'person', false, ['taken']),
  e('slatebox.workshopLogin', 'local', 'person', false, ['taken']),
  e('slatebox.signedInBefore', 'local', 'device', false, ['never']),
  // the student signed in here, their first name, and whether a page asks if it is still them (still-you.mjs)
  e('slatebox:class-account', 'local', 'person', true, ['sign-out', 'session-end']),
  e('slatebox.accountReview', 'local', 'person', false, ['never']),
  e('slatebox.socialSignIn', 'session', 'person', false, ['taken']),
  e('slatebox.connectSignIn', 'session', 'person', false, ['taken']),
  e('slatebox.addressProof', 'session', 'person', false, ['taken']),
  e('slatebox.signin.place', 'session', 'person', true, ['sign-out', 'expiry', 'taken'], { by: 'forgetPlace' }),
  e('slatebox.sso.verifier', 'session', 'device', false, ['taken']),
  e('slatebox.school.verifier', 'session', 'device', false, ['taken']),
  e('slatebox.school.link', 'local', 'device', false, ['taken']),
  // the step of a certificate move this tab holds, through a Sign out and the other sign-in (projects/certificateMoveSteps.mjs): 15 minutes, no words
  e('slatebox:certificate-move', 'session', 'device', false, ['taken', 'expiry', 'tab']),
  e('sb.guestStart', 'session', 'person', false, ['taken']),
  // the agent sign-in window's answer, for browsers without BroadcastChannel (enterprise/client/signin.js CHANNEL): a sign-in's
  // answer is nobody's to keep, so it goes at any end of a session (forgetAtSessionEnd)
  e('slatebox-agent-sign-in', 'local', 'person', true, ['sign-out', 'session-end']),
  // what somebody typed in Ask Slatebox before going to sign in, back in the box once (api/client/ask-draft.mjs): half an hour
  e('slatebox:ask-draft', 'local', 'device', true, ['sign-out', 'expiry', 'taken']),
  // what somebody typed on the start page before going to sign in, back in the box once, in the tab of the press: that one
  // holds the moment of it under the same name in sessionStorage, no words (start-top.mjs)
  e('sb.signInWords', 'local', 'device', true, ['sign-out', 'session-end', 'expiry', 'taken']),
  // the fingerprint of the notes copied last at this browser (components/clipboard): it says a paste is this browser's own copy, no words
  e('slatebox:copied-notes', 'local', 'device', false, ['sign-out']),
  // where the canvas looked at a kept preview, for the reload a Keep makes (api/client/kept-view.mjs): a box, no words
  e('slatebox:kept-view', 'session', 'slate', false, ['taken', 'expiry', 'tab']),
  // a learner's placements in a quiz, until the server has them (learn/own-placements.mjs): ids, a week at most; what waits is asked
  // about at a Sign out as other changes are
  e('slatebox:answers:', 'local', 'person', true, ['sign-out', 'gone', 'expiry', 'taken'], { by: 'forgetWordsHere' }),
  // where somebody last looked on a slate that opens at its beginning (api/client/last-view.mjs): boxes, no words
  e('slatebox:last-view', 'local', 'person', false, ['sign-out', 'session-end']),
  // a comment asked for before there was an account to write it with: the slate, no words (components/comment-account.mjs)
  e('slatebox:comment-asked', 'session', 'slate', false, ['taken', 'expiry', 'tab']),
  // a guest's session, until their slates have come over to the account that took over (api/common/guest-owed.mjs)
  e('slatebox:guest-owed:', 'local', 'person', false, ['sign-out', 'expiry'], { by: 'forgetGuestsHere' }),
  // how tall the parts of a slate list were (ui/components/slates/listRoom.mjs), so the page keeps their room as it loads: heights
  e('slatebox:list-room', 'local', 'device', false, ['never']),
  // whether 3D shows its grid (components/solid/gridKept.mjs): a way of looking
  e('slatebox.solidGrid', 'local', 'device', false, ['never']),
  // which of Ask Slatebox's notices this tab has shown already (api/common/workshop-notice.mjs HEARD_KEY): marks, no words
  e('slatebox:heard', 'session', 'person', false, ['sign-out', 'session-end'], { by: 'forgetHeard' }),

  // the last version put back that this browser showed a person of a slate (api/client/restoredAway.mjs): ids and a number, the newest 300
  e('slatebox:restores', 'local', 'person', false, ['never']),
  // which offers of words this browser has made already (asked-once.mjs): numbers made of them, never the words, the newest 200
  e('slatebox:asked', 'local', 'device', false, ['never']),

  // the slates kept for offline use (offline-slates.mjs, offlineDevice.js) and the service worker's caches
  e('slatebox-offline', 'indexeddb', 'person', true, ['sign-out', 'session-end', 'gone'], { by: 'forgetDevice' }),
  e('MeteorDynamicImportCache', 'indexeddb', 'device', false, ['never'], { vendor: 'meteor' }),
  e('sourcesByVersion', 'indexeddb', 'device', false, ['never'], { vendor: 'meteor' }),
  e('slatebox-shell-', 'cache', 'device', true, ['sign-out', 'session-end', 'gone'], { by: 'forgetDevice' }),
  e('slatebox-assets-', 'cache', 'device', false, ['sign-out', 'session-end', 'gone'], { by: 'forgetDevice' }),

  // Ask Slatebox and words typed (no server copy of these conversations: only this browser has them)
  e('slatebox:native-chat:', 'local', 'person', true, ['sign-out', 'gone'], { conversation: true }),
  e('slatebox-workshop-studio:', 'local', 'person', true, ['sign-out', 'gone'], { conversation: true }),
  e('slatebox-map-studio:', 'local', 'person', true, ['sign-out', 'gone'], { conversation: true }),
  // the change that waits for Keep in this tab, sealed by the server, with what is shown of it (ui/components/useWaitingPreview.js)
  e('slatebox:waits:', 'session', 'person', true, ['sign-out', 'gone', 'tab', 'expiry']),
  // the words of a note whose field is still open, for a page that goes away with it (typed-words.mjs): theirs alone, seven days
  // (a visitor without an account: in the tab alone, sessionStorage)
  e('slatebox:typed:', 'local', 'person', true, ['sign-out', 'gone', 'expiry'], { typing: true }),
  e('slatebox.workshop.v1.', 'session', 'person', true, ['sign-out', 'gone', 'tab'], { draft: true }),
  e('slatebox.map.v1.', 'session', 'person', true, ['sign-out', 'gone', 'tab'], { draft: true }),
  e('slatebox.map.import.v1.', 'session', 'person', true, ['sign-out', 'gone', 'tab'], { draft: true }),
  e('slatebox.release.v1.', 'session', 'person', true, ['sign-out', 'gone', 'tab'], { draft: true }),
  // the start page's talk: one slate's, with no person in its name, so it goes at every Sign out
  e('slatebox.startTalk.', 'local', 'device', true, ['sign-out']),
  e('slatebox:comment-draft:', 'session', 'person', true, ['sign-out', 'tab'], { by: 'forgetDrafts' }),
  e('slatebox.ownBrief', 'session', 'device', true, ['taken']),
  e('sb.startWords', 'session', 'device', true, ['sign-out', 'taken']),
  e('slatebox.keptAnswers', 'session', 'person', true, ['sign-out', 'expiry', 'tab']),
  // words a notice on the canvas offers and nothing else holds, until they are answered (api/client/offered-here.mjs)
  e('slatebox:offered', 'session', 'person', true, ['sign-out', 'taken', 'tab']),
  e('slatebox.afterReloadMessage', 'session', 'device', true, ['taken']),
  // which team a deletion whose answer never came was about: its name and whose it was, until the page has said how it ended
  // (ui/components/teams/delete-outcome.mjs). A session the server ended keeps it for that same person
  e('slatebox.deletingTeam', 'session', 'person', true, ['sign-out', 'taken', 'tab']),
  // the team whose unfinished deletion this tab has said: its id only
  e('slatebox.deletionSaid', 'session', 'device', false, ['tab']),
  e('slatebox:conversation-focus', 'session', 'slate', false, ['taken']),
  e('nativeEdit:', 'session', 'slate', false, ['taken', 'tab']),

  // slates and projects
  e('sb-recent-colours:', 'local', 'slate', false, ['never']),
  e('sb-project-recent:', 'local', 'person', false, ['never']),
  e('sb-project-tree:', 'local', 'device', false, ['never']),
  e('sb.removedAgentCards.', 'local', 'person', false, ['never']),
  e('slatebox.integrations.tab.', 'local', 'person', false, ['never']),
  e('slatebox.selfhost-hint.', 'local', 'person', false, ['never']),
  e('slatebox:last-board:', 'local', 'slate', false, ['never']),
  // the way back through linked slates: their names and the linked notes' words, this tab only
  e('sb-slate-trail', 'session', 'device', true, ['sign-out', 'tab']),
  e('sb-slate-trail-links', 'session', 'device', true, ['sign-out', 'tab']),
  e('sb-drill', 'session', 'device', false, ['tab']),
  e('sb-drill-cameras', 'session', 'device', false, ['tab']),
  // which slates' music this browser turned on or muted: their addresses and two marks, the last 200
  e('slatebox:talk-sound', 'local', 'device', false, ['never']),
  e('slatebox.livePresentation.', 'session', 'person', false, ['taken', 'tab']),
  e('sb-learn', 'session', 'device', false, ['tab']),
  e('slatebox:phone-banner', 'local', 'device', false, ['never']),
  e('slatebox:phone-editing', 'session', 'device', false, ['tab']),
  e('slatebox:phone-done', 'session', 'device', false, ['tab']),
  e('sb-canvas-welcome-seen', 'local', 'device', false, ['never']),
  e('slatebox.firstBoard:', 'session', 'slate', false, ['tab']),
  e('sb-arch-view:', 'session', 'slate', false, ['tab']),
  e('slatebox:build-greeting-closed:', 'local', 'slate', false, ['never']),
  e('slatebox.courseGuest.', 'local', 'device', false, ['never']),

  // guests', viewers' and starters' cards (a day, a flag)
  e('slatebox:guest-save-nudge:', 'local', 'slate', false, ['never']),
  e('slatebox:guest-save-leave:', 'local', 'slate', false, ['never']),
  e('slatebox:guest-save-return:', 'local', 'slate', false, ['never']),
  e('slatebox:agent-kept:', 'local', 'slate', false, ['never']),
  e('slatebox:viewer-copied:', 'local', 'slate', false, ['never']),
  e('slatebox:guest-save-nudge:session', 'session', 'device', false, ['tab']),
  e('slatebox:guest-save-return:visit', 'session', 'device', false, ['tab']),
  e('slatebox:guest-save-nudge:pending', 'session', 'device', false, ['taken']),
  e('slatebox:guest-save-nudge:more', 'session', 'device', false, ['taken']),
  e('sb.together.guest.', 'local', 'slate', false, ['never']),
  e('slatebox:teammate-nudge:seen', 'local', 'device', false, ['never']),
  e('slatebox:teammate-kept:', 'local', 'slate', false, ['never']),
  e('slatebox:agent-made-away:', 'local', 'slate', false, ['never']),
  // they made something on this slate, for the question to a new account that comes back from Google, GitHub or Microsoft
  e('slatebox:made-something:', 'session', 'slate', false, ['tab']),
  e('slatebox:agent-starters:', 'local', 'slate', false, ['never']),
  e('slatebox:agent-starters:auto', 'local', 'device', false, ['never']),
  e('slatebox:agent-starters:waiting', 'local', 'device', false, ['taken']),
  e('slatebox:joiner-keep:dismissed:', 'local', 'slate', false, ['never']),
  e('slatebox:joiner-keep:pending', 'local', 'device', false, ['taken']),
  e('slatebox:viewer-copy:dismissed:', 'local', 'slate', false, ['never']),
  e('slatebox:viewer-copy:pending', 'local', 'device', false, ['taken']),
  e('slatebox:own-slate:dismissed:', 'local', 'slate', false, ['never']),
  e('sb-joiner-keep-shown:', 'session', 'slate', false, ['tab']),
  e('sb-viewer-copy-shown:', 'session', 'slate', false, ['tab']),
  e('sb-viewer-engaged:', 'session', 'slate', false, ['tab']),
  e('slatebox:ask-closed', 'session', 'slate', false, ['taken', 'tab']),

  // this browser's preferences
  e('mui-mode', 'local', 'device', false, ['never'], { vendor: 'mui' }),
  e('slatebox.delight.sounds', 'local', 'device', false, ['never']),
  e('slatebox:solid-unit', 'local', 'device', false, ['never']),
  e('sb.export.options', 'local', 'device', false, ['never']),
  e('slatebox:editorViewCull', 'local', 'device', false, ['never']),
  e('slatebox:gpuCamera', 'local', 'device', false, ['never']),
  e('sb-classroom-strip-hidden', 'local', 'device', false, ['never']),
  e('slatebox.whatsNew.seen', 'local', 'device', false, ['never']),
  e('sb-cookie-notice', 'local', 'device', false, ['never']),
  // whether the person keeps Ask Slatebox's Tools open or closed (ask-pane.mjs): 'open' or 'closed', on this device
  e('slatebox:ask-tray', 'local', 'device', false, ['never']),
  e('slatebox:voice-mode', 'local', 'device', false, ['never']),
  e('slatebox:voice-mic-note', 'local', 'device', false, ['never']),
  e('slatebox:voice-carry', 'session', 'person', false, ['taken', 'expiry']),
  e('slatebox:live-carry', 'session', 'person', false, ['taken']),
  e('slatebox:zoom-panel', 'session', 'device', false, ['tab']),
  e('slatebox.connectTab', 'session', 'device', false, ['tab']),
  e('slatebox.recipeSetupReturn', 'session', 'device', false, ['taken']),
  e('slatebox:moved-banner', 'session', 'device', false, ['tab']),
  e('react-router-scroll-positions', 'session', 'device', false, ['tab'], { vendor: 'react-router' }),

  // the start page, growth and paying
  e('slatebox.start', 'local', 'device', false, ['never']),
  e('slatebox.welcomed', 'session', 'device', false, ['tab']),
  e('slatebox.startSave', 'session', 'device', false, ['taken']),
  e('sb.startStall', 'session', 'device', false, ['taken']),
  // when this tab last loaded its page again by itself, for a release (packages/dynamic-import client.js): once in ten minutes
  e('sb.whole', 'session', 'device', false, ['tab']),
  // until when this tab goes without a live socket, where none gets through (socket-fallback.mjs)
  e('sb.plainRequests', 'session', 'device', false, ['taken', 'tab']),
  e('sb.newSlateProject', 'session', 'device', false, ['taken']),
  e('sb-pay-after-sign-in', 'session', 'device', false, ['taken', 'expiry']),
  e('sb-offer-link', 'session', 'device', false, ['taken']),
  e('sb-growth', 'local', 'device', false, ['never']),
  e('sb-library-visitor', 'local', 'device', false, ['never']),
  e('sb-library-', 'session', 'device', false, ['tab']),
  e('sb-library-open:', 'session', 'device', false, ['tab']),
  e('sb-module-cache-purged', 'local', 'device', false, ['never']),
  e('sb-draw-again', 'session', 'device', false, ['taken']),
])

// The clearing, and its short lists, which must say what this list says (checked in scripts/browser-storage.test.mjs).
export { CONVERSATION_PREFIXES, CONVERSATIONS_GO, DEVICE_WORDS, DRAFT_PREFIXES, HISTORY_KEPT_HERE, SESSION_END, TYPED_PREFIX, forgetAtSessionEnd, forgetWordsHere, hasConversations } from './clear-browser-storage.mjs'
