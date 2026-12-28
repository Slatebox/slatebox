// Shared-link sign-up leftovers (E7) and the ready-made board's next step (E14), 2026-12-14:
//   - Huddle hidden from a visitor who only views with no saved account (huddle-visitor.mjs);
//   - an owner can turn copying off (options.allowCopy false): no Make your own copy, slates.copy refuses, the slate menu too;
//   - a guest sharer is named as their peers see them ("Teal Otter (guest)"), in the arrival line and the viewer card;
//   - the dwell step viewer-engaged (20 s on someone else's slate) for launch-watch's shared path;
//   - "Make your own slate" on a ready-made board its owner left untouched (own-slate-step.mjs).
// (The agent's reply to someone who cannot edit is in scripts/chat-intents.test.mjs.)
// Run: node --import ./scripts/one-engine.mjs --test scripts/shared-link-leftovers.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { huddleShownTo } from '../web/app/imports/api/common/huddle-visitor.mjs'
import {
  COPY_SWITCH_WORDS, VIEWER_COPY_WORDS, VIEWER_ENGAGE_MS, copyAllowed, viewerCanCopy, viewerCardLine, viewerDwellCounted, viewerDwelled,
  viewerEngagedKind, viewerEngagedSurface,
} from '../web/app/imports/api/common/viewer-copy.mjs'
import { SIDE_STEPS, STARTER_STEPS, STARTER_STEP_LABELS, VIEWER_ANONYMOUS_STEPS, VIEWER_STEP_LABELS, VIEWER_STEPS, viewerStepKind } from '../web/app/imports/api/common/growth.mjs'
import copyAction, { copyDocument, sourceOnlyOptions } from '../web/app/server/actions/slate-copy.mjs'
import { protectedOptions } from '../web/app/server/methods/native-slate-save.mjs'
import { snapshotSlate } from '../web/app/server/library/snapshot.mjs'
import { guestSharerName } from '../web/app/server/common/sharer-name.mjs'
import { presenceSecret, PROCESS_SECRET } from '../web/app/server/common/presence-secret.mjs'
import collaboratorDetails from '../web/app/server/common/collaborator-details.mjs'
import { sharedWelcomeLine } from '../web/app/imports/api/common/canvas-welcome.mjs'
import {
  OWN_SLATE_HREF, OWN_SLATE_WAIT_MS, dismissOwnSlate, ownSlateDismissed, ownSlateDue, ownSlateEligible, ownSlateKind, premadeBoard,
} from '../web/app/imports/api/common/own-slate-step.mjs'
import { AUDIT_ACTIONS } from '../web/app/server/audit/events.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const canvas = read('web/app/imports/ui/pages/Canvas.jsx')

function memoryStorage() {
  const values = new Map()
  return { getItem: (k) => (values.has(k) ? values.get(k) : null), setItem: (k, v) => values.set(k, String(v)), removeItem: (k) => values.delete(k) }
}

// ---- Huddle ------------------------------------------------------------------------------------------------------------
test('Huddle: hidden for a visitor who only views with no saved account; everyone who could be in a call keeps it', () => {
  // a visitor who only views: no account or a guest account, someone else's slate, view access only
  assert.equal(huddleShownTo({ type: 'audio', account: 'none', readOnly: true }), false)
  assert.equal(huddleShownTo({ type: 'video', account: 'guest', readOnly: true }), false)
  // a saved account (it may start a call where it may speak, and joins one as a listener), the owner, an editor or commenter
  assert.equal(huddleShownTo({ type: 'audio', account: 'member', readOnly: true }), true)
  assert.equal(huddleShownTo({ type: 'audio', account: 'guest', readOnly: true, isOwner: true }), true)
  assert.equal(huddleShownTo({ type: 'audio', account: 'none', readOnly: false }), true, 'an edit link may speak in a running call')
  assert.equal(huddleShownTo({ type: 'audio', account: 'loading', readOnly: true }), true, 'nothing is decided on a guess')
  // the slate's own setting still rules
  assert.equal(huddleShownTo({ type: 'disabled', account: 'member' }), false)
  assert.equal(huddleShownTo(), false)
})

test('Huddle: the canvas decides once, for the bar under the canvas and the header', () => {
  assert.match(canvas, /const huddleForThem = huddleShownTo\(\{ type: getHuddleType, account: huddleAccount, readOnly: Boolean\(accessLevel\.current\.isReadOnly && !accessLevel\.current\.isCommentOnly\),/)
  assert.match(canvas, /const showHuddle = Boolean\(boardLoaded && !onPhone && huddleForThem\)/)
  assert.match(canvas, /React\.useEffect\(\(\) => \{ setHuddleVisitorHidden\(huddleHiddenNow\) \}, \[huddleHiddenNow\]\)/)
  // leaving the canvas never leaves the header's Huddle hidden on the next slate
  assert.match(canvas, /React\.useEffect\(\(\) => \(\) => setHuddleVisitorHidden\(false\), \[\]\)/)
  const toolbar = read('web/app/imports/ui/components/CanvasToolbar.jsx')
  assert.match(toolbar, /const huddleHidden = useAtomValue\(huddleVisitorHidden\)/)
  assert.match(toolbar, /\{!narrow && slate && huddle !== 'disabled' && !huddleHidden && <HuddleUp \/>\}/)
  assert.match(read('web/app/imports/ui/jotai/atoms.js'), /export const huddleVisitorHidden = atom\(false\)/)
  // what the rule rests on: the server's grant lets only a saved account that may speak start a call
  assert.match(read('web/app/server/methods/huddle-provider.mjs'), /canStart: signedIn && speaking,/)
})

// ---- allowCopy ---------------------------------------------------------------------------------------------------------
test('allowCopy: on unless the owner turned it off; a viewer copies only a public slate with it on', () => {
  assert.equal(copyAllowed(undefined), true)
  assert.equal(copyAllowed({}), true)
  assert.equal(copyAllowed({ allowCopy: true }), true)
  assert.equal(copyAllowed({ allowCopy: false }), false)
  assert.equal(viewerCanCopy({ isPublic: true }), true)
  assert.equal(viewerCanCopy({ isPublic: true, allowCopy: false }), false)
  assert.equal(viewerCanCopy({ isPublic: false, allowCopy: true }), false, 'a view link alone never copies')
  assert.match(COPY_SWITCH_WORDS.label, /^Anyone can make a copy$/)
})

const found = (options, { canEdit = false, userId = 'ana' } = {}) => ({ canRead: true, canEdit, slate: { shareId: 's1', userId, options } })
const load = (slate, principal = { kind: 'guest', userId: 'g1' }, presentation = null) => copyAction.load(principal, { shareId: 's1' }, {
  deps: { resolveSlateForUser: async () => slate, publishedPresentation: async () => presentation },
})

test('slates.copy: a viewer of a public slate is refused once the owner turned copying off; an editor and the owner still copy', async () => {
  // on (by default, or said so): anyone may copy a public slate, as before
  assert.ok((await load(found({ isPublic: true }))).source)
  assert.ok((await load(found({ isPublic: true, allowCopy: true }))).source)
  // off: a viewer is refused with words that say why; a published presentation does not open it either
  await assert.rejects(load(found({ isPublic: true, allowCopy: false })), { status: 403, code: 'copy_off', message: 'The owner of this slate turned off copying.' })
  await assert.rejects(load(found({ isPublic: false, allowCopy: false }), undefined, { isPublic: true }), { status: 403, code: 'copy_off' })
  // someone who may edit, and the owner, copy whatever the switch says
  assert.ok((await load(found({ isPublic: true, allowCopy: false }, { canEdit: true }))).source)
  assert.ok((await load(found({ isPublic: false, allowCopy: false }), { kind: 'person', userId: 'ana' })).source)
  // a view link alone still never copies (unchanged)
  await assert.rejects(load(found({ isUnlisted: true })), { status: 404 })
})

test('allowCopy is the owner\'s sharing choice: a page\'s save never writes it, a copy and a library item (its snapshot drops sourceOnlyOptions) never carry it', () => {
  assert.ok(protectedOptions.has('allowCopy'))
  assert.ok(sourceOnlyOptions.includes('allowCopy'))
  const copy = copyDocument({ _id: 'a', shareId: 'a1', userId: 'ana', options: { name: 'Map', isPublic: true, allowCopy: false }, nodes: [] },
    { id: 'c', shareId: 'c1', user: { _id: 'eve' }, now: 1 })
  assert.equal(copy.options.allowCopy, undefined, 'a copy is its maker\'s to share as they like')
  assert.equal(snapshotSlate({ _id: 'a', shareId: 'a1', userId: 'ana', options: { name: 'Map', allowCopy: false }, nodes: [] }).options.allowCopy, undefined)
})

test('allowCopy: the owner\'s switch in Share (Public), its method, the audit line, the card and the slate menu follow it', () => {
  const method = read('web/app/server/methods/slateAccess.js')
  const setCopy = method.slice(method.indexOf('method[CONSTANTS.methods.slateAccess.setCopy]'), method.indexOf('method[CONSTANTS.methods.slateAccess.configureMember]'))
  assert.match(setCopy, /typeof allowCopy !== 'boolean'\) throw new Meteor\.Error\('invalid-copy'/)
  assert.match(setCopy, /const ownerId = await linkOwnerFor\(slateId, this\.userId\)\n\s*if \(!ownerId\) throw new Meteor\.Error\('unavailable', 'Only the owner can change sharing\.'\)/)
  assert.match(setCopy, /allowCopy \? \{ \$unset: \{ 'options\.allowCopy': '' \} \} : \{ \$set: \{ 'options\.allowCopy': false \} \}/)
  assert.match(setCopy, /action: 'sharing\.copyChanged', details: \{ mode: allowCopy \? 'on' : 'off' \}/)
  assert.deepEqual(AUDIT_ACTIONS['sharing.copyChanged'], { group: 'sharing', text: 'turned copying of {target} by its viewers {mode}' })
  const sharing = read('web/app/imports/ui/components/slate/SlateSharing.jsx')
  assert.match(sharing, /await Meteor\.callAsync\(CONSTANTS\.methods\.slateAccess\.setCopy, \{ slateId, allowCopy: next \}\)/)
  assert.match(sharing, /expandedPanel === 'public' && visibility === 'public' && <Box sx=\{\{ mt: 1\.5 \}\}>\n\s*<FormControlLabel data-share-allow-copy=""/)
  assert.match(sharing, /const copyShown = copyOn \?\? copyAllowed\(ownSlate\?\.options \?\? slate\?\.options\)/)
  const card = read('web/app/imports/ui/components/ViewerCopyCard.jsx')
  assert.match(card, /const canCopy = viewerCanCopy\(\{ isPublic, allowCopy \}\)/)
  assert.match(card, /\{canCopy && <Button ref=\{copyButton\}/)
  assert.match(canvas, /allowCopy=\{copyAllowed\(slate\.current\?\.options\)\} sharer=\{sharer\?\.key === id \? sharer\.name : ''\}/)
  const toolbar = read('web/app/imports/ui/components/CanvasToolbar.jsx')
  assert.match(toolbar, /user && \(manage \|\| owner \|\| \(privacy\.isPublic && copyAllowed\(slate\?\.options\)\)\) && !overlayKind && \{ key: 'copy'/)
})

// ---- the guest sharer's name -------------------------------------------------------------------------------------------
test('a guest sharer is named as their peers on that slate see them; a saved account by its profile name; nobody else', () => {
  const secret = 'relay-secret'
  const owner = { _id: 'guestOwner1', isAnonymous: true }
  const name = guestSharerName({ owner, shareId: 'shareA', secret })
  assert.match(name, /^[A-Z][a-z]+ [A-Z][a-z]+ \(guest\)$/)
  // the very name the who's-here row and their pointer carry on that slate (collaborators.init for the guest themselves)
  const settings = { slateboxAPI: { publicKey: 'pk', secretKey: secret } }
  assert.equal(collaboratorDetails({ user: owner, userId: owner._id, id: 'tab1', shareId: 'shareA', settings, access: { code: 'no' } }).userName, name)
  assert.equal(guestSharerName({ owner, shareId: 'shareA', secret }), name, 'the same for every opener')
  // a saved account is getSharerName's (profile name, never the email); no owner, no slate or no secret: nothing
  assert.equal(guestSharerName({ owner: { _id: 'm1', isAnonymous: false }, shareId: 'shareA', secret }), '')
  assert.equal(guestSharerName({ owner: null, shareId: 'shareA', secret }), '')
  assert.equal(guestSharerName({ owner, shareId: '', secret }), '')
  assert.equal(guestSharerName({ owner, shareId: 'shareA', secret: '' }), '')
  // the secret is the one people are keyed with: the relay's when set, else this process's
  assert.equal(presenceSecret(settings), secret)
  assert.equal(presenceSecret({}), PROCESS_SECRET)
  // the arrival line and the card both carry it
  assert.equal(sharedWelcomeLine({ verb: 'read-only', owner: name }), `You can view this slate, shared by ${name}.`)
  const orgs = read('web/app/server/methods/organizations.js')
  assert.match(orgs, /const slateOwner = await getSharerName\(slate\.userId\) \|\| await guestOwnerName\(slate\)/)
  assert.match(orgs, /guestSharerName\(\{ owner, shareId: slate\.shareId, secret: presenceSecret\(Meteor\.settings\) \}\)/)
  assert.match(read('web/app/server/methods/collaborators.js'), /const keySecret = \(\) => presenceSecret\(Meteor\.settings\)/)
})

test('the viewer card names who shared the slate, then what it offers', () => {
  assert.equal(viewerCardLine({ canCopy: false, sharer: 'Teal Otter (guest)' }), `Shared by Teal Otter (guest). ${VIEWER_COPY_WORDS.bodyStart}`)
  assert.equal(viewerCardLine({ canCopy: true, sharer: '  Mara   Ruiz ' }), `Shared by Mara Ruiz. ${VIEWER_COPY_WORDS.body}`)
  // nobody known, or a bare placeholder: what it offers only
  assert.equal(viewerCardLine({ canCopy: true, sharer: '' }), VIEWER_COPY_WORDS.body)
  assert.equal(viewerCardLine({ canCopy: false, sharer: 'Guest' }), VIEWER_COPY_WORDS.bodyStart)
  assert.equal(viewerCardLine(), VIEWER_COPY_WORDS.bodyStart)
  assert.match(read('web/app/imports/ui/components/ViewerCopyCard.jsx'), /data-viewer-copy-line="">\{viewerCardLine\(\{ canCopy, sharer \}\)\}/)
  assert.match(canvas, /setSharer\(isGuest && typeof trackGuest\?\.slateOwnerUserName === 'string' \? \{ key: id, name: trackGuest\.slateOwnerUserName \} : null\)/)
})

// ---- the dwell step ----------------------------------------------------------------------------------------------------
test('viewer-engaged: a side step a visitor with no account may report, kind the surface or edit', () => {
  assert.ok(VIEWER_STEPS.includes('viewer-engaged') && SIDE_STEPS.includes('viewer-engaged'))
  assert.ok(VIEWER_ANONYMOUS_STEPS.includes('viewer-engaged'))
  assert.equal(VIEWER_STEP_LABELS['viewer-engaged'], 'Stayed 20 s on someone else\'s slate')
  for (const kind of ['share', 'public', 'embed', 'edit']) assert.equal(viewerStepKind('viewer-engaged', kind), kind)
  for (const kind of ['live', 'share-copy', '', 'arch']) assert.equal(viewerStepKind('viewer-engaged', kind), null, kind)
  assert.equal(viewerEngagedSurface('edit'), 'edit')
  // 'edit' is the dwell's only: the card's own steps never take it
  assert.equal(viewerStepKind('viewer-card-shown', 'edit'), null)
  assert.equal(viewerStepKind('viewer-card-shown', 'share'), 'share')
})

test('viewer-engaged: who is counted, by which kind, and after 20 s visible', () => {
  const base = { cloud: true, account: 'none', loaded: true }
  assert.equal(viewerDwellCounted(base), true)
  assert.equal(viewerDwellCounted({ ...base, account: 'guest' }), true)
  for (const other of [{ account: 'member' }, { account: 'loading' }, { isOwner: true }, { sameTeam: true }, { cloud: false }, { loaded: false }, { overlay: true }])
    assert.equal(viewerDwellCounted({ ...base, ...other }), false, JSON.stringify(other))
  assert.equal(viewerEngagedKind({ editor: true }), 'edit')
  assert.equal(viewerEngagedKind({ embedded: true, editor: true }), 'embed')
  assert.equal(viewerEngagedKind({ isPublic: true }), 'public')
  assert.equal(viewerEngagedKind({}), 'share')
  assert.equal(VIEWER_ENGAGE_MS, 20_000)
  assert.equal(viewerDwelled({ visibleMs: 19_999 }), false)
  assert.equal(viewerDwelled({ visibleMs: 20_000 }), true)
})

test('viewer-engaged: reported once per slate in a tab, through growth.viewer, from every someone-else\'s slate', () => {
  const dwell = read('web/app/imports/ui/components/ViewerDwell.jsx')
  assert.match(dwell, /if \(sessionStorage\.getItem\(dwellKey\(shareId\)\)\) return undefined/)
  assert.match(dwell, /if \(document\.visibilityState === 'visible'\) visibleMs \+= now - last/)
  assert.match(dwell, /sessionStorage\.setItem\(dwellKey\(shareId\), '1'\)[^\n]*\n\s*reportViewer\('engaged', kind\)/)
  assert.match(read('web/app/imports/ui/components/viewerCopyReport.js'), /engaged: 'viewer-engaged' \}/)
  assert.match(read('web/app/server/growth/meteor.js'), /signup: 'viewer-signup', engaged: 'viewer-engaged' \}\[input\.step\]/)
  // mounted beside the viewer card, for editors too (an edit link), never on an overlay
  assert.match(canvas, /\{!overlayKind && id && <ViewerDwell key=\{`dwell-\$\{id\}`\} shareId=\{id\}[^\n]*\n[^\n]*\n[^\n]*isOwner=[^\n]*\n[^\n]*sameTeam=[^\n]*\n\s*editor=\{!grantedReadOnly\.current && !accessLevel\.current\.isCommentOnly\} \/>\}/)
})

// ---- Make your own slate -----------------------------------------------------------------------------------------------
test('a ready-made board: a first-run slate whose board nobody changed', () => {
  assert.equal(premadeBoard({ options: { firstRun: { key: 'welcome.ecosystem' } } }), true, 'the launch-day page (no board)')
  assert.equal(premadeBoard({ options: { firstRun: { key: 'retro' } }, creative: { revision: 0 } }), true)
  assert.equal(premadeBoard({ options: { firstRun: { key: 'retro' } }, creative: { revision: 3 } }), false, 'someone changed it')
  // an agent change kept on it, on this visit or an earlier one (the launch-day page has no board revision to say so)
  assert.equal(premadeBoard({ options: { firstRun: { key: 'welcome.ecosystem' } }, nativeConversationRevision: 1 }), false, 'an agent change was kept')
  assert.equal(premadeBoard({ options: { firstRun: { key: 'retro' } }, creative: { revision: 0 }, nativeConversationRevision: 2 }), false)
  assert.equal(premadeBoard({ options: { firstRun: { key: 'retro' } }, creative: { revision: 0 }, nativeConversationRevision: 0 }), true)
  assert.equal(premadeBoard({ options: {} }), false, 'a slate of their own making')
  assert.equal(premadeBoard(null), false)
  assert.equal(ownSlateKind({ key: 'welcome.ecosystem' }), 'welcome.ecosystem')
  assert.equal(ownSlateKind({ key: 'Retro' }), 'retro')
  assert.equal(ownSlateKind({ key: 'a b/c' }), 'board')
  assert.equal(ownSlateKind(null), 'board')
})

test('Make your own slate: the owner, untouched, after 45 s; never once they changed it, put it away, or in a frame', () => {
  const base = { premade: true, isOwner: true, loaded: true }
  assert.equal(ownSlateEligible(base), true)
  for (const other of [{ premade: false }, { isOwner: false }, { changed: true }, { loaded: false }, { overlay: true }, { embedded: true }, { dismissed: true }])
    assert.equal(ownSlateEligible({ ...base, ...other }), false, JSON.stringify(other))
  assert.equal(OWN_SLATE_WAIT_MS, 45_000)
  assert.equal(ownSlateDue({ visibleMs: 44_999 }), false)
  assert.equal(ownSlateDue({ visibleMs: 45_000 }), true)
  assert.equal(OWN_SLATE_HREF, '/new?again=1')
})

test('Make your own slate: Not now (or going) puts it away on that board for good; other boards still ask', () => {
  const storage = memoryStorage()
  assert.equal(ownSlateDismissed('b1', storage), false)
  dismissOwnSlate('b1', { storage, now: Date.UTC(2026, 11, 14) })
  assert.equal(ownSlateDismissed('b1', storage), true)
  assert.equal(ownSlateDismissed('b2', storage), false)
  assert.equal(ownSlateDismissed('', storage), false)
  // blocked storage never throws
  const blocked = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') } }
  assert.doesNotThrow(() => dismissOwnSlate('b1', { storage: blocked }))
  assert.equal(ownSlateDismissed('b1', blocked), false)
  const card = read('web/app/imports/ui/components/OwnSlateCard.jsx')
  assert.match(card, /const putAway = \(\) => \{ dismissOwnSlate\(shareId\); setDismissed\(true\); report\('ownDismissed', kind\) \}/)
  assert.match(card, /const go = \(\) => \{ dismissOwnSlate\(shareId\); report\('ownUsed', kind\) \}/)
  // it waits while a dialog is open, is said only once on screen, and is a growth card in the dock
  assert.match(card, /const showing = eligible && due && !dialogUp/)
  assert.match(card, /if \(!said\.current\) \{ said\.current = true; report\('ownShown', kind\) \}/)
})

test('Make your own slate: a change of theirs (a saved edit, a board change, an agent change kept) ends it for the visit', () => {
  const card = read('web/app/imports/ui/components/OwnSlateCard.jsx')
  assert.match(card, /const heard = \(event\) => \{ if \(event\?\.detail\?\.shareId === shareId\) setChanged\(true\) \}/)
  assert.match(canvas, /if \(edit\) markJoinerEdit\(id, edit\.type\)\n[^\n]*\n\s*if \(edit\) markOwnChange\(id\)/)
  assert.match(canvas, /onKept=\{kept => \{\n(?:\s*\/\/[^\n]*\n)+\s*markKeptChange\(id, kept\)/)
  assert.match(canvas, /onKeep=\{kept=>\{\n(?:\s*\/\/[^\n]*\n)*\s*markKeptChange\(id, kept\)/)
  // a Keep is their change; only what landed on their empty slate by itself isn't (landed.mjs)
  assert.match(read('web/app/imports/ui/common/ownChange.mjs'), /export const markKeptChange = \(shareId, kept\) => \{ if \(!kept\?\.landed\) markOwnChange\(shareId\) \}/)
  assert.match(read('web/app/imports/ui/components/workshop/useWorkshopOnCanvas.js'), /known\.current = \{ revision: result\.revision, model: result\.model \}\n[^\n]*\n\s*markOwnChange\(shareId\)/)
  assert.match(canvas, /premade=\{premadeBoard\(nativeBoard\)\} firstRun=\{nativeBoard\?\.options\?\.firstRun \?\? null\}/)
})

test('Make your own slate is counted with the starter steps, kind the board\'s key', () => {
  for (const step of ['own-slate-shown', 'own-slate-used', 'own-slate-dismissed']) {
    assert.ok(STARTER_STEPS.includes(step) && SIDE_STEPS.includes(step), step)
    assert.ok(STARTER_STEP_LABELS[step], step)
  }
  assert.match(read('web/app/server/growth/meteor.js'), /ownShown: 'own-slate-shown', ownUsed: 'own-slate-used', ownDismissed: 'own-slate-dismissed' \}\[input\.step\]/)
})
