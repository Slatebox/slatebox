/* eslint-disable no-underscore-dangle */
import { randomBytes } from 'node:crypto'
import { deckSaved, liftSaved } from '../tips/deck.mjs'
import { Meteor } from 'meteor/meteor'
import { check, Match } from 'meteor/check'
import { canEditSlate, canReadSlate, deckAuthorMayKeep, findSlate } from '../common/slate-access'
import { lookTeamOf } from '../teams/look-team'
import { checkCopies } from '../learn/check-copy-meteor.js'
import { apart } from '../blocks/meteor'
import { withShownAuthor } from '../common/outside-names-meteor'
import { slateInArchive, slateProjectRoleOf } from '../projects/access-meteor'
import { ENDED_CLASS_SHARING } from '../sharing/ended-class.mjs'
import { goesWithEndedClass } from '../sharing/ended-class-meteor'
import { PUBLISHED_ORDER, asVisitorsPlay, changedSincePublished, keepsForVisitors, playingDeck, publishedNow, replacedDecks, wordsUnseen } from './published-deck.mjs'
import { googlePicturesFirst, guestRefusal, openPicturesForDecks, openPicturesUnasked, ownPicturesOpen, pictureForDeck, refusePastCopies, searchGoogleThenOwn, searchOwnPictures, svgToPng, searchPictures } from './images'
import { generateImagesFor, settlePicture } from './stabilityai'
import { agentPicturesRefusal, refuseAgentPictures } from '../classroom/outside-search-meteor.js'
import { fetchPublicImage } from '../common/safe-fetch.mjs'
import { publishedPictureSvg } from '../common/shared-picture.mjs'
import { Random } from 'meteor/random'
import { storeFile, storedFileBase } from '../common/fileStore'
import { queuePreviews, removePreviewNow } from '../upload-removal'
import { keptWithItsSlate, previewKeyOf, withdrawPresentation } from './presentation-removal'
import { finishSnapshot } from '../common/presentationSnapshot.mjs'
import { DEFAULT_PRESET_QUERY, currentLogo, defaultPreset } from '../../imports/api/common/brandSettings.mjs'
import { shownContainerStyle } from '../../imports/api/common/slateBackground.mjs'
import { barColors } from '../../imports/api/common/team-style.mjs'
import CONSTANTS from '../../imports/api/common/constants'
import {
  SlatePresentations,
  SlatePresentationConversations,
  Slates,
  OrganizationSettings,
  SystemSettings,
} from '../../imports/api/common/models'
import { PLAN_VERSION, deckBehindSlate, isPagePlaceholder, isTrivialLayout, needsPlan, planFailureReason, planKey, planQuality, plannedFor, presentDeckFind, publishedBoardStyle, workshopDeck } from '../../imports/ui/components/presentations/presentationPlan.mjs'
import {
  EMPTY_SLATE, MAX_SAID_CHARS, TOO_MANY_NOTES,
  PLAN_HEDGE_MS, PLAN_OUTPUT_TOKENS, planEstimateMicros, planFunctions, planModels, planWithAI, presentationPrompts, planFlight, reusableDeck, sanitizeLayout, singleFlight,
} from './presentationRequest.mjs'
import { FIXED_PRICES, actionCeilingMicros, aiPrice } from '../metering/prices.mjs'
import { composeInfographicDeck } from '../../imports/ui/components/presentations/presentationInfographic.mjs'
import { asksForPages, composePagesDeck } from '../../imports/ui/components/presentations/presentationPages.mjs'
import { designHere } from '../../imports/api/common/design/flag.mjs'
import { workshopScenes } from '../../imports/ui/components/presentations/workshopScenes.mjs'
import req from './ai/req'
import { currentAIAction, delivered, giveBackRequest, giveBackSearches, keepActionOpen, markNothingMade, runAIAction, runSearches } from '../metering/context.mjs'
import { checkThereWith } from '../metering/open-charges.mjs'
import { workOn } from '../teams/working-on.mjs'
import { resolveRequestConnection } from './ai/ai-settings'
import { POINTS_OUTPUT_TOKENS, POINTS_TIME_LIMIT_MS, pointsEstimateMicros, pointsFunctions, pointsLooks, pointsBy, pointsPrompts } from './presentationPoints.mjs'
import {
  LICENCE_FILTER, MAX_DECK_IMAGES, MAX_DECK_IMAGES_PER_DAY, PLAYER_SLATE_FIELDS, deckRecord, imageEstimateMicros, ogCardReady, pictureChange, pictureTime, playerSlate, withPieces, shortenedWords, withoutShownBefore,
  presentationName, resolveDirectionImages, revertChange, sanitizeBakedDeck, sanitizeDirectionShape, styleChange,
} from './presentationDeck.mjs'
import { carryImages, composeDeck, deckQuality, directionToWear, normalizeDirection, pendingImages } from '../../imports/ui/components/presentations/presentationCompose.mjs'
import { cleanStyleRef } from '../../imports/ui/components/presentations/presentationStyles.mjs'
import { stampQuality } from '../../imports/api/common/presentation-quality.mjs'
import { isHiddenLine, marksIn, marksOf, stillBlank } from '../../imports/api/common/hidden-lines.mjs'
import { PICTURES_HINT, PLACES_HINT, deckPicturesAsked, namesPictures, pictureWishField, picturesDecided } from './deck-pictures-asked.mjs'
import { refinementWithout, typedWords } from '../../imports/api/common/refinement-words.mjs'
import { pushInDeckRecord } from '../../imports/ui/components/presentations/presentationPushIns.mjs'
import { presentedSlateLayout } from './presentationLayout.mjs'
import { wordless } from '../../imports/api/common/slate-layout-core.mjs'
import { promptsKey } from '../ai-control/prompts/index.mjs'
import { audit } from '../audit/recorder.mjs'
import { TOO_MUCH, plainDeckDrawingInTurns, plainSetInTurns } from '../common/plain-stored.mjs'
import { deckWornStyle, playsWornStyle } from '../../imports/ui/components/presentations/presentationBake.mjs'
import { quotingArt, waitingNotes } from '../../imports/api/common/waiting-notes.mjs'
import { drawnWithout } from '../../imports/ui/components/presentations/untold.mjs'
import { quizzesOn } from '../common/past-quizzes.mjs'
import { holdsGraded, mayBeOfPast, rowUnanswered } from '../common/unanswered.mjs'
import {
  HIDING_FIELDS, SAID_FIELDS, canShowAgain, conversationWithout, deckChange, deckForReader, deckMarker, decksWithoutHidden, forgetHeldOf, forgetHiddenOf, heldWords, layoutKept, layoutWithout, linesBack, linesBlanked, linesLeftOut, lookBeforeStyle, losesLines, revertedSteps, rewriteLines,
  saidIn, stepsLose, stillShows, storedDeck, undrawnOf,
} from './hidden-decks.mjs'
import { playerLogo } from './organization-settings-core.mjs'
import { sharingRefusal } from '../sharing/sharing-refusal.mjs'
import { freeWhenNothingMade, placeNow, samePlan, saidOfNone, saidOfSteps, saidOfWords, stepOnScreen } from './presentationReply.mjs'
import { changedSteps, framesKept, goneSteps, heldTo, inRuns, playAgain, scenesHeld, stepList, stepsMeant, wholeTo } from './presentationHold.mjs'
import { SCENE_PROBLEMS, saveScenes, saveSteps, wholeLists } from './presentationScenes.mjs'
import { STEP_NOTES_MOST } from '../../imports/api/common/step-changes.mjs'
import { draftedNotes, notesCarried, notesForSteps, notesMoved, stepKey, withoutSpeakerNotes } from '../../imports/api/common/speaker-notes.mjs'
import { BEFORE_STYLE, GONE_STEPS, HELD_WORDS, ORIGINAL_NAMES, PUBLISHED_AS, REWRITTEN, SAVE_MARK } from '../../imports/api/common/presentation-private.mjs'
import { shownVisibility } from '../../imports/api/common/shared-link.mjs'
import { shownName } from '../../imports/api/common/person-name.mjs'
import { asKept, cleanLift, decided, heldDeck, heldDirection, heldLook, heldPlaces, heldSteps, keptInPlan, liftField, liftedStep, oneTalk, saidStepByStep, sentPlaces, stepGivenOut, stepWritten, withLifts, withNamesOf, wroteOnGone, movedUnsaid } from '../../imports/api/common/presentation-lift.mjs'
import { named as isNamed, stepId } from '../../imports/api/common/step-ids.mjs'
import { namesForOriginal, originalNamed } from '../../imports/api/common/original-names.mjs'
import { withoutMadeUp } from '../../imports/api/common/lines-before.mjs'
import { asItPlays, changedByHand, keptBefore } from '../../imports/api/common/kept-steps.mjs'
import { liftAsk } from '../../imports/api/common/lift-ask.mjs'
import { TIMETABLE_MOST, TIMETABLE_PROBLEMS, forVisitors, readTimetable, timetableWithLeftOut } from '../../imports/api/common/presentation-timetable.mjs'
import { placed, saysHow } from '../../imports/api/common/step-words.mjs'
import { solidsHere } from '../../imports/api/common/solids/flag.mjs'
import { cameraDeck, isBakedDeck, playableDeck, withOwnSteps } from '../../imports/ui/components/presentations/presentationBake.mjs'
import { applyLift } from '../../imports/ui/components/presentations/liftApply.mjs'
import { plannedLifts } from '../../imports/ui/components/presentations/liftPlan.mjs'
import { boardAreas } from '../actions/beside-boards.mjs'
import { hasOwnLook, smallSlate } from '../../imports/ui/components/presentations/smallTalk.mjs'
import { pagesInCopy } from '../../imports/ui/components/presentations/designPlay.mjs'
import { firstBoard, slateBoards } from '../../imports/api/common/slate-boards.mjs'
import { sameCopy } from './same-copy.mjs'
import { ownPhotosShown } from '../../imports/api/common/published-photos.mjs'
import { waitsForPhoto } from '../../imports/api/common/design/empty-place.mjs'
import { outWords } from './ai/abort-words.mjs'
import { openedRows } from '../slates-opened/store'
import { slateIsGone } from '../slate-reports/gone'

// The largest slate copy a published deck keeps for its live player (characters of JSON).
const MAX_SLATE_JSON = 5_000_000
// The largest picture a deck copies into Slatebox's storage.
const MAX_PICTURE_BYTES = 6 * 1024 * 1024
const today = () => new Date().toISOString().slice(0, 10)
// Every note id in a sanitized layout (the AI's drafted notes are kept only for notes on the slate).
function layoutIds(layout) {
  const ids = []
  const stack = [...(layout?.nodes || [])]
  while (stack.length) {
    const node = stack.pop()
    if (node?.nodeId != null) ids.push(String(node.nodeId))
    stack.push(...(node?.childrenNodes || []))
  }
  return ids
}

// How the canvas names what a board draws (slateboxjs workshopNodeIds; b2:… on a further board).
const BOARD_PART = /^(?:b\d+:)?(?:(?:lane|card|column|caption|image|question)-|rules-board$)/

// A published deck's look, made on the server: its direction checked against the layout its
// deck was planned for, its style, and the slate copy the player draws. → null without one.
// A slate of one or two notes has no style to check: with 3D on, its talk keeps the slate copy alone ({ slateJSON }), and
// plays on the live stage over it (smallTalk.mjs).
// A slate as its canvas opens it (slateBackground.mjs shownContainerStyle): one stored without a background (a board made on the
// server, an import) is on the team's style, and one whose background names no color is on white. A copy made without one goes by
// the saved slate's.
// (the team: whose look the presentation wears, below)
async function onItsBackground(slate, saved, userId) {
  const own = slate?.options?.containerStyle ?? saved?.options?.containerStyle
  const orgId = own ? null : await lookTeamOf(saved ?? { userId })
  const team = orgId ? defaultPreset(await OrganizationSettings.find({ orgId, ...DEFAULT_PRESET_QUERY }).fetchAsync())?.value : null
  return { ...slate, options: { ...slate?.options, containerStyle: shownContainerStyle(own, team) } }
}

async function publishedLook({ userId, slateShareId, presentation, presentationData, direction, style, slateJSON: sent, viewpoints, ownPhotos }) {
  const directed = Boolean(direction && typeof direction === 'object' && Array.isArray(direction.steps))
  if (!directed && hasOwnLook(presentation)) return null
  const { layout: planned } = sanitizeLayout(presentation.presentationData ?? presentationData)
  if (!planned) return null
  const saved = await checkCopies.startForEveryone(await Slates.findOneAsync({ shareId: slateShareId }, { fields: { ...HIDING_FIELDS, ...PLAYER_SLATE_FIELDS, shareId: 1, userId: 1, orgId: 1 } }))
  // (a small talk plays its copy where 3D is on; a design's page does wherever the studio is)
  if (!directed && !solidsHere() && !(designHere() && saved?.nodes?.some((node) => node?.options?.page))) return null
  // The saved slate, when it has every note the deck shows; otherwise (an edit not saved yet) the
  // editor's own copy, cut down the same way to what the player draws.
  const wanted = [], hidden = saved ? waitingNotes(saved) : new Set(), art = quotingArt(saved?.nodes, hidden)
  const layout = wordless(planned, undrawnOf(saved?.nodes, hidden, [planned])) // (its steps are checked, and filled in, without the words a board hides by now)
  const walk = (nodes) => (nodes || []).forEach((node) => { wanted.push(String(node.nodeId)); walk(node.childrenNodes) })
  walk(layout.nodes)
  // (a step put in since the talk was planned can show the board, which that layout does not have)
  if (!sent) for (const { nodeIds } of Array.isArray(viewpoints) ? viewpoints : []) wanted.push(...(nodeIds ?? []).map(String).filter((id) => BOARD_PART.test(id)))
  const idsIn = (copy) => new Set(JSON.parse(copy).nodes.map((node) => String(node.options.id)))
  // Published again as it is (publishAgain): what its own copy never had is not missed now. The layout names a board's lanes and
  // cards, which are no notes of the saved slate: a talk planned before the board came was published without them. One that lost
  // its copy over them (2.71.0) gets it back: with no copy at all, only those are not missed, and none that a step shows (such a
  // talk plays over the slate's drawing, which has the board).
  const own = typeof sent === 'string' && sent === presentation.slateJSON ? idsIn(sent) : null
  const inStep = new Set([viewpoints, presentation.viewpoints, direction?.steps, presentation.deck?.steps].flatMap((steps) => (Array.isArray(steps) ? steps : [])).flatMap((step) => step?.nodeIds ?? []).map(String))
  const notMissed = (id) => (own ? !own.has(id) : !sent && BOARD_PART.test(id) && !inStep.has(id))
  const covers = (copy) => {
    if (!copy) return false
    const ids = idsIn(copy)
    return wanted.every((id) => ids.has(id) || hidden.has(id) || art.has(id) || notMissed(id))
  }
  // (its colors, fonts and drawings as plain values, as a save stores them: common/plain-stored.mjs)
  let shortened = null
  const copyOf = async (open) => {
    const slate = await onItsBackground(open, saved, userId)
    const copy = playerSlate({ ...(await plainSetInTurns(slate)), creative: saved?.creative, boards: saved?.boards }, { ownPhotos })
    shortened = copy?.shortened
    return withPieces(copy?.slateJSON ?? null, slate)
  }
  let slateJSON = saved ? await copyOf(saved) : null
  if (!covers(slateJSON) && typeof sent === 'string' && sent.length <= MAX_SLATE_JSON) {
    try { slateJSON = await copyOf(JSON.parse(sent)) } catch { slateJSON = null }
  }
  if (!covers(slateJSON) || slateJSON.length > MAX_SLATE_JSON) return null
  if (!directed) {
    // (a design keeps its pages however many notes stand on them: they are what a visitor goes through, designPlay.mjs)
    if (!(smallSlate(slateJSON) || (designHere() && pagesInCopy(slateJSON).length)) || slateBoards(saved).length) return null
    const now = sentSlate(sent), left = (id) => hidden.has(id) || art.has(id)
    if (showsLess(slateJSON, saved, left) || showsLess(slateJSON, now, left)) return null
    // (the slate's drawing is as the page has it: an edit that is not saved, or one the page has not seen, is in one of the two alone)
    return !now || sameCopy(slateJSON, await copyOf(now).catch(() => null)) ? { slateJSON } : null
  }
  const ref = cleanStyleRef(style || direction.style)
  // (a direction has room for so many steps: the scenes added after some of them are in the talk's steps, and take none of it)
  const checked = normalizeDirection(directionToWear(direction, layout).direction, layout, { name: saved?.options?.name || '' })
  return { direction: { ...checked, style: ref }, style: ref, slateJSON, shortened }
}

// Whether the published copy of a slate shows less than the slate does: a note, a person's own picture or drawing, a text
// cut short, a gradient, a shadow, a glow or a line of its text with a look of its own, a line, its words, or an end somebody put in a place of its own. The slate's drawing has all of it.
// hidden: whether a note is one a board hides, which no copy has.
const LINE_ENDS = ['sourceAnchor', 'targetAnchor', 'sourcePoint', 'targetPoint']
const cutShort = (own, now) => { const [all, some] = [String(own ?? ''), String(now ?? '')]; return Boolean(all.trim()) && all.length > some.length && all.startsWith(some) }
const LOOKS = ['fillGradient', 'elevation', 'shadowColor', 'glow', 'textLines', 'numeric']
const hasLook = (look) => (Array.isArray(look) ? look.some(Boolean) : Boolean(look))
const showsLess = (copy, slate, hidden) => {
  const kept = new Map(JSON.parse(copy).nodes.map((node) => [String(node.options.id), node]))
  return (slate?.nodes || []).some((node) => {
    const own = node?.options, now = kept.get(String(own?.id))
    if (!now) return own?.id != null && !hidden(own.id)
    if ((own.image && !now.options.image) || (own.svgContent && !now.options.svgContent) || (!waitsForPhoto(own) && cutShort(own.text, now.options.text))
      || LOOKS.some((key) => hasLook(own[key]) && !hasLook(now.options[key]))) return true
    return (node.relationships?.associations || []).some((line) => line && kept.has(String(line.parentId ?? own.id)) && (line.targetPoint || kept.has(String(line.childId)))
      && !now.relationships.associations.some((its) => String(its.childId) === String(line.childId) && !cutShort(line.label, its.label) && LINE_ENDS.every((end) => !line[end] || its[end])))
  })
}
// The slate as the page that publishes it sent it, which may have an edit that is not saved yet. → the slate, or null
const sentSlate = (sent) => {
  if (typeof sent !== 'string' || sent.length > MAX_SLATE_JSON) return null
  try { const slate = JSON.parse(sent); return Array.isArray(slate?.nodes) ? slate : null } catch { return null }
}

// A searched picture, copied into Slatebox's own storage: a published deck never hotlinks a stranger's server (their link may
// vanish, or count its viewers). One from the open collections goes by its id: cleaned, its credit and license inside the file, a
// smaller size when the full one is too large (server/pictures). Google's is a public https image within the size cap
// (safe-fetch.mjs). → url or null
async function copyPicture(link, userId, item) {
  if (item?.picture?.id) return pictureForDeck({ userId, id: item.picture.id, withinMs: 6000 })
  const image = await fetchPublicImage(link, { maxBytes: MAX_PICTURE_BYTES, timeoutMs: 4000 }).catch(() => null)
  if (!image?.bytes) return null
  const ext = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' }[image.contentType] || 'img'
  const now = new Date()
  const key = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/presentation_${userId}_${Random.id()}.${ext}`
  return storeFile({ body: image.bytes, key, contentType: image.contentType }).catch(() => null)
}

// How many new pictures this person's decks of this slate found today (the daily cap).
async function picturesFoundToday(slateShareId, userId) {
  const rows = await SlatePresentations.find({ slateShareId, userId, imagesDay: today() }, { fields: { imagesFound: 1 } }).fetchAsync()
  return rows.reduce((sum, row) => sum + (Number(row.imagesFound) || 0), 0)
}

/**
 * The deck's pictures: those found before are reused (by query), the rest are searched (licensed
 * for reuse, copied into Slatebox's storage), else generated, within `timeLimitMs`. One counted
 * action covers the searches, pre-checked by the meter at what they may cost at most, and each generated
 * picture is its own; a refusal (no credits) or no image service leaves the style's own art. A picture that arrives late goes to
 * `onLate`. asked: the words of whoever wants the presentation ask for pictures (deck-pictures-asked.mjs); without them none is
 * searched for or generated, unless the operator turned them on for every presentation (pictureSearch.presentations). → { direction, found }
 */
/** Whether a deck shows any picture of its own (found, copied or generated), not only its style's drawn art. */
const hasPictures = (direction) => [direction?.cover, ...(direction?.steps ?? []).flatMap((step) => [step?.image, ...(step?.images ?? [])])].some((one) => one?.url)

/**
 * A direction whose pictures still to find are only those `places` allow: 'cover', or the notes of a step (a list of ids). Pictures
 * it has (found, copied, carried from before) all stay. Only what is searched for is held back: the deck keeps every slot the
 * planner wrote (picturesFoundAt), so a person's own press for a picture there still has its query (presentationDeck pictureChange).
 */
export function picturesOnlyAt(direction, places) {
  if (!direction) return direction
  const out = structuredClone(direction)
  const open = (image) => Boolean(image?.url)
  if (out.cover && !open(out.cover) && !places.includes('cover')) delete out.cover
  for (const step of out.steps ?? []) {
    const ids = [step?.nodeIds ?? []].flat().map(String)
    if (places.some((place) => Array.isArray(place) && place.some((id) => ids.includes(id)))) continue
    if (step.image && !open(step.image)) delete step.image
    if (Array.isArray(step.images)) {
      step.images = step.images.filter(open)
      if (!step.images.length) delete step.images
    }
  }
  return out
}

/** The pictures found for the slots picturesOnlyAt left, put back into the whole direction. */
function picturesFoundAt(whole, found) {
  const out = structuredClone(whole)
  const fill = (mine, theirs) => (theirs?.url && mine && !mine.url ? theirs : mine)
  if (out.cover) out.cover = fill(out.cover, found?.cover)
  ;(out.steps ?? []).forEach((step, at) => {
    const there = found?.steps?.[at]
    if (step.image) step.image = fill(step.image, there?.image)
    if (Array.isArray(step.images) && step.images.length === there?.images?.length) step.images = step.images.map((one, k) => fill(one, there.images[k]))
  })
  return out
}

export async function deckPictures(direction, { user, slateShareId, earlier = [], timeLimitMs, onLate, inApp = false, asked = false, places = null, costs = null }) {
  const kept = carryImages(direction, earlier)
  // Nobody asked for pictures, and the operator has not turned them on for every presentation: none is searched for, from Google or
  // the open collections, and none is generated (the owner's rule); the slots stay, showing their art, for a person's own press.
  // Those carried from the version before stay.
  if (!asked && !openPicturesUnasked()) return { direction: kept, found: 0 }
  // asked for on particular steps ("I think step 4 needs a photo"): found for those only, put back into the whole deck
  const only = asked && places
  const carried = only ? picturesOnlyAt(kept, places) : kept
  const whole = (result) => (only ? { ...result, direction: picturesFoundAt(kept, result.direction) } : result)
  // a presentation shows an https picture only (presentationCompose.mjs stepImageUrl): on a server whose own files have another
  // address none is searched for, copied or generated, as none could be kept
  if (!storedFileBase().startsWith('https://')) return { direction: kept, found: 0 }
  const room = Math.min(MAX_DECK_IMAGES, MAX_DECK_IMAGES_PER_DAY - await picturesFoundToday(slateShareId, user._id))
  const wanted = Math.min(pendingImages(carried), Math.max(0, room))
  if (!wanted || !timeLimitMs) return { direction: kept, found: 0 }
  // a student's deck, and any of a class slate, keeps the style's own art: no picture is searched for or generated from the words there
  if (await agentPicturesRefusal({ userId: user._id, shareId: slateShareId })) return { direction: kept, found: 0 }
  const searchMs = Math.max(800, Math.round(timeLimitMs * 0.6))
  // made in the app by a registered person who is no student: from the open collections, which cost nothing. Only a picture that is
  // generated is a counted action, each its own, so a person with nothing left still has the free ones.
  const who = { userId: user._id, shareId: slateShareId }
  const own = inApp && await ownPicturesOpen(who)
  const generate = (prompt) => generateImagesFor(user, { prompts: [prompt], width: 768, height: 512, slateShareId }, { unpaid: costs?.pictures })
  const free = () => resolveDirectionImages(carried, {
    timeLimitMs,
    max: wanted,
    search: (query) => searchOwnPictures({ query, limit: 5, withinMs: searchMs }),
    copy: (link, item) => copyPicture(link, user._id, item),
    generate,
    track: keepActionOpen,
    onLate,
  }).catch((error) => {
    console.warn('Presentation pictures were not found:', error?.reason || error?.message)
    return { direction: kept, found: 0 }
  })
  // Google's first, for who has them today, while it answers (methods/images.js googlePicturesFirst)
  if (own && !(await googlePicturesFirst(who))) return whole(await free())
  // (a picture that is generated sets its own price aside, before it is asked for: methods/stabilityai.js countedPicture)
  const estimateMicros = imageEstimateMicros(wanted, { prices: { search: FIXED_PRICES.imageSearch, generate: 0 } })
  let request = null
  const copied = new Set()
  // Pictures were found, and none could be copied into Slatebox, or none that was copied is in the presentation: nobody got one of them,
  // so the searches aren't charged. One is in it: they stay charged, and are open until that is known.
  const settled = async () => {
    if (!copied.size) return giveBackSearches(request)
    // (not saved: they go back with everything else it cost, settlePictures)
    if (!await costs?.over) return
    return await costs.holds(copied) ? delivered(request) : giveBackSearches(request)
  }
  const late = new Set()
  return runSearches({ feature: 'image-search', kind: 'imageSearch', estimateMicros, userId: user._id, makes: PRESENTATION }, (group) => (request = group, costs?.searches.push(group), resolveDirectionImages(carried, {
    timeLimitMs,
    max: wanted,
    // Google's, and the open collections where the operator turned them on (methods/images.js); time is left for the copying
    search: (query) => {
      const given = { query, limit: 5, filter: LICENCE_FILTER, strict: true, careful: true, withinMs: searchMs }
      return own ? searchGoogleThenOwn(given) : searchPictures(given)
    },
    copy: (link, item) => copyPicture(link, user._id, item).then((url) => { if (url) copied.add(url); if (request) request.used = copied.size > 0; return url }),
    generate,
    track: (pending) => { late.add(pending); pending.then(() => late.delete(pending)); return keepActionOpen(pending) },
    onLate,
  }))).then(async (made) => {
    if (!late.size && !copied.size) await settled()
    else {
      // (one that is still being copied may come late: the presentation is answered without waiting for it)
      const known = Promise.all(late).then(settled).catch((error) => console.error('[pictures] a search could not be given back yet', error?.message))
      if (!late.size) costs?.known.push(known)
    }
    return made
  }).catch((error) => {
    // nothing left for Google's: the free ones cost nothing
    if (own) return free()
    console.warn('Presentation pictures were not found:', error?.reason || error?.message)
    return { direction: carried, found: 0 }
  }).then(whole)
}

// What is charged before its presentation is saved is open until then (metering/open-charges.mjs): the presentation carries the names of
// the requests that paid for it, written with it, so that it is known to be there when the server stops right after.
const PRESENTATION = Object.freeze({ kind: 'presentation' })
checkThereWith(PRESENTATION.kind, async ({ by }) => Boolean(await SlatePresentations.findOneAsync({ paidBy: by }, { fields: { _id: 1 } })))
const paidWith = (row, names) => ({ paidBy: [...new Set([...(row?.paidBy ?? []), ...names, currentAIAction()?.actionId].filter(Boolean))].slice(-40) })

// A picture that arrived after its deck was saved: kept in the deck (never an orphaned file). → whether it is in it now
async function keepLatePicture(presentationId, hit, paidBy = null) {
  for (let tries = 0; tries < SAVE_TRIES; tries += 1) {
    const row = await SlatePresentations.findOneAsync({ _id: presentationId }, { fields: { direction: 1, style: 1, deck: 1, viewpoints: 1, viewpointsManuallyChanged: 1, presentationData: 1, imagesDay: 1, imagesFound: 1, paidBy: 1, [SAVE_MARK]: 1 } })
    const kept = row ? await pictureKept(presentationId, await asStored(row), hit, row[SAVE_MARK] ?? null, paidBy) : false
    if (kept !== null) return kept
    await savePause(tries)
  }
  return false
}
async function pictureKept(presentationId, row, hit, mark, paidBy) {
  // → whether it is in the deck now; null: another save came between (saveDeck), so the deck is read again
  if (!row.direction?.steps) return false
  const direction = carryImages(row.direction, [[hit]])
  if (JSON.stringify(direction) === JSON.stringify(row.direction)) return false
  let layout = row.presentationData
  try { layout = typeof layout === 'string' ? JSON.parse(layout) : layout } catch { return false }
  // (in a worn style its deck plays, and says whose each line is: those steps stay)
  const viewpoints = isBakedDeck(row.deck) ? null : asKept(row.viewpoints, composeDeck(layout, direction, { style: row.style }).steps, new Set(layoutIds(layout)), row.viewpointsManuallyChanged)
  const found = (row.imagesDay === today() ? Number(row.imagesFound) || 0 : 0) + 1
  const saved = await saveDeck(presentationId, { direction, ...(viewpoints && { viewpoints }), imagesDay: today(), imagesFound: found, ...paidWith(row, [paidBy]) }, mark)
  return saved === null ? null : Boolean(saved)
}

// A deck Slatebox makes again in place of its own: what the presenter wrote goes with its steps (speaker-notes.mjs notesMoved;
// every other save: saveDeck). was: its steps before. Written only over the notes it read, so words typed meanwhile stay.
const MOVE_TRIES = 5
// drafted: the notes a plan comes with (an infographic's): taken where a step has none of its own (notesCarried). known: which
// step each of the new ones was, where that is certain (keptInPlan).
async function moveNotes(presentationId, was, now, { drafted = [], known = null } = {}) {
  for (let tries = 0; tries < MOVE_TRIES; tries += 1) {
    const { speakerNotes } = await SlatePresentations.findOneAsync({ _id: presentationId }, { fields: { speakerNotes: 1 } }) ?? {}
    if (!speakerNotes?.length && !drafted.length) return
    const moved = drafted.length ? notesCarried(was, speakerNotes, now, drafted, known) : notesMoved(was, now, speakerNotes, known)
    if (JSON.stringify(moved) === JSON.stringify(speakerNotes ?? []) || await SlatePresentations.updateAsync({ _id: presentationId, speakerNotes: speakerNotes ?? { $exists: false } }, { $set: { speakerNotes: moved, [SAVE_MARK]: Random.id() } })) return
  }
}

const method = {}

const publicationChanged = () => new Meteor.Error('stale', 'The published version changed. Reopen this dialog to see the current version.')

// A presentation is made and published only by someone who may edit the slate it presents.
// A slate with a workshop is presented like any other: its lanes open the presentation.
// inPage: asked by the slate's page, so an edit link of its project counts too.
async function guardPresentation(shareId, userId, { inPage = false } = {}) {
  if (typeof shareId !== 'string' || !shareId) throw new Meteor.Error('invalid-presentation', 'Choose a slate to present.')
  const slate = await Slates.findOneAsync({ shareId }, { fields: { _id: 1, userId: 1, orgId: 1, shareId: 1, projectId: 1, options: 1, 'creative.model': 1, boards: 1 } })
  if (!slate || !await canEditSlate(userId, slate, { inPage })) throw new Meteor.Error('slate-denied', 'You do not have permission to present this slate.')
  return slate
}

// What is published stays when a link is switched off: someone here by the project's link alone publishes nothing.
async function guardPublishing(shareId, userId) {
  const slate = await guardPresentation(shareId, userId, { inPage: true })
  if (!await canEditSlate(userId, slate)) throw new Meteor.Error('own_right_required', 'Only people this project is shared with by name can publish from it.')
  return slate
}

const slateWorkshop = slate => firstBoard(slate)?.model.workshop ?? null

// A presentation row is a deck: it has the viewpoints a presenter plays.
const deck = { viewpoints: { $type: 'array' } }

// Rows left by the removed workshop-only publication (`workshop-presentation-<shareId>`) hold no
// deck. They are removed once, at startup; until a deck is published, the slate's /present link
// says the presentation is unavailable.
Meteor.startup(async () => {
  try {
    await SlatePresentations.rawCollection().deleteMany({ _id: { $regex: '^workshop-presentation-' } })
  } catch {
    console.warn('Unable to remove the retired workshop publications')
  }
})

// The published presentation of a slate, which /present/<shareId> plays to anyone: the deck
// published last by someone who could edit that slate, whether or not they are still in its team (published-deck.mjs). Also what an oEmbed of the /present
// link embeds (server/oembed), and what the API, MCP and exec read (actions/mount.js publishedPresentation).
// slateDetails: the slate row (userId, orgId, shareId, options). withSteps (an export): only a deck with
// at least one step counts.
export async function publishedDeckOf(slateDetails, { withSteps = false } = {}) {
  if (!slateDetails?.userId || typeof slateDetails.shareId !== 'string') return null
  const published = await SlatePresentations.find({
    slateShareId: slateDetails.shareId,
    isPublished: true,
    ...deck,
    ...(withSteps && { 'viewpoints.0': { $exists: true } }),
  }, { sort: PUBLISHED_ORDER }).fetchAsync()
  const row = await playingDeck(published, slateDetails, (userId) => deckAuthorMayKeep(userId, slateDetails))
  // (as it was published, whatever its owner has changed since: published-deck.mjs)
  return row && withOwnSteps(asVisitorsPlay(row, (await SlatePresentations.findOneAsync({ _id: row._id }, { fields: { [PUBLISHED_AS]: 1 } }))?.[PUBLISHED_AS]))
}

/** A published presentation as it went up, to ask what became of it since: its visitors have it as it was then (published-deck.mjs). */
const wentUp = (id) => SlatePresentations.findOneAsync({ _id: id }, { fields: { isPublished: 1, snapshotGeneration: 1, viewpoints: 1, deck: 1, direction: 1, style: 1, timetable: 1, showNarrative: 1, viewpointsManuallyChanged: 1, [PUBLISHED_AS]: 1 } })
const changedSinceUp = async (id) => { const row = await wentUp(id); return changedSincePublished(row, row?.[PUBLISHED_AS]) }

/**
 * A published talk as its link gives it out (the player, the page's head, an embed, a link preview): without what its slate's boards hide
 * now, whenever it was published and whatever it plays over, and without its picture while that was made with it. Nothing stored
 * changes: all of it is there again as soon as the board shows the note. A quiz on the slate is in it unanswered, as whoever opens it finds it. mayEdit(): whoever may edit the slate has the talk whole; a
 * course's check goes by the check's own rule for everyone.
 */
export async function deckGivenOut(given, { mayEdit = async () => false } = {}) {
  if (!given) return given
  const { timetable: _named, ...whole } = given, row = { ...whole, ...forVisitors(given), ...['deck', 'direction'].reduce((out, key) => (given[key] ? { ...out, [key]: { ...given[key] } } : out), {}) }
  // (what a step is called, and who chose what of its scene, is its owner's)
  for (const [of, key] of [[row, 'viewpoints'], [row.deck, 'steps'], [row.direction, 'steps']]) if (Array.isArray(of?.[key])) of[key] = of[key].map(stepGivenOut)
  const { nodes: _nodes, ...light } = HIDING_FIELDS
  const boards = await checkCopies.start(await Slates.findOneAsync({ shareId: row.slateShareId }, { fields: light }))
  if (boards && !waitingNotes(boards).size && !holdsGraded(boards) && !mayBeOfPast(row, boards)) return row
  const slate = boards && await checkCopies.start(await Slates.findOneAsync({ shareId: row.slateShareId }, { fields: { ...HIDING_FIELDS, options: 1 } }))
  if (!slate) return null // (deleted since)
  if (!await checkCopies.onCourse(slate) && await mayEdit()) return row
  const shown = deckForReader(row, slate)
  // (one that played as a drawing, or in a style, plays over its copy of the slate once those say an answer)
  return shown.svg || isBakedDeck(shown.deck) || !shown.slateJSON || (row.svg === undefined && !isBakedDeck(row.deck)) ? shown : { ...shown, deck: cameraDeck(shown.slateJSON, shown.viewpoints) }
}

// What the planner's own answer is answered with, in the conversation kept about a plan.
const PLAN_RECEIVED = 'Viewpoints received.'

// A slate's published decks in the order the link reads them.
const publishedRows = (slateShareId, whose = {}) => SlatePresentations.find(
  { slateShareId, isPublished: true, ...whose, ...deck }, { sort: PUBLISHED_ORDER, fields: { _id: 1, userId: 1, publishedAt: 1 } }
).fetchAsync()

// Who changes or takes down a published deck: whoever may edit the slate it presents. In a read-only
// archive (last term's class) nobody may, and its author, still in that project, keeps theirs.
async function mayChangePublished(userId, row) {
  const slate = await findSlate({ shareId: row.slateShareId })
  if (!slate) return row.userId === userId
  if (await canEditSlate(userId, slate)) return true
  if (row.userId !== userId || !await slateInArchive(slate)) return false
  return slate.userId === userId || Boolean(await slateProjectRoleOf(slate, await Meteor.users.findOneAsync(userId), { publicView: false }))
}

/** The published player's bar for a slate: its team's colors and square logo, as this viewer may see them. */
export async function playerChrome(slateDetails) {
  const none = { presentationMenuBgColorKey: null, presentationControlsColorKey: null, logoUrl: null }
  if (!slateDetails?.userId) return none
  const orgId = await lookTeamOf(slateDetails)
  // The team's one slate style for the bar colors, and the square logo in use: the newest one
  // not removed (brandSettings.mjs, the same pick as the brand kit page).
  const orgSettings = orgId ? await OrganizationSettings.find({
    orgId,
    $or: [
      { ...DEFAULT_PRESET_QUERY },
      { type: 'logo', 'value.logoType': 'squareLogo' },
    ],
  }).fetchAsync() : []
  // the team's one slate style (the default preset), whatever made the slate
  const bar = barColors(defaultPreset(orgSettings)?.value)
  return {
    presentationMenuBgColorKey: bar.presentationMenuBgColorKey,
    presentationControlsColorKey: bar.presentationControlsColorKey,
    logoUrl: await playerLogo(currentLogo(orgSettings, 'squareLogo')?.value?.url, {
      base: storedFileBase(),
      orgId,
      viewer: async () => (Meteor.userId() ? Meteor.users.findOneAsync(Meteor.userId(), { fields: { orgId: 1, teams: 1 } }) : null),
    }),
  }
}

method[CONSTANTS.methods.presentations.forPlayer] = async ({
  slateShareId,
  asPublished,
  forPlayback = false,
  live = false,
}) => {
  if (typeof slateShareId !== 'string' || !slateShareId) return null
  let presentationMenuBgColorKey = null
  let presentationControlsColorKey = null
  let logoUrl = null
  if (asPublished) {
    const slateDetails = await Slates.findOneAsync(
      { shareId: slateShareId },
      {
        fields: {
          lastSaved: 1,
          userId: 1,
          orgId: 1,
          shareId: 1,
          options: 1,
          projectId: 1,
        },
      }
    )

    ;({ presentationMenuBgColorKey, presentationControlsColorKey, logoUrl } = await playerChrome(slateDetails))

    const mayEdit = async () => Boolean(Meteor.userId()) && canEditSlate(Meteor.userId(), slateDetails, { inPage: true })
    let presentation = await deckGivenOut(await publishedDeckOf(slateDetails), { mayEdit })
    // (kept apart from its owner: as a slate with nothing published, server/blocks)
    if (presentation && await apart(Meteor.userId(), slateDetails.userId)) presentation = null

    // Its author has it as visitors do too, and is told that changes wait for Publish. Presenting it to everyone on the slate (`live`), they have it as it is now.
    let waits = false
    if (presentation && live !== true && presentation.userId === Meteor.userId()) {
      const row = await wentUp(presentation._id), as = row?.[PUBLISHED_AS]
      waits = changedSincePublished(row, as) || Boolean(wordsUnseen(row, as))
    }
    if (presentation && live === true && presentation.userId === Meteor.userId()) {
      presentation = await deckGivenOut(await asStored(await SlatePresentations.findOneAsync({ _id: presentation._id })), { mayEdit })
    }
    // (a slate that is closed after a report plays for nobody, its own people's decks neither)
    if (!presentation && forPlayback && Meteor.userId() && (slateDetails || !await slateIsGone(slateShareId))) {
      [presentation] = await decksAsHiddenNow([await asStored(await SlatePresentations.findOneAsync({ slateShareId, userId: Meteor.userId(), ...deck }, { sort: { version: -1 } }))])
    }

    presentation = await withShownAuthor(presentation, slateDetails, Meteor.userId())
    if (presentation && presentation.userId !== Meteor.userId()) presentation = asItPlays(withoutShownBefore(presentation)) // (nor the words of a step they took out)

    const ret = {
      // The author's speaker notes are theirs: anyone else plays the deck without them.
      presentation: presentation && presentation.userId !== Meteor.userId() ? withoutSpeakerNotes(presentation) : presentation,
      presentationMenuBgColorKey,
      presentationControlsColorKey,
      logoUrl,
      ...(waits && { waits: true }),
      // (who stops a presentation with a timetable is offered the slate itself, where anybody may open it)
      ...(presentation?.timetable && { opensSlate: shownVisibility(slateDetails) === 'public' }),
    }

    return ret
  }

  const user = await Meteor.userAsync()
  if (!user) return null
  const stored = await slateIsGone(slateShareId) ? [] : await asStored(await SlatePresentations.find(
    { slateShareId, userId: user._id, ...deck },
    { sort: { version: -1 } }
  ).fetchAsync()), presentations = await decksAsHiddenNow(stored, { marked: true })
  // (which of its steps are the original's, for "Revert to original" of a style older than their names)
  for (const [at, row] of stored.entries()) if (deckWornStyle(row)) { const names = await originalNames(row); if (names) presentations[at] = { ...presentations[at], [ORIGINAL_NAMES]: names } }
  // one version is the published one, also while an older one is still to be taken down
  const replaced = new Set((await replacedDecks(await publishedRows(slateShareId, { userId: user._id }))).map((row) => row._id))
  for (const row of presentations) if (replaced.has(row._id)) delete row.isPublished
  // one published while a board hid some of its lines, and the board answered since: Present offers to publish it again
  const [up] = presentations.filter((row) => row.isPublished), held = up && await SlatePresentations.findOneAsync({ _id: up._id }, { fields: { [HELD_WORDS]: 1 } })
  if (held?.[HELD_WORDS] && canShowAgain(held[HELD_WORDS], await hidingSlate(slateShareId))) up.publishAgain = true
  // (or changed since: visitors have it as it was published until it is published again)
  if (up) {
    const row = await wentUp(up._id), as = row?.[PUBLISHED_AS]
    if (changedSincePublished(row, as)) up.changedSince = true
    else if (wordsUnseen(row, as)) up.wordsUnseen = true
  }

  const slateDetails = await Slates.findOneAsync(
    { shareId: slateShareId },
    { fields: { lastSaved: 1, userId: 1, orgId: 1, shareId: 1, options: 1, projectId: 1, sharingRevision: 1 } }
  )
  // The deck the public link plays when someone else published it: whoever may edit the slate may take it down.
  const playing = await publishedDeckOf(slateDetails)
  const publishedByOther = playing && playing.userId !== user._id && await canEditSlate(user._id, slateDetails)
    ? { _id: playing._id, author: (await withShownAuthor(playing, slateDetails, user._id)).author || null }
    : null

  // here by the project's link alone: they present it and publish nothing (guardPublishing), so the page offers none of it
  const mayPublish = !slateDetails || await canEditSlate(user._id, slateDetails) || !await canEditSlate(user._id, slateDetails, { inPage: true })

  const slateHasChangedSincePresentationWasCreated =
    presentations[0]?.timestamp <= slateDetails?.lastSaved

  // (what the published one wears; for somebody who may not read the slate, or one not saved yet, their own team's, which says nothing of it)
  const barOf = slateDetails && await canReadSlate(user._id, slateDetails, { inPage: true }) ? await lookTeamOf(slateDetails) : user.orgId
  if (barOf) {
    const orgSettings = await OrganizationSettings.find({ orgId: barOf, ...DEFAULT_PRESET_QUERY }).fetchAsync()
    const bar = barColors(defaultPreset(orgSettings)?.value)
    presentationMenuBgColorKey = bar.presentationMenuBgColorKey
    presentationControlsColorKey = bar.presentationControlsColorKey
  }

  return {
    presentations,
    presentationMenuBgColorKey,
    presentationControlsColorKey,
    publishedByOther,
    mayPublish,
    slateHasChangedSincePresentationWasCreated,
  }
}

/**
 * The published deck's share card, rendered after the call that needs it: a styled deck's title
 * card in its style (its words as paths, its cover inlined: the renderer has no web fonts and
 * fetches nothing), else its first step (common/shared-picture.mjs), and where that cannot be
 * drawn as its visitors see it (a photo is on it) the slate's snapshot. It is kept only while `generation` is still the
 * version's (a newer publish wins).
 */
async function renderShareCard(presentationId, generation, { look = null, rawSVG = null, over = null } = {}) {
  try {
    const card = look ? await ogCardReady({ direction: look.direction, style: look.style, fetchImage: (url) => fetchPublicImage(url, { maxBytes: MAX_PICTURE_BYTES, timeoutMs: 4000 }) })
      : over && await over().then(publishedPictureSvg).catch(() => null)
    if (!card && !rawSVG) return
    await finishSnapshot(
      () => svgToPng({
        svg: card || rawSVG,
        fileName: `present_${presentationId}_${generation}`,
        skipTimestamp: true,
        includeWidthHeight: true,
        ...(card && { resizeOptimization: false }), // (1200 by 630 already)
      }),
      async ({ url, width, height }) => {
        return SlatePresentations.updateAsync(
          { _id: presentationId, isPublished: true, snapshotGeneration: generation },
          { $set: { imageUrl: url, imageWidth: width, imageHeight: height } }
        )
      },
      (url) => discardSnapshot(presentationId, url)
    )
  } catch {
    console.warn('Unable to finish a presentation snapshot')
  }
}

// A preview about to be taken off its presentation: written down first, so it goes even when this server stops in between.
// (an hour on it is looked at: one that is still shown then stays)
async function previewGoes(presentationId, url) {
  const key = previewKeyOf(url, presentationId)
  if (key) await queuePreviews([key], { waitMs: 60 * 60 * 1000 }).catch(() => console.warn('Unable to queue a presentation snapshot'))
}

async function discardSnapshot(presentationId, url) {
  const key = previewKeyOf(url, presentationId)
  if (!key) return
  // A previously remixed presentation may still use the same image.
  if (await SlatePresentations.findOneAsync({ isPublished: true, imageUrl: url }, { fields: { _id: 1 } })) return
  await removePreviewNow(key)
}

async function withdrawVersion(query) {
  const shown = await SlatePresentations.findOneAsync(query, { fields: { imageUrl: 1 } })
  if (shown?.imageUrl) await previewGoes(shown._id, shown.imageUrl)
  // Atomically detach the image and invalidate every outstanding renderer for this version.
  const previous = await withdrawPresentation(query)
  if (previous?.imageUrl) await discardSnapshot(previous._id, previous.imageUrl)
}

/** Every published deck of these slates (by share id) comes down with its picture, whoever published it: they go with an ended class. */
export async function takeDownOn(shareIds) {
  for (const { _id } of await SlatePresentations.find({ slateShareId: { $in: shareIds }, isPublished: true }, { fields: { _id: 1 } }).fetchAsync()) await withdrawVersion({ _id, isPublished: true })
}

// The decks another published one has taken the place of come down: each only as it was read, so one published again in the
// meantime stays. Two people publishing at once each end here after their own is up, so the later one is what is left.
async function withdrawReplaced(slateShareId, mayEdit) {
  for (const row of await replacedDecks(await publishedRows(slateShareId), mayEdit)) {
    await withdrawVersion({ _id: row._id, isPublished: true, publishedAt: row.publishedAt ?? null })
  }
}

const takeDownDenied = () => new Meteor.Error('slate-denied', 'Only someone who can edit this slate can take its presentation down.')
/** A published deck this person may take down: { name, shareId }; refused for anyone else, and null when it is not published. */
export async function publishedToTakeDown(userId, presentationId) {
  const deck = await SlatePresentations.findOneAsync({ _id: presentationId, isPublished: true }, { fields: { slateShareId: 1, userId: 1, name: 1 } })
  if (!deck) return null
  if (!await mayChangePublished(userId, deck)) throw takeDownDenied()
  return { name: deck.name || 'Presentation', shareId: deck.slateShareId ?? null }
}

/**
 * Take a published deck down, for the person's own button and for links.turnOff (server/actions/links.mjs): whoever may
 * edit the slate it presents. → the share id of that slate, or null when it was not published.
 */
export async function takeDownPublished(userId, presentationId) {
  const deck = await publishedToTakeDown(userId, presentationId)
  // an older one still to be taken down goes first, or the link would play it again
  const slateOf = deck?.shareId && await findSlate({ shareId: deck.shareId })
  if (slateOf) {
    const edits = await canEditSlate(userId, slateOf) // in a read-only archive nobody does: other people's stay
    await withdrawReplaced(deck.shareId, (other) => !edits || canEditSlate(other, slateOf))
  }
  await withdrawVersion({ _id: presentationId, isPublished: true })
  if (deck?.shareId) await audit.record({ action: 'presentation.unpublished', target: { type: 'slate', id: deck.shareId }, slateId: deck.shareId })
  return deck?.shareId ?? null
}

method[CONSTANTS.methods.presentations.unpublish] = async ({ presentationId }) => {
  const user = await Meteor.userAsync()
  if (!user) return null
  if (typeof presentationId !== 'string') throw publicationChanged()
  await takeDownPublished(user._id, presentationId)
  return true
}

method[CONSTANTS.methods.presentations.publish] = async (args) => {
  const user = await Meteor.userAsync()
  return user ? asAsked(await publishDeck(user, args), args) : null
}
// Its address; for a page that asks (tellShortened) also what to tell whoever published it: { url, shortened, asDrawn? }.
const asAsked = ({ url, shortened, asDrawn }, { tellShortened }) => (tellShortened ? { url, shortened: shortenedWords(shortened), ...(asDrawn && { asDrawn }) } : url)
// author: whose version it is, when not the user's own (publishAgain, which has asked first). Something else of it saved in the
// meantime is not lost: it is made ready again from what is stored then.
async function publishDeck(user, args, author = user._id) {
  for (let tries = 0; tries < SAVE_TRIES; tries += 1) {
    const done = await publishOnce(user, args, author)
    if (done) return done
    await savePause(tries)
  }
  throw stillSaving()
}
const SAVE_TRIES = 20
// Each step sent with the caption of the stored step it is (places: presentation-lift.mjs heldPlaces): what plays, and in which
// order, is the page's; the words are the stored ones.
const withStoredCaptions = (sentSteps, storedSteps, places) => sentSteps.map((step, i) => {
  const words = storedSteps[places[i]]?.narrative
  return typeof words === 'string' && words !== step.narrative ? { ...step, narrative: words } : step
})
const savePause = (tries) => new Promise((resolve) => { setTimeout(resolve, Math.random() * 20 * (tries + 1)) })
// (a hidden line whose words are nowhere any more, or one a page from before the marks would lose: nothing is written)
const changedSince = () => new Meteor.Error('presentation-changed', 'This presentation was changed in the meantime. Open it again to go on.')
const stillSaving = () => new Meteor.Error('presentation-busy', 'This presentation is being changed right now. Try again in a moment.')
// → { url, shortened (playerSlate), asDrawn }, or null when another save came between
async function publishOnce(user, {
  slateShareId,
  version,
  svg,
  rawSVG,
  background,
  orientData,
  presentationData,
  viewpoints,
  manualViewpointChanges,
  intentionId,
  direction,
  style,
  slateJSON,
  boardStyle,
  leftOut = null,
  marks = false,
}, author) {
  /* eslint-disable no-param-reassign -- what the page sent, without what the slate's boards hide by now */
  check(slateShareId, String)
  check(slateJSON, Match.Maybe(String))
  check(boardStyle, Match.Maybe(String))
  check(direction, Match.Maybe(Object))
  check(style, Match.Maybe(Match.OneOf(String, Object)))
  const slateOf = await guardPublishing(slateShareId, user._id)
  // A published deck plays at /present/<shareId> to anyone with the link: the one sharing rule
  // (sharing/sharing-refusal.mjs) asks first, so a student account (Slatebox Classes) publishes nothing.
  // Last term's class is refused by guardPresentation (canEditSlate). Unpublishing stays open.
  const account = await Meteor.users.findOneAsync({ _id: user._id }, { fields: { classroom: 1 } })
  const refusal = sharingRefusal({ user: account, endedClass: await goesWithEndedClass(slateOf._id), kind: 'publish' })
  if (refusal) throw new Meteor.Error(refusal.code, refusal.message)
  check(leftOut, Match.Maybe([{ line: String, text: String }]))
  const own = await SlatePresentations.findOneAsync({ slateShareId, version, userId: author }, { fields: { [SAVE_MARK]: 1, [REWRITTEN]: 1 } }), mark = own?.[SAVE_MARK] ?? null
  const row = await SlatePresentations.findOneAsync({
    slateShareId,
    version,
    userId: author,
  })
  let presentation = await asStored(row)
  const names = presentation && await originalNames(presentation)
  // console.log('got prezi', presentation)
  if (!presentation) {
    throw new Meteor.Error('presentation-not-found', 'Presentation not found')
  }

  // The drawing is read before anything changes: one that is not taken leaves the version published before as it is.
  let drawing = await plainDeckDrawingInTurns(svg).catch(async (error) => {
    if (error.code === 'drawing_unreadable') {
      const before = await SlatePresentations.findOneAsync({ slateShareId, isPublished: true, ...deck }, { fields: { _id: 1 } })
      error.message = `This presentation was not published: its drawing ${error.why === TOO_MUCH ? 'is too large to show' : 'can\'t be read'}.${before ? ' The version published before stays published.' : ''}`
    }
    throw error.code ? new Meteor.Error(error.code.replaceAll('_', '-'), error.message) : error
  })

  // What the page sent has the lines a board hides blank already: this person's own deck keeps their words (hidden-decks.mjs).
  const saved = await hidingSlate(slateShareId), heldNow = forgetHeldOf(saved, presentation)
  // (its direction as it is stored, when that is what was sent; else in a checked shape)
  const itsLines = await keptLines(presentation, own), ownSteps = presentation.viewpoints
  if (!marks && heldNow && (losesLines(presentation.viewpoints, viewpoints, heldNow.told) || losesLines(presentation.direction, direction, heldNow.told))) throw changedSince()
  const sent = itsLines.back({ viewpoints, direction, viewpointsManuallyChanged: manualViewpointChanges })
  // A step put in 3D or added in another window, or by an agent, that this page has not heard of is published too: from here on
  // it goes through whatever the page's own steps do, with its words. (nothing is saved between this and the write: SAVE_MARK)
  const known = Array.isArray(sent.viewpoints) ? heldPlaces(presentation, sent.viewpoints, null, null, { up: true }) : null
  if (known) sent.viewpoints = heldSteps(presentation, sent.viewpoints, null, null, { up: true })
  // So does its direction, which is saved with every change too: one an older page has would bring its old captions back.
  if (known && direction && isNamed(viewpoints) && presentation.direction?.steps?.length) sent.direction = presentation.direction
  if (itsLines.lost() || (heldNow && ((viewpoints && stepsLose({ stored: presentation, now: sent.viewpoints, over: itsLines.over(), notes: noteIds(saved), told: heldNow.told })) || (direction && presentation.automatic !== true && linesBlanked(presentation.direction, sent.direction, heldNow.told))))) throw changedSince()
  if (direction && heldNow) sent.direction = JSON.stringify(sent.direction) === JSON.stringify(presentation.direction) ? presentation.direction : sanitizeDirectionShape(sent.direction)
  let full = { ...saidIn(presentation), ...(heldNow ? Object.fromEntries(Object.entries(sent).map(([key, value]) => [key, value ?? presentation[key]])) : sent) }
  // The steps' captions as they are stored: a page saves each caption as it is written, so what it sends of the others is what
  // it read, and a caption another tab or person saved since stands (only this page's own changes are laid over the stored).
  if (known && Array.isArray(ownSteps)) full.viewpoints = withStoredCaptions(full.viewpoints, ownSteps, known.from)
  // One list goes up, whatever form it is played from: the deck of a style has these steps in this order.
  const oneList = oneTalk(full, { fresh: true, wrote: true, before: ownSteps })
  Object.assign(full, oneList)
  if ('deck' in oneList) { if (!full.deck) delete full.deck; presentation = { ...presentation, deck: full.deck } }
  // A line of the publish window written over by another tab or person since this page asked: the same line changed in both
  // places is refused (the window keeps what was typed), never published over what was saved.
  if ((leftOut || []).some(({ line, text }) => text.trim() && Object.hasOwn(own?.[REWRITTEN] ?? {}, line))) throw changedSince()
  if (presentationData) presentationData = layoutKept(presentation.presentationData, presentationData, heldNow, saved.nodes)
  // What was written in the dialog for its lines, each by its mark: another page may have moved the steps since the question.
  // The words count also when the board was answered meanwhile and the line is not left out any more.
  const written = (leftOut || []).map(({ line, text }) => [line, itsLines.words(line), text.replace(/\s+/g, ' ').trim().slice(0, 500)]).filter(([, was, now]) => was && now)
  const said = new Map(written.map(([, was, now]) => [was, now]))
  let forget = forgetHiddenOf(saved, presentation, presentationData), kept = null
  if (forget) {
    // A deck planned while a board was answered, and the board cleared since: it goes out without the lines that give the
    // answer away. Never unseen: its owner is told which they are, and publishes without them or with other words.
    const lineMark = (await marking())(presentation), lines = linesLeftOut(full, forget, lineMark), asked = new Set((leftOut || []).map(({ line }) => line))
    if (said.size) {
      full = rewriteLines(full, said)
      forget = forgetHiddenOf(saved, { ...presentation, ...full }, presentationData)
    }
    const again = new Set(said.values()), still = linesLeftOut(full, forget, lineMark), wrong = still.some(({ text }) => again.has(text))
    if (still.length && (wrong || still.some(({ line }) => !asked.has(line)))) {
      const many = still.length > 1
      throw new Meteor.Error('lines-left-out', leftOut && !wrong ? 'This presentation was changed in the meantime. Look at its lines again.' : leftOut ? 'One of the new lines gives an answer away too. Write it another way, or leave it empty.'
        : `${many ? `${still.length} lines` : '1 line'} of this presentation ${many ? 'give' : 'gives'} away an answer that a board on this slate still hides. ${many ? 'They are' : 'It is'} left out of the published version. Open the presentation again to write something else there.`,
      // (each by its number among the lines first left out: the page keeps what was written for the others)
      { lines: still.flatMap(({ step, what, text }) => (again.has(text) ? written.filter(([, , now]) => now === text).map(([line]) => ({ line, step, what, again: true, text }))
        : lines.filter((one) => one.text === text).map(({ line }) => ({ line, step, what })))) })
    }
    const shown = forget(full), ownLayout = presentationData
    if (presentationData) presentationData = layoutWithout(presentationData, forget.undrawn)
    if (shown.name !== full.name) shown.name = slateOf.options?.name || 'Presentation';
    ({ viewpoints, direction, viewpointsManuallyChanged: manualViewpointChanges } = shown)
    // The page that sent the drawing may not know yet that a board was cleared: its notes go here at the latest.
    drawing = drawnWithout(drawing, forget.undrawn, forget.onLines)
    if (rawSVG) rawSVG = drawnWithout(await plainDeckDrawingInTurns(rawSVG).catch(() => null), forget.undrawn, forget.onLines)
    kept = heldWords({ ...full, ...(ownLayout && { presentationData: ownLayout }) }, { ...shown, ...(ownLayout && { presentationData }) }, forget)
    // (the presenter's own notes go to nobody else: presentations.forPlayer)
    if (kept) delete kept.words.speakerNotes
    presentation = { ...presentation, ...shown, speakerNotes: presentation.speakerNotes }
  } else {
    if (said.size) { full = rewriteLines(full, said); presentation = { ...presentation, ...full } }
    ({ viewpoints, direction, viewpointsManuallyChanged: manualViewpointChanges } = full)
  }
  // (the fields of the row a visitor is sent beside the steps just sent: without those lines, or with them again)
  const cleared = !forget && presentation === row ? {} : Object.fromEntries(['name', 'description', 'direction', 'deck', 'quality', 'timetable'].filter((key) => presentation[key] != null).map((key) => [key, presentation[key]]))

  const rewritten = itsLines.rewritten(said)
  const speakerNotes = presentation.speakerNotes?.length ? notesMoved(ownSteps, full.viewpoints, presentation.speakerNotes, known) : null
  const snapshotGeneration = Random.id()
  const presentationUrl = `${Meteor.settings.public.baseUrl}/present/${slateShareId}`

  // The published deck plays on a live canvas for anyone with the link. What it plays is built
  // here, never taken as sent: the slate copy from the saved slate (only what the player needs),
  // the direction checked against the slate it was planned for (its notes, honest numbers and
  // quotes, safe picture links), and a known style.
  const played = await publishedLook({ userId: user._id, slateShareId, presentation, presentationData, direction, style, slateJSON, viewpoints, ownPhotos: ownPhotosShown(account) }), look = played?.direction ? played : null
  // Published without a look, it plays over the drawing just made: a copy of the slate from an earlier publishing would play in its place,
  // without a board that came since. A style worn on the slate still plays over the copy it was worn with. A small talk's own copy counts as played.
  const dropsCopy = !played && (Boolean(forget) || !isBakedDeck(presentation.deck))
  // A board's deck plays over the slate's drawing dressed in the presenter's style (BasePresent boardDress): the
  // published page wears the same dress. A known style only; a deck with its own look wears that.
  const dress = publishedBoardStyle(boardStyle, look)

  if (presentation.imageUrl) await previewGoes(presentation._id, presentation.imageUrl)
  // The new version goes up in one write, and only then does the one before come down: whoever opens the link in between, or
  // after a stop in between, gets the whole new one (PUBLISHED_ORDER).
  const up = await SlatePresentations.updateAsync(
    { _id: presentation._id, [SAVE_MARK]: mark },
    {
      $unset: { imageUrl: '', imageWidth: '', imageHeight: '', ...(dress ? {} : { boardStyle: '' }), ...(dropsCopy ? { slateJSON: '' } : {}), ...(oneList.deck === null ? { deck: '' } : {}), ...(kept ? {} : { [HELD_WORDS]: '' }) },
      $set: {
        [SAVE_MARK]: Random.id(),
        isPublished: true,
        publishedFor: slateShareId,
        quizzes: quizzesOn(slateOf),
        ...(dress ? { boardStyle: dress } : {}),
        snapshotGeneration,
        [PUBLISHED_AS]: publishedNow(snapshotGeneration),
        svg: drawing,
        intentionId,
        background,
        orientData,
        presentationData,
        viewpoints,
        ...cleared,
        ...(look ? { direction: Array.isArray(viewpoints) ? heldDirection(viewpoints, look.direction) : look.direction, style: look.style, slateJSON: look.slateJSON } : played ? { slateJSON: played.slateJSON } : {}),
        // A style worn on the slate plays its deck over the published slate (which carries the art).
        ...(look && presentation.deck?.version === 5 ? { deck: presentation.deck } : {}),
        url: presentationUrl,
        viewpointsManuallyChanged: manualViewpointChanges, // carry any changes forward
        ...(kept ? { [HELD_WORDS]: kept } : {}),
        ...(rewritten ? { [REWRITTEN]: rewritten } : {}),
        ...(names ? { [ORIGINAL_NAMES]: names } : {}),
        ...(speakerNotes ? { speakerNotes } : {}),
      },
      $currentDate: { publishedAt: true },
    }
  )
  if (!up) return null
  // the slate's class was ended meanwhile: the end may have looked for published decks before this one was up
  if (await goesWithEndedClass(slateOf._id)) {
    await withdrawVersion({ _id: presentation._id, isPublished: true })
    throw new Meteor.Error('class_ended', ENDED_CLASS_SHARING)
  }

  // It is published: what fails from here on is no error to the person. An older version still marked is not played or listed
  // as published, and the next publish or unpublish takes it down.
  try {
    await withdrawReplaced(slateShareId, (userId) => canEditSlate(userId, slateOf))
    // the picture this version had, from when it was published before
    if (presentation.imageUrl) await discardSnapshot(presentation._id, presentation.imageUrl)
  } catch {
    console.warn('Unable to take down the version of a presentation published before')
  }

  const overWhat = async () => {
    const slate = played?.slateJSON ? JSON.parse(played.slateJSON) : await onItsBackground(await Slates.findOneAsync({ _id: slateOf._id }, { fields: { options: 1, nodes: 1, creative: 1, boards: 1, projectId: 1 } }), null, user._id)
    return { slate, row: { ...presentation, viewpoints } }
  }
  // async produce the image so it doesn't hold up the publish
  setTimeout(() => renderShareCard(presentation._id, snapshotGeneration, { look, rawSVG, over: !look && overWhat }), 100)

  await audit.record({ action: 'presentation.published', target: { type: 'slate', id: slateShareId }, slateId: slateShareId })
  // (asDrawn: it has a look, and the copy could not be used, so the slate's own drawing is played)
  return { url: presentationUrl, shortened: look?.shortened, asDrawn: Array.isArray(direction?.steps) && !look }
}

// A board hides its answers again: a talk published before is stored as it was and goes out without them (deckGivenOut).
// Whoever may edit the slate is told, and can publish it again with other lines in their place. Shared links are asked and changed by whoever keeps them (connectSharedLinks).
const sharedLinks = { count: async () => 0, update: async () => 0 }
/** links: { count(slate, user) → how many of the slate's shared links still show what its boards hide now; update(slate, user) } */
export const connectSharedLinks = (links) => { Object.assign(sharedLinks, links) }
async function editedSlate(slateShareId) {
  const user = await Meteor.userAsync()
  check(slateShareId, String)
  const slate = user && await findSlate({ shareId: slateShareId })
  return slate && await canEditSlate(user._id, slate) ? { user, slate } : null
}
method[CONSTANTS.methods.presentations.stillShown] = async ({ slateShareId }) => {
  const found = await editedSlate(slateShareId)
  if (!found) return null
  const [row, saved] = [await publishedDeckOf(found.slate), await hidingSlate(slateShareId)]
  return { talk: Boolean(row && stillShows(row, saved)), links: await sharedLinks.count(found.slate, found.user) }
}
method[CONSTANTS.methods.presentations.publishAgain] = async ({ slateShareId, leftOut, tellShortened = false }) => {
  const found = await editedSlate(slateShareId), up = found && await publishedDeckOf(found.slate)
  // (what was changed since goes up too, so that is for whoever changed it to say)
  if (up && up.userId !== found.user._id && await changedSinceUp(up._id)) throw new Meteor.Error('presentation-changed-since', `${(await withShownAuthor(up, found.slate, found.user._id)).author || 'Its author'} has changed this presentation since it was published. Ask them to publish it again.`)
  const row = up && await asStored(await SlatePresentations.findOneAsync({ _id: up._id }))
  if (!row) throw new Meteor.Error('presentation-not-found', 'This presentation is not published any more, or you cannot edit its slate.')
  // (as it is, from what is stored: its steps, its drawing and its style)
  return asAsked(await publishDeck(found.user, { slateShareId, version: row.version, svg: row.svg, rawSVG: row.svg, background: row.background, orientData: row.orientData, presentationData: row.presentationData, viewpoints: row.viewpoints,
    manualViewpointChanges: row.viewpointsManuallyChanged, intentionId: row.intentionId, direction: row.direction, style: row.style, slateJSON: row.slateJSON, boardStyle: row.boardStyle, leftOut }, row.userId), { tellShortened })
}
method[CONSTANTS.methods.presentations.updateLinks] = async ({ slateShareId }) => {
  const found = await editedSlate(slateShareId)
  if (!found) throw new Meteor.Error('slate-denied', 'Only someone who can edit this slate can update its links.')
  return sharedLinks.update(found.slate, found.user)
}

const asLayout = (stored) => { try { return typeof stored === 'string' ? JSON.parse(stored) : stored } catch { return null } }
// What takes the words of the notes the slate's boards hide now out of a kept deck (hidden-decks.mjs), or null.
const noteIds = (slate) => new Set((slate?.nodes || []).map((node) => String(node?.options?.id)))
// (a course's knowledge check hides what it hides from a learner who starts it, for its author's own decks too: where the chips
// lie on the author's slate says nothing. learn/check-copy.mjs)
export const hidingSlate = async (shareId) => checkCopies.startForEveryone(await Slates.findOneAsync({ shareId }, { fields: HIDING_FIELDS }))
/** The same slate as this person is given a deck of it that somebody published: a quiz on it as everybody starts it, unless they may edit the slate. */
export async function hidingSlateFor(shareId, userId) {
  const slate = await findSlate({ shareId })
  if (slate && userId && await canEditSlate(userId, slate)) return hidingSlate(shareId)
  return checkCopies.start(await Slates.findOneAsync({ shareId }, { fields: HIDING_FIELDS }))
}
/** A published deck as this person reads it through the API: a quiz on the slate is in it unanswered, unless they may edit the slate. */
export async function deckUnansweredFor(row, userId) {
  const slate = await findSlate({ shareId: row.slateShareId })
  return !slate || (userId && await canEditSlate(userId, slate)) ? row : rowUnanswered(row, slate)
}
const forgetHidden = async (shareId, kept, sent = null) => forgetHiddenOf(await hidingSlate(shareId), kept, sent)
/** One slate's decks as they are shown or read now, unpublished ones too: without what its boards hide by now. Never what is saved. */
// marked: for whoever edits them, each line left out says that it is hidden (hidden-lines.mjs)
export async function decksAsHiddenNow(rows, { marked = false } = {}) {
  const one = rows.find(Boolean)
  return one ? decksWithoutHidden(rows, await hidingSlate(one.slateShareId), { marker: marked ? await marking() : null }) : rows
}
// The key of the marks: this server's own, made once (as feedback/meteor.js keeps its own).
const MARKS_KEY_ROW = 'hiddenLinesKey'
let marksKey = null
const keyOfMarks = () => {
  marksKey ??= (async () => {
    const rows = SystemSettings.rawCollection()
    await rows.updateOne({ _id: MARKS_KEY_ROW }, { $setOnInsert: { key: randomBytes(32).toString('base64'), createdAt: new Date() } }, { upsert: true }).catch((error) => { if (error?.code !== 11000) throw error })
    const key = Buffer.from((await rows.findOne({ _id: MARKS_KEY_ROW }))?.key ?? '', 'base64')
    if (key.length < 32) throw new Meteor.Error('presentation-busy', 'The presentation could not be saved just now. Try again in a moment.')
    return key
  })().catch((error) => { marksKey = null; throw error })
  return marksKey
}
const marking = async () => { const key = await keyOfMarks(); return (row) => deckMarker(key, row) }
/** What puts the words back into what comes of a deck (hidden-decks.mjs linesBack). row: as stored; own: its fields REWRITTEN and BEFORE_STYLE */
const keptLines = async (row, own, { also = null } = {}) => linesBack(row, (await marking())(row), { rewritten: own?.[REWRITTEN], also })
/** For what the server itself makes of an editor's own deck (actions/mount.js): the deck as it is shown, marked, and its lines put back. */
export async function markedDeck(row, own = null) {
  const [shown] = await decksAsHiddenNow([row], { marked: true }), keeper = await marking()
  // (own: its fields SAVE_MARK and REWRITTEN with it: a line written anew since is found by the mark it had. lost: how many of the marks fit nothing)
  return { shown, back: (value) => { const lines = linesBack(row, keeper(row), { rewritten: own?.[REWRITTEN] }), got = lines.back(value); return { value: got, lost: lines.lost() } } }
}
/** A person's own deck, or decks, as they are stored: with the words a published one keeps from its visitors. For its owner alone. */
export async function asStored(kept) {
  const rows = await withItsWords(kept)
  for (const row of [rows].flat()) if (row) inOneList(row)
  return rows
}
/** A row as it was read, with one list of steps, each with its lasting name, in all the forms it is kept in (presentation-lift.mjs oneTalk), and without the lines Slatebox once made up for it (lines-before.mjs). */
function inOneList(row) {
  if (!row) return row
  Object.assign(row, withoutMadeUp(row))
  if (changedByHand(row) && !isNamed(row.viewpoints)) Object.assign(row, keptBefore(row))
  const now = oneTalk(row)
  Object.assign(row, now)
  if (now.deck === null) delete row.deck
  return row
}
/**
 * What the steps of the slate's original are called (original-names.mjs), for a deck whose style is older than the names of steps:
 * worked out from the slate until its first save with names keeps the answer. row: asStored's; raw: its deck and names as stored.
 */
async function originalNames(row, raw = null) {
  const kept = raw ?? await SlatePresentations.findOneAsync({ _id: row._id }, { fields: { 'deck.steps.sid': 1, [ORIGINAL_NAMES]: 1 } })
  if (kept?.[ORIGINAL_NAMES] || !kept?.deck?.steps?.length || isNamed(kept.deck.steps)) return kept?.[ORIGINAL_NAMES] ?? null
  const slate = await Slates.findOneAsync({ shareId: row.slateShareId }, { fields: { 'options.styleOriginal.presentation': 1 } })
  return namesForOriginal(row, slate?.options?.styleOriginal?.presentation)
}
async function withItsWords(kept) {
  if (!kept || (Array.isArray(kept) && !kept.length)) return kept
  if (Array.isArray(kept)) {
    const held = new Map((await SlatePresentations.find({ _id: { $in: kept.map((row) => row._id) }, [HELD_WORDS]: { $exists: true } }, { fields: { [HELD_WORDS]: 1 } }).fetchAsync()).map((row) => [row._id, row[HELD_WORDS]]))
    return kept.map((row) => withOwnSteps(storedDeck(row, held.get(row._id))))
  }
  // One is read to be changed: its words and those held back in one read, for it may be published, or given its words back, right now.
  const now = await SlatePresentations.findOneAsync({ _id: kept._id }, { fields: Object.fromEntries([...SAID_FIELDS, HELD_WORDS].map((key) => [key, 1])) })
  if (!now) return kept
  const { _id, [HELD_WORDS]: held, ...said } = now
  const changed = Object.keys(said).some((key) => key in kept && JSON.stringify(said[key]) !== JSON.stringify(kept[key]))
  return withOwnSteps(held ? storedDeck({ ...kept, ...said }, held) : changed ? { ...kept, ...said } : kept)
}
/**
 * Every change to a deck but its publishing. set: made from the deck as it is stored (asStored), never from what was shown of it.
 * since: its SAVE_MARK when it was read for this change; → null, and nothing written, when another save came between.
 * known: which step each of the new ones was, where that is certain (heldPlaces), for the speaker notes.
 */
export async function saveDeck(id, set, since, known = null) {
  for (let tries = 0; tries < SAVE_TRIES; tries += 1) {
    const row = await SlatePresentations.findOneAsync({ _id: id }, { fields: { userId: 1, isPublished: 1, slateShareId: 1, presentationData: 1, automatic: 1, quality: 1, viewpointsManuallyChanged: 1, viewpoints: 1, deck: 1, direction: 1, speakerNotes: 1, style: 1, timetable: 1, snapshotGeneration: 1, [HELD_WORDS]: 1, [SAVE_MARK]: 1, [ORIGINAL_NAMES]: 1, [PUBLISHED_AS]: 1 } })
    if (!row) return 0
    const { userId, style: _style, timetable: _timetable, quality: _quality, viewpointsManuallyChanged: _written, snapshotGeneration: _generation, [PUBLISHED_AS]: _published, [ORIGINAL_NAMES]: _names, [HELD_WORDS]: held, [SAVE_MARK]: mark = null, viewpoints, speakerNotes: _speakerNotes, ...rest } = row
    if (since !== undefined && since !== mark) return null
    // (the presenter's notes go with their steps, whatever notes of the slate those show now)
    const whole = storedDeck(row, held), { now, noDeck } = asOneList(whole, set, known)
    const names = now.viewpoints || now.deck || now.direction ? await originalNames(inOneList({ ...whole }), row) : null
    if (noDeck && held) delete held.words.deck
    const { $set, ...more } = deckChange(rest, held, now, held && row.isPublished ? await hidingSlate(row.slateShareId) : null)
    if (noDeck) more.$unset = { ...more.$unset, deck: '' }
    // (saved or published by somebody else since it was read: what is held back is worked out again)
    const saved = await SlatePresentations.updateAsync({ _id: id, [SAVE_MARK]: mark }, { $set: { ...$set, ...(names && !row[ORIGINAL_NAMES] && { [ORIGINAL_NAMES]: names }), ...keepsForVisitors(row, [...Object.keys($set ?? {}), ...(noDeck ? ['deck'] : [])]), [SAVE_MARK]: Random.id() }, ...more })
    if (saved) {
      liftSaved(userId, row.slateShareId, viewpoints, $set?.viewpoints)
      return saved
    }
    await savePause(tries)
  }
  throw stillSaving()
}

/**
 * What a save writes, so that the deck has one list of steps in all its forms, each with its lasting name (presentation-lift.mjs
 * oneTalk), and the speaker notes with their steps. stored: the row as it is stored now; set, known: saveDeck's.
 * → { now: the fields to write, noDeck: whether the deck it has is not one of these steps any more, so it goes }
 */
function asOneList(stored, set, known) {
  if (!['viewpoints', 'deck', 'direction', 'speakerNotes'].some((key) => set[key] !== undefined)) return { now: set }
  const row = inOneList({ ...stored }), before = row.viewpoints ?? [], made = { ...set }
  if (set.viewpoints) made.viewpoints = withNamesOf(before, set.viewpoints)
  if (set.deck?.steps) made.deck = { ...set.deck, steps: withNamesOf(before, set.deck.steps) }
  if (set.direction?.steps) made.direction = { ...set.direction, steps: withNamesOf(row.direction?.steps ?? [], set.direction.steps) }
  const next = { ...row, ...made }, { deck, ...forms } = oneTalk(next, { fresh: true, wrote: Boolean(set.viewpoints), before })
  const now = { ...next, ...forms, ...(deck && { deck }) }
  // (the presenter's notes go with their steps, whatever notes of the slate those show now)
  if (set.viewpoints && !set.speakerNotes && row.speakerNotes?.length) now.speakerNotes = notesMoved(before, now.viewpoints, row.speakerNotes, known)
  if (deck === null) delete now.deck
  const { deck: _sent, ...rest } = set, changed = (key) => now[key] !== undefined && (set[key] !== undefined || JSON.stringify(now[key]) !== JSON.stringify(stored[key]))
  return { now: { ...rest, ...Object.fromEntries(['viewpoints', 'deck', 'direction', 'speakerNotes'].filter(changed).map((key) => [key, now[key]])) }, noDeck: Boolean(stored.deck && !now.deck) }
}

/** How steps are seen, changed by hand or by an agent (presentationScenes.mjs): made for the deck as it is stored, and kept the one way. */
export async function keepScenes(id, change) {
  let row = null, mark = null
  const { back, ...done } = await saveScenes({
    // (the mark before the row, so a save between the two reads is noticed)
    find: async () => {
      mark = (await SlatePresentations.findOneAsync({ _id: id }, { fields: { [SAVE_MARK]: 1 } }))?.[SAVE_MARK] ?? null
      row = await asStored(await SlatePresentations.findOneAsync({ _id: id }))
      return row
    },
    update: async (_where, to) => await saveDeck(id, wholeLists(row, to), mark) ?? 0,
    // (what an added scene said when it was made: whoever undoes it may have seen its line blank)
    words: async (was) => (await keptLines(row, await SlatePresentations.findOneAsync({ _id: id }, { fields: { [REWRITTEN]: 1 } }))).back(was),
  }, change)
  const forget = back?.some(({ was }) => was?.narrative) ? forgetHiddenOf(await hidingSlate(row.slateShareId), row) : null
  const marker = forget && (await marking())(row)
  return { ...done, ...(back && { back: forget ? back.map((one) => ({ ...one, was: forget(one.was, marker) })) : back }) }
}

/** Which steps there are, changed by hand (presentationScenes.mjs saveSteps): on the deck as it is stored, whole. */
async function keepSteps(id, change) {
  let mark = null
  return saveSteps({
    find: async () => {
      const own = await SlatePresentations.findOneAsync({ _id: id }, { fields: { [SAVE_MARK]: 1, [GONE_STEPS]: 1 } })
      mark = own?.[SAVE_MARK] ?? null
      return { row: await asStored(await SlatePresentations.findOneAsync({ _id: id })), gone: own?.[GONE_STEPS] ?? [] }
    },
    update: async (_where, { $set }) => await saveDeck(id, $set, mark) ?? 0,
  }, change, { field: GONE_STEPS })
}
/** A change to which steps there are, as a page sends it: only what step-changes.mjs reads, a frame made safe as any deck's is. */
function stepChange(sent) {
  const text = (value) => (typeof value === 'string' ? value.slice(0, 64) : '')
  const which = ({ step, notes, sid }) => { check(step, Match.Integer); check(notes, String); check(sid, Match.Maybe(String)); return { step, notes, ...(sid && { sid }) } }
  if ('put' in sent) { check(sent, { put: String }); return { put: text(sent.put) } }
  const kinds = ['take', 'make', 'show'].filter((key) => sent[key])
  if (kinds.length !== 1 || !text(sent[kinds[0]].id)) throw new Match.Error('Expected one change to the steps')
  const [kind] = kinds, one = sent[kind], id = text(one.id)
  if (kind === 'take') {
    check(one.steps, [Match.ObjectIncluding({ step: Match.Integer, notes: String })])
    if (one.steps.length > 200) throw new Match.Error('Too many steps')
    return { take: { id, steps: one.steps.map(which) } }
  }
  check(one.nodeIds, [Match.OneOf(String, Number)])
  const look = one.look ? sanitizeBakedDeck({ version: 5, steps: [one.look] })?.steps[0] : null
  return { [kind]: { id, ...which(one), nodeIds: one.nodeIds.slice(0, STEP_NOTES_MOST), ...(look && { look }), ...(kind === 'make' && { as: text(one.as), lift: cleanLift(one.lift) }) } }
}

// The deck Present opens for this person: the version asked for, else their latest (a refined deck,
// not the published one it was refined from: presentDeckFind). Publishing it is offered (publishOffer).
async function findDeck({ slate, selectVersion }, user) {
  const { query, options } = presentDeckFind({ shareId: slate.shareId, userId: user._id, selectVersion, filter: deck })
  return SlatePresentations.findOneAsync(query, options)
}

async function loadPresentation({ slate, selectVersion }) {
  const user = await Meteor.userAsync()
  if (!user) return null
  const [existingPresentation] = await decksAsHiddenNow([await asStored(await findDeck({ slate, selectVersion }, user))], { marked: true })
  // Another editor's decks are theirs: this person has none to load yet.
  if (!existingPresentation) return null
  return {
    presentationId: existingPresentation._id,
    version: existingPresentation.version,
    // Its name, as its owner gave it: the presenter's bar shows it, not "<slate> — automatic".
    name: existingPresentation.name || null,
    viewpoints: existingPresentation.viewpoints,
    // (steps somebody changed play as they are, never as the direction makes them)
    viewpointsManuallyChanged: existingPresentation.viewpointsManuallyChanged ?? null,
    automatic: existingPresentation.automatic === true,
    // Keep the live sequence installed by Present, including in copies made before
    // posters had steps. Keep the version and id for subsequent edits and publishing.
    ...(isPagePlaceholder(existingPresentation) && { automatic: true, trivial: true }),
    // Its look: the art direction and style the presenter composes it in.
    direction: existingPresentation.direction ?? null,
    style: existingPresentation.style ?? null,
    // A worn style's deck (version 5): the camera over the slate's own notes and art. Without it
    // Present would compose the direction again over the styled slate, art and all.
    deck: existingPresentation.deck ?? null,
  }
}

method[CONSTANTS.methods.presentations.load] = async ({
  slate,
  selectVersion,
}) => {
  const user = await Meteor.userAsync()
  if (!user || await slateIsGone(slate?.shareId)) return null
  return loadPresentation({ slate, selectVersion })
}

// The deck this person already has, when Present should open it as it is (a current AI plan of
// the slate as it is now, a published deck, one they edited): opening it runs no model, so it is
// not counted. Null when Present plans the slate (see needsPlan). layout null: a slate too large to plan, where no new plan
// can come: everything but an automatic sequence stays, also a plan the agent made while the slate was smaller.
async function keptDeck(args, user, layout) {
  if (args?.refinementMessage) return null
  // A slate that wears a style also sends its layout with the style's notes, which older plans were kept by.
  const drawn = typeof args?.drawnData === 'string' ? sanitizeLayout(args.drawnData).layout : null
  const current = await findDeck(args, user)
  if (layout ? needsPlan(current, layout, { prompts: promptsKey('presentation'), drawn }) : !current?.viewpoints?.length || current.automatic) return null
  const kept = await loadPresentation(args)
  // The Refine wand glows when the slate has changed since this kept deck was planned (deckBehindSlate).
  return kept && { ...kept, slateChanged: deckBehindSlate(current, layout, { drawn }) }
}

const userNameOf = (user) => {
  if (user?.isAnonymous) return 'Guest'
  const name = shownName(user)
  return name || user?.emails?.[0]?.address?.split('@')[0] || 'Someone'
}

// What a new plan is made with, of the deck before it.
const DECK_BEFORE = { [SAVE_MARK]: 1, paidBy: 1, version: 1, name: 1, description: 1, automatic: 1, isPublished: 1, viewpointsManuallyChanged: 1, direction: 1, imagesDay: 1, imagesFound: 1, presentationData: 1, viewpoints: 1, style: 1, 'deck.style': 1, 'deck.steps.sid': 1, 'deck.steps.nodeIds': 1, 'deck.steps.lift': 1, 'deck.steps.layout': 1, 'deck.steps.deep': 1, 'deck.steps.narrative': 1, 'deck.version': 1, showNarrative: 1, hideMenuOnPublish: 1, autoplayOnPublish: 1, layoutKey: 1 }
// What a day of requests that came to nothing may cost a person nothing (loaded only when somebody asks for a change).
const dayOfTries = async () => (await import('../design/meteor')).freeTries
/** Whether this one may still come to nothing for nothing today; then it is counted. */
const nothingMadeToday = async (userId) => {
  const day = await dayOfTries().catch(() => null)
  if (!day || !await day.count(userId).then((count) => count < day.most(), () => false)) return false
  await day.add(userId).catch(() => {})
  return true
}

// Plan the slate (or refine this person's plan) with the AI, and save the deck. `layout` is the
// kept layout (presentationRequest.mjs): it is what the AI is sent and what its plan is checked
// against. The AI's request is the only counted part (runAIAction): a plan it could not make is
// given back, and the person gets the grouped automatic plan with the reason. `counted(estimate)`
// is the method's runAIAction for that request. A plan made without a browser (presentations.create)
// may carry the person's `brief`, saves no layout key (the browser's layout of the same slate is
// measured from another origin, so Present keeps the deck while its notes are the slate's), and,
// with `persist` false (a preview), is returned without being saved or pictured.
// A plan that was made and then could not be saved is no presentation: what it cost comes back, its pictures and the searches for
// them included, and the person is told. Its pictures are charged once it is saved: those that are in it, and a late one when it is.
async function analyzePresentation(args, user, stored, layout, counted, options) {
  const paid = {}
  // pictures: address → bill, of each that was made; saved: { id, direction } once the presentation is; planned: it is there to be saved; over: when it is known whether it is
  let end
  const costs = { pictures: new Map(), searches: [], saved: null, planned: false, over: new Promise((resolve) => { end = resolve }) }
  // late: the pictures that came late have been put in it or not, one after another; kept: those that were; known: searches with none late
  Object.assign(costs, { late: costs.over, kept: new Set(), known: [] })
  // → whether one of these found pictures is in the saved presentation
  costs.holds = async (urls) => {
    await costs.late
    const there = JSON.stringify(costs.saved?.direction ?? null)
    return [...urls].some((url) => costs.kept.has(url) || there.includes(JSON.stringify(url)))
  }
  // (kept once the request has ended well: one that failed was never charged)
  const noted = (estimateMicros) => async (fn) => {
    let request
    const planned = await counted(estimateMicros)((action) => { request = action; return fn(action) })
    paid.request = request
    costs.request = request
    return planned
  }
  try {
    const kept = await planAndKeep(args, user, stored, layout, noted, options, costs)
    end(costs.saved)
    await settlePictures(costs)
    // it is there (or, a preview, handed over): what it cost stays. Nothing came of it after all: it is given back, a few times a day
    if (!(costs.planned && kept?.unchanged && await nothingMadeToday(user._id))) await delivered(paid.request)
    else await giveBackRequest(paid.request)
    await Promise.all(costs.known)
    return kept
  } catch (error) {
    costs.saved = null
    end(null)
    const nothing = await settlePictures(costs)
    const free = await giveBackRequest(paid.request)
    // what it cost is said only when all of it is back: not of a refund that failed, nor of a search that still runs. On their own
    // key, for staff and inside a request that goes on nothing was theirs to pay, or that request's own answer says it.
    const cost = nothing ? free : '', known = typeof error?.error === 'string'
    if (!cost && (known || !costs.planned)) throw error
    console.error('a presentation was planned and could not be kept', error?.message)
    throw new Meteor.Error(known ? error.error : 'presentation-not-saved', [error?.reason || 'Slatebox could not save this presentation. Try again.', cost].filter(Boolean).join(' '), error?.details)
  }
}

// The pictures made for a presentation, once it is known whether it is saved. Not saved: none is charged, nor a search for one.
// → whether nothing of them is charged
async function settlePictures({ pictures, searches, saved }) {
  const there = saved ? JSON.stringify(saved.direction ?? null) : ''
  const made = [...pictures].filter(([url]) => !saved || there.includes(JSON.stringify(url)))
  made.forEach(([url]) => pictures.delete(url))
  await Promise.all(made.map(([, bill]) => settlePicture(bill, Boolean(saved))))
  if (saved) return false
  return (await Promise.all(searches.splice(0).map(giveBackSearches))).every(Boolean)
}

const STAYS_FLAT = '3D could not be worked out for this slate, so its steps play in 2D.'
/** What work() makes of a presentation's 3D, or null where it fails: its steps play flat, and the presentation is there all the same. */
const liftsOrFlat = (slateId, work) => {
  try { return work() } catch (error) { console.error(`[presentations] the 3D of a presentation of slate ${slateId ?? '(a draft)'} could not be worked out, so it plays flat`, error); return null }
}

async function planAndKeep(args, user, stored, layout, counted, { brief = '', topic = '', persist = true, keyed = true, inApp = false } = {}, costs) {
  const started = Date.now()
  const {
    slate, refinementMessage, slateChanged, showNarrative, hideMenuOnPublish, autoplayOnPublish, isPublic = false,
  } = args
  const scenes = workshopScenes(slateWorkshop(stored))
  const refining = Boolean(refinementMessage)
  const asItPlays = args.asItPlays === true && !refining
  // This person's decks: a new plan is their next version (an automatic one replaces their
  // automatic deck, see reusableDeck).
  let latestDeck = inOneList(await SlatePresentations.findOneAsync(
    { slateShareId: slate.shareId, userId: user._id, ...deck },
    { sort: { version: -1 }, fields: DECK_BEFORE }
  ))
  // A person's conversation with the model about their plan: a new plan starts a new one, a
  // refinement continues it. Another editor's conversation is theirs.
  const conversation = { slateShareId: slate.shareId, userId: user._id }
  let history = refining ? await SlatePresentationConversations.find(conversation).fetchAsync() : []
  // A board cleared since: what was planned with its notes' words says nothing of them to the agent now.
  const forget = latestDeck ? await forgetHidden(slate.shareId, latestDeck) : null
  if (forget) {
    latestDeck = { ...latestDeck, ...forget({ direction: latestDeck.direction, viewpointsManuallyChanged: latestDeck.viewpointsManuallyChanged }) }
  }

  const stepsBefore = (latestDeck?.deck?.steps?.length ? latestDeck.deck.steps : latestDeck?.viewpoints) ?? []
  // The step on the screen, as the newest version has it: the page may have an older one open, whose numbers are others. After a
  // change of the slate the whole presentation is meant.
  const renewed = refining && slateChanged === true
  const stepMeant = async () => {
    const { onStep, onVersion } = args
    if (!refining || renewed || !latestDeck || !Number.isInteger(onStep) || !Number.isInteger(onVersion)) return -1
    if (onVersion === latestDeck.version) return onStep
    const open = await SlatePresentations.findOneAsync({ slateShareId: slate.shareId, userId: user._id, version: onVersion, ...deck }, { fields: { viewpoints: 1, 'deck.steps.sid': 1, 'deck.steps.nodeIds': 1 } })
    return placeNow(stepsBefore, (open?.deck?.steps?.length ? open.deck.steps : open?.viewpoints)?.[onStep])
  }
  // The version before as its steps play, for what is meant and what is put back (presentationHold.mjs): a worn style's deck says what each step is
  const before = latestDeck && { ...latestDeck, style: latestDeck.style ?? latestDeck.deck?.style ?? null, viewpoints: latestDeck.viewpoints?.length === stepsBefore.length
    ? latestDeck.viewpoints.map((step, at) => { const { layout: kind, deep } = stepsBefore[at]; return { ...step, ...(kind && { layout: kind }), ...(deep && { deep }) } }) : stepsBefore }
  // (what is put back goes to the page and into the new version: without the words of a note a board hides by now)
  if (forget) Object.assign(before, forget({ viewpoints: before.viewpoints }))
  const seenAt = await stepMeant(), here = seenAt >= 0 ? stepOnScreen(stepsBefore, seenAt, stepList(before)) : null
  const prompts = presentationPrompts({ layout, scenes, isTemplate: Boolean(slate.isTemplate) })
  const intention = prompts.settingsFor(slate.intentionId)
  // A conversation keeps the system text it was planned with, so a refinement is planned as the plan
  // was; a new plan takes the published prompts (server/ai-control/prompts/presentation.mjs), and
  // keeps which versions they were (systemPromptRef).
  const kept = history.find((row) => row.systemPrompt)
  const intentionArgs = { intentionId: slate.intentionId, isTemplate: Boolean(slate.isTemplate) }
  if (forget) history = conversationWithout(history, forget, { systemPrompt: prompts.systemFor(intentionArgs), ours: [prompts.user, PLAN_RECEIVED] })
  const systemPrompt = (forget ? history.find((row) => row.systemPrompt) : kept)?.systemPrompt ?? prompts.systemFor(intentionArgs)
  const systemPromptRef = kept ? kept.systemPromptRef ?? null : prompts.systemRefFor(intentionArgs)
  const asked = String(brief || '').trim().slice(0, MAX_SAID_CHARS)
  const userText = asked ? prompts.withBrief(asked) : prompts.user
  const initPrompt = { role: 'user', content: [{ type: 'text', text: userText, cache_control: { type: 'ephemeral' } }] }
  const refinePrompt = refining && {
    role: 'user',
    content: [{
      type: 'text',
      // (the page may have written a line into it that a board hides by now)
      text: prompts.refinement((forget ? refinementWithout(refinementMessage, forget.told) : String(refinementMessage)).slice(0, MAX_SAID_CHARS), slateChanged, here),
    }],
  }
  const earlier = history.filter((row) => row.prompt).map((row) => row.prompt)
  const promptsToSend = refining ? [...(earlier.length ? earlier : [initPrompt]), refinePrompt] : [initPrompt]

  // Priced at the model that will serve the plan: the presentation part's model in Admin → AI
  // control, or the person's own connection. A route that cannot be resolved is priced at the
  // dearest rate; req.js resolves it again and says what is wrong.
  const chosen = await resolveRequestConnection({ feature: 'presentation', request: { tools: true }, userId: user._id }).catch(() => null)
  const estimateMicros = planEstimateMicros(
    systemPrompt.length + JSON.stringify(promptsToSend).length,
    planModels({ chosen }).map((model) => aiPrice(model, chosen?.scope === 'server' ? { provider: chosen.provider } : null))
  )
  const tooLong = estimateMicros > actionCeilingMicros('presentation')
  if (tooLong && refining) {
    throw new Meteor.Error('presentation-too-long', 'This presentation\'s conversation is too long to refine. Close the presenter and press Present to plan it again.')
  }

  // What the person typed (never the slate's notes or names): where it names pictures, the planner is asked whether it wants any
  const pictureWords = refining ? typedWords(refinementMessage) : [brief, topic].filter(Boolean).join('. ')
  // One model, within the plan's time: no second model after the first (there is no time for
  // it), every attempt stopped at the deadline, and the answer capped at what a plan needs.
  const reqOpts = {
    system: systemPrompt,
    prompts: promptsToSend,
    functions: planFunctions(undefined, { wish: pictureWishField(pictureWords), refining, renewed, pointed: Boolean(here) }),
    function_call: { name: 'createPresentation' },
    feature: 'presentation',
    // Named, so a plan made outside a Meteor method (presentations.create) is the person's too.
    userId: user._id,
    maxTokens: PLAN_OUTPUT_TOKENS,
  }
  // A native infographic already has a reading order. Save the camera stops
  // over the stored notes, never a client-supplied deck. Refine still plans
  // from the person's instructions, and a missing saved slate can fall back.
  let graphic = null
  if (args.useInfographicSteps === true && !refining && !scenes.length && stored?.options?.infographic) {
    const doc = await Slates.findOneAsync({ _id: stored._id }, { fields: { nodes: 1, options: 1 } })
    if (doc?.nodes?.length) graphic = composeInfographicDeck(null, doc)
  }
  // a slate's pages asked for as slides: one step a page, by rule (presentationPages.mjs)
  if (!graphic && !refining && !scenes.length && designHere() && asksForPages(brief)) {
    const doc = await Slates.findOneAsync({ _id: stored._id }, { fields: { nodes: 1 } })
    graphic = doc ? composePagesDeck(doc) : null
  }
  // The deck: the AI's art direction (or the local one when the AI could not plan), the
  // workshop's lanes first, composed in its style. Its pictures are searched for, else generated,
  // within a few seconds; a picture neither finds is the style's own art (a guest, no credits, no
  // key, no network). The model and the image connections come from settings, never from here.
  // A workshop (its lanes are drawn by the host) and a slate of one or two notes play over the
  // slate's SVG. A workshop's plan gets the styled wrapper that keeps its lanes in the host's order
  // (workshopDeck: a title, a push-in per lane, a pull-back, an ending, the style the slate wears);
  // a slate of a note or two is kept as planned, with no style.
  const styled = !graphic && !scenes.length && !isTrivialLayout(layout)
  const deckOf = (plan, automatic) => {
    const wrapped = scenes.length && !isTrivialLayout(layout) ? workshopDeck(plan.viewpoints, layout, { name: slate.name, scenes, style: stored?.options?.style }) : null
    // The quality bar (presentation-quality.mjs): a styled deck that misses it is recomposed once with its failures as
    // feedback; what still fails is kept with the deck as coaching (Ask Slatebox offers each, Keep or Discard), never a
    // refusal. A plain plan is coached toward a styled deck.
    let record = stampQuality({ viewpoints: plan.viewpoints, direction: null, style: null, quality: planQuality(plan.viewpoints, layout, { workshop: scenes.length > 0 }) })
    if (styled) record = pushInDeckRecord({ layout, direction: automatic ? null : plan.direction, name: slate.name, scenes, recompose: true })
    else if (wrapped) {
      const worn = stored?.options?.style
      record = stampQuality({ viewpoints: wrapped.viewpoints, direction: null, style: cleanStyleRef(worn?.id === wrapped.style ? worn : wrapped.style), quality: planQuality(wrapped.viewpoints, layout, { workshop: true, style: wrapped.style }) })
    }
    return record
  }
  const liftedOf = async (record, automatic) => {
    // The steps the planner wants in 3D, held to what stands on the slate (liftPlan.mjs): the rest play flat. A design made only of
    // pages is looked at page by page (designPlay.mjs), so 3D is there only where somebody asks for it: none of the planner's.
    const slateDoc = !automatic && (designHere() || (solidsHere() && record.viewpoints.some(liftedStep)))
      ? stored?.nodes ? stored : await Slates.findOneAsync({ _id: stored._id }, { fields: { nodes: 1, options: 1 } }) : null
    const ofPages = designHere() && pagesInCopy({ nodes: slateDoc?.nodes }).length > 0, flat = (steps) => steps.map(({ lift: _planned, ...step }) => step)
    if (ofPages) record = { ...record, viewpoints: flat(record.viewpoints), ...(record.direction?.steps && { direction: { ...record.direction, steps: flat(record.direction.steps) } }) }
    else if (solidsHere() && record.viewpoints.some(liftedStep)) {
      // (where somebody said step by step what is in 3D, other words for the talk raise no more of them, unless those are about 3D)
      const asIs = saidStepByStep(stepsBefore) && !saysHow(refining ? typedWords(refinementMessage) : asked)
      const planned = () => {
        const deck = slateDoc?.nodes && playableDeck({ deck: null, viewpoints: record.viewpoints, slateJSON: { options: slateDoc.options || {}, nodes: slateDoc.nodes } })
        return deck?.steps ? plannedLifts({ deck, slate: slateDoc, boards: boardAreas(slateDoc) }) : null
      }
      // (what could not be checked is taken away, not only turned off: a request for 3D further on would turn it on again as it is)
      const lifts = (!asIs && liftsOrFlat(stored._id, planned)) || record.viewpoints.map((_step, step) => ({ step, lift: null }))
      record = { ...record, ...withLifts({ viewpoints: record.viewpoints, direction: record.direction }, lifts) }
    }
    return record
  }
  // Only the steps that are meant change: what else the plan changes is put back (the agent says which are meant, never whether it kept to them).
  const meant = (plan) => (here ? stepsMeant(plan, stepsBefore.length) : null)
  const composed = (direction, style = before.style ?? direction.style) => composeDeck(layout, direction, { style }).steps
  const going = (plan) => (Array.isArray(plan.takenOut) ? plan.takenOut : []).filter(Number.isInteger)
  // The version before with those steps as the plan has them, scenes and all, or null where a step would be lost that nobody asked to take out.
  // Of the whole presentation: the plan with the steps in it that it left out without a word, or undefined where there are none.
  const held = new WeakMap()
  const heldPlan = async (plan) => {
    if (!held.has(plan) && !meant(plan)) {
      const whole = here ? deckOf(plan, false) : null, now = whole ? wholeTo(before, whole, going(plan), (direction) => composed(direction, whole.style)) : undefined
      held.set(plan, now && scenesHeld(now, await liftedOf({ viewpoints: now.viewpoints, direction: now.direction, style: now.style }, false)))
    } else if (!held.has(plan)) {
      const sections = (before.direction?.steps && plan.direction?.steps) || (scenes.length ? deckOf(plan, false) : plan).viewpoints
      const now = heldTo(before, { sections, direction: plan.direction, added: plan.added }, meant(plan), going(plan), (direction) => composed(direction))
      held.set(plan, now && scenesHeld(now, await liftedOf({ viewpoints: now.viewpoints, direction: now.direction, style: now.style }, false)))
    }
    return held.get(plan)
  }
  // The meant steps' places for a picture that have none yet: only those are searched for, never another step's.
  const theirPlaces = (one) => one.direction && { ...one.direction, ...(!one.touched.has('_title') && !one.direction.cover?.url && { cover: undefined }),
    steps: one.direction.steps.map((step) => { if (one.touched.has(step.sid)) return step; const { image, images, ...rest } = step; return { ...rest, ...(image?.url && { image }), ...(images?.every(({ url }) => url) && { images }) } }) }
  // What somebody decided about a step (2D or 3D, its scene) stays on the step that shows the same notes; of a deck made
  // without the agent, every scene, and the scenes added after its steps.
  const withScenesOf = (row, record) => {
    const before = (row?.deck?.steps?.length ? row.deck.steps : row?.viewpoints) ?? []
    const { row: kept, scenes, from } = keptInPlan(before, { viewpoints: record.viewpoints, direction: record.direction }, { all: row?.automatic === true })
    // (each step of it that is one of those before has its name, any other a new one)
    const made = { ...kept, ...oneTalk(kept, { fresh: true, wrote: true }) }
    return { ...made, from, left: before.filter(decided).length > scenes }
  }
  const titled = (plan) => (meant(plan) ? { name: latestDeck.name, description: latestDeck.description ?? '' } : { name: String(plan?.name || '').trim() || `${slate.name || 'Slate'} presentation`, description: String(plan?.description || '').trim() })
  const notesDrafted = (plan, inPlan) => {
    const about = meant(plan), notes = draftedNotes(plan, layoutIds(layout), inPlan.viewpoints)
    return about ? notes.filter(({ at }) => about.includes(inPlan.from[at])) : notes
  }
  // A new version keeps what was written on the one before: each step still there takes its words along, stored words
  // before the agent's fresh drafts, and words of a step that is gone stay kept (speaker-notes.mjs notesCarried). Read as
  // they are stored, never from a copy cleaned for showing.
  const notesWith = async (inPlan, drafted) => {
    const row = await SlatePresentations.findOneAsync({ _id: latestDeck._id }, { fields: { viewpoints: 1, speakerNotes: 1, [HELD_WORDS]: 1 } })
    const before = storedDeck(row, row?.[HELD_WORDS]) ?? {}
    // (a board cleared since: what was written with its answers stays on the version before alone, as every word of it does)
    const notesBefore = forget && before.speakerNotes?.length ? forget({ speakerNotes: before.speakerNotes }).speakerNotes : before.speakerNotes
    return { before, notesBefore, notes: notesCarried(before.viewpoints, notesBefore, inPlan.viewpoints, drafted, { from: inPlan.from }) }
  }
  // Whether the agent's plan is the one there already: no new version, and nothing charged (presentationReply.mjs). Not asked where
  // pictures were named: which are found for a plan shows only after it.
  let onlyWords = null // (what differs where the steps are as they were)
  const asBefore = async (plan) => {
    if (!latestDeck) return false
    const mine = await heldPlan(plan)
    if (mine === null) return true // (a step nobody asked to take out would be lost: nothing is changed)
    if (namesPictures(pictureWords) && !(mine && !(mine.direction && pendingImages(theirPlaces(mine))))) return false
    const now = withScenesOf(latestDeck, mine || await liftedOf(deckOf(plan, false), false)), { before: stored, notesBefore, notes } = await notesWith(now, notesDrafted(plan, now))
    const was = { ...(mine ? before : latestDeck), said: notesForSteps(stored.viewpoints, notesBefore) }, is = { ...now, ...titled(plan), said: notesForSteps(now.viewpoints, notes) }
    onlyWords = saidOfWords(was, is)
    return samePlan(was, is)
  }
  const planned = graphic ? {
    plan: { name: slate.name, viewpoints: graphic.steps }, automatic: true, trivial: true,
  } : await planWithAI({
    // (asItPlays: the page keeps the sequence it plays now, and the agent is not asked)
    run: tooLong || asItPlays
      ? async () => { throw new Error(asItPlays ? 'Kept as it plays.' : TOO_MANY_NOTES) }
      : refining ? freeWhenNothingMade(counted(estimateMicros), user._id, { nothingMade: markNothingMade, tries: dayOfTries }) : counted(estimateMicros),
    // the part's own model has until the plan's 30 s; a fallback it races (AI control) until 60 s, and the plan's
    // limit moves with it (presentationRequest.mjs PLAN_RACING_LIMIT_MS)
    request: ({ deadline, racingDeadline, onRacing } = {}) => req({
      ...reqOpts, deadline, timeoutMs: deadline ? Math.max(1000, deadline - Date.now()) : undefined, hedgeAfterMs: PLAN_HEDGE_MS,
      ...(racingDeadline && { fallbackDeadline: racingDeadline }), ...(onRacing && { onFallback: onRacing }),
    }),
    layout,
    name: slate.name,
    scenes,
    refining,
    // (More steps and Fewer steps send words nobody typed: PresentSlate.jsx)
    typed: refining && !/^Please recreate the viewpoints for this presentation with /.test(String(refinementMessage)),
    renewed,
    same: asBefore,
  }).catch((error) => {
    throw new Meteor.Error(error.error || 'analyze-presentation-failed', planFailureReason(error), error.details)
  })

  if (planned.unchanged) return { unchanged: true, reply: saidOfNone(planned.raw, planned.cannot) }
  const { automatic, plan } = planned
  if (!Array.isArray(plan?.viewpoints) || plan.viewpoints.length === 0) {
    throw new Meteor.Error('invalid-presentation-plan', 'There is nothing on this slate to present yet.')
  }
  costs.planned = persist // (what goes wrong from here on is that it isn't saved)
  const mine = automatic ? null : await heldPlan(plan)
  let record = mine ?? deckOf(plan, automatic)
  // Pictures for every styled deck a signed-in person makes, the AI's or Slatebox's own: the
  // pictures this person's last deck found are reused; the rest are found within the time left.
  const imageTime = pictureTime(Date.now() - started)
  // Whether the words of whoever wants it ask for pictures: only then are any searched for or generated (deckPictures). The word
  // rule reads them, the planner's answer may point at the words that ask, and code decides (deck-pictures-asked.mjs picturesDecided).
  const ruleAsked = refining ? deckPicturesAsked(pictureWords) : deckPicturesAsked(brief, { kind: 'brief' }) || deckPicturesAsked(topic, { kind: 'subject' })
  const pictureChoice = picturesDecided({ words: pictureWords, rule: ruleAsked, answer: automatic ? null : plan?.pictureWish })
  const picturesAsked = pictureChoice.asked
  // what was decided, before any search, for a preview as for a saved plan: no words of the person's and no quote in it
  if (namesPictures(pictureWords)) {
    const answered = automatic ? null : plan?.pictureWish
    console.info('[presentations] pictures', JSON.stringify({ by: user._id, refining, planned: !automatic, wants: answered?.wants ?? null, held: Boolean(pictureChoice.held),
      steps: Array.isArray(answered?.steps) ? answered.steps.filter(Number.isInteger) : null, rule: ruleAsked, asked: picturesAsked, hint: Boolean(pictureChoice.hint), places: pictureChoice.places, unplaced: Boolean(pictureChoice.unplaced) }))
  }
  // the steps a wish names, as the notes of the planner's segments for them (-1: the title card)
  const picturePlaces = pictureChoice.places && pictureChoice.places
    .map((at) => (at === -1 ? 'cover' : [plan?.segments?.[at]?.nodeIds ?? []].flat().map(String)))
    .filter((place) => place === 'cover' || place.length)
  let foundImages = 0
  if (persist && styled && record.direction && !user.isAnonymous && !asItPlays) {
    const pictured = await deckPictures(mine ? theirPlaces(mine) : record.direction, {
      user,
      slateShareId: slate.shareId,
      earlier: latestDeck?.direction ? [latestDeck.direction] : [],
      timeLimitMs: imageTime,
      inApp,
      asked: picturesAsked,
      places: picturePlaces,
      costs,
      onLate: (hit) => {
        // (one after another: each reads the deck the one before it saved)
        costs.late = costs.late.then(async (saved) => {
          const kept = saved && await keepLatePicture(saved.id, hit, costs.searches.at(-1)?.id).catch(() => false)
          if (kept) costs.kept.add(hit.url)
          const bill = costs.pictures.get(hit.url)
          costs.pictures.delete(hit.url)
          if (bill) await settlePicture(bill, Boolean(kept))
          return saved
        })
      },
    })
    foundImages = pictured.found
    const direction = mine ? (record = playAgain(mine, (direction) => composed(direction), pictured.direction)).direction : pictured.direction
    const deckNow = composeDeck(layout, direction, { style: record.style })
    const checked = deckQuality(deckNow, record.style)
    record = stampQuality({
      ...record, direction, viewpoints: mine ? record.viewpoints : deckNow.steps,
      quality: { ...checked, ...(record.quality?.recomposed && { recomposed: true, feedback: record.quality.feedback }) },
    })
  }
  if (!mine) record = await liftedOf(record, automatic)
  else if (!record.quality) record = stampQuality({ ...record, quality: record.direction ? deckQuality(composeDeck(layout, record.direction, { style: record.style }), record.style) : planQuality(record.viewpoints, layout, { workshop: scenes.length > 0 }) })
  let inPlan = withScenesOf(latestDeck, record)
  // Pictures were asked for on this step, and none was found: it is as it was, so there is no new version and nothing is charged
  if (mine && !mine.whole && !foundImages && samePlan({ ...before, said: [] }, { ...inPlan, name: before.name, description: before.description, said: [] }) && !notesDrafted(plan, inPlan).length) return { unchanged: true, reply: saidOfNone(plan, false) }
  // Which steps are others than they were, by number, wherever one is not the one on the screen: a sentence read as the whole presentation shows at once
  const stepsSaid = { runs: '', others: false, gone: [], putBack: Boolean(mine?.undone) }
  if (here) {
    const changed = changedSteps(before, inPlan, inPlan.from, mine?.placed), frames = framesKept(before, inPlan, inPlan.from, going(plan))
    Object.assign(stepsSaid, { runs: inRuns(changed), gone: goneSteps(before, inPlan, inPlan.from, going(plan), mine?.retold), kept: [...(mine?.kept ?? []), ...frames], ...(frames.length && { putBack: true }), others: changed.some((at) => inPlan.from[at] !== seenAt && inPlan.viewpoints[at].sid !== before.viewpoints[seenAt].sid) })
  }
  // (what the agent reads of its own plan the next time: what was put back is not in the presentation)
  const putBack = mine?.whole ? inRuns(inPlan.viewpoints.flatMap(({ sid }, at) => (mine.back.has(sid) ? [at] : []))) : ''
  const received = mine?.whole && !putBack ? PLAN_RECEIVED : mine?.whole ? `${PLAN_RECEIVED} What this plan left out without naming it in "takenOut" was put back as it was, at steps ${putBack}, as they are numbered now: plan on from there.` : mine ? `${PLAN_RECEIVED} Changed in the presentation: only what is at its steps ${stepsSaid.runs || 'named in "about"'}, as they are numbered now. All else of this plan was put back as it was before it: plan on from there.` : PLAN_RECEIVED
  const { style, quality } = record, { viewpoints } = inPlan
  // The speaker notes the AI drafted with its plan, kept for the deck's steps (speaker-notes.mjs).
  let speakerNotes = graphic ? graphic.speakerNotes : automatic ? [] : notesDrafted(plan, inPlan)
  const imagesFound = foundImages + (latestDeck?.imagesDay === today() ? Number(latestDeck.imagesFound) || 0 : 0)
  const { name, description } = titled(plan)
  // A new version made only because the one before wears a style somebody chose (else it would be planned over in place, its
  // settings kept with it): the presenter's settings of the version before come along.
  const dressedBefore = automatic && latestDeck && !reusableDeck(latestDeck) && reusableDeck({ ...latestDeck, deck: null }) ? latestDeck : {}
  const saveShowNarrative = showNarrative ?? intention.showNarrative ?? dressedBefore.showNarrative ?? true
  const saveHideMenuOnPublish = hideMenuOnPublish ?? intention.hideMenuOnPublish ?? dressedBefore.hideMenuOnPublish ?? false
  const saveAutoplayOnPublish = autoplayOnPublish ?? intention.autoplayOnPublish ?? dressedBefore.autoplayOnPublish ?? false
  const presentationData = JSON.stringify(layout)
  const now = new Date()
  const layoutKey = keyed ? planKey(layout) : null
  // the planning prompts' versions it was made with: a publish or rollback plans the slate again
  const promptsKeyNow = keyed ? promptsKey('presentation') : null
  if (!persist) {
    return { presentationId: null, version: null, name, description, viewpoints, direction: inPlan.direction, style, automatic, speakerNotes, quality,
      ...(automatic && { reason: planned.reason }), ...(planned.trivial && { trivial: true }) }
  }

  // Present pressed again, and the automatic plan again for the slate it was made from: the version there opens, published or
  // not, with all that was written on it (no new version, nothing saved). The agent was asked all the same: one that plans
  // at last makes a new version.
  // (made from, as Present itself asks it: a style worn since moves the corner its places are measured from, and nothing on
  // the slate. The version there wears that style; a new one had its name alone, and its art stood in every step.)
  const drawn = typeof args.drawnData === 'string' ? sanitizeLayout(args.drawnData).layout : null
  if (automatic && keyed && latestDeck?.automatic && plannedFor(latestDeck, layout, drawn)) {
    const there = await loadPresentation(args)
    if (there?.presentationId === latestDeck._id) return { ...there, reason: planned.reason, ...(planned.pay && { code: planned.code, pay: planned.pay }) }
  }
  // (the presenter's own notes on it stay: each is kept with the step it was written for)
  // Presses while the AI is unavailable replace the person's automatic deck instead of adding
  // versions; a plan the AI made is a new version. So is one with no step for a scene set by hand (the notes there have
  // changed): the version before it keeps that scene.
  const replace = automatic && !inPlan.left ? reusableDeck(latestDeck) : null
  let presentationId
  let version
  let isSaved = !replace // whether this plan is what the presentation holds now: one that somebody changed meanwhile stays theirs
  const paidBy = (row) => paidWith(row, [costs.request?.actionId, ...costs.searches.filter((group) => group.used).map(({ id }) => id)])
  if (replace) {
    presentationId = replace._id
    version = replace.version
    // (planning takes a while: a scene set on it meanwhile is in it too, and one edited by hand by now stays as it is)
    for (let was = replace; was && !inPlan.left;) {
      const saved = await SlatePresentations.updateAsync({ _id: was._id, [SAVE_MARK]: was[SAVE_MARK] ?? null }, {
        $set: { ...paidBy(was), [SAVE_MARK]: Random.id(), timestamp: Date.now(), presentationData, name, description, viewpoints: inPlan.viewpoints, direction: inPlan.direction, style, quality, automatic: true, planVersion: PLAN_VERSION, layoutKey, promptsKey: promptsKeyNow, updated: now, imagesDay: today(), imagesFound },
        // (a deck it kept is the camera a revert left, never a style somebody wore: reusableDeck keeps those)
        $unset: { [HELD_WORDS]: '', deck: '' },
      })
      if (saved) {
        isSaved = true
        // (what the presenter wrote for the steps before stays with its steps, before an infographic's drafted notes)
        await moveNotes(presentationId, was.viewpoints, inPlan.viewpoints, { drafted: speakerNotes, known: { from: inPlan.from } })
        break
      }
      was = reusableDeck(inOneList(await SlatePresentations.findOneAsync({ _id: replace._id }, { fields: DECK_BEFORE })))
      if (was) inPlan = withScenesOf(was, record)
    }
  } else {
    version = (latestDeck?.version || 0) + 1
    if (latestDeck) speakerNotes = (await notesWith(inPlan, speakerNotes)).notes // (what was written on the one before comes along)
    await openedRows.forgetSlates(slate) // (a blank slate with a presentation shows in My slates: server/slates-opened)
    presentationId = await SlatePresentations.insertAsync({
      ...paidBy(),
      slateShareId: slate.shareId,
      timestamp: Date.now(),
      version,
      showNarrative: saveShowNarrative,
      hideMenuOnPublish: saveHideMenuOnPublish,
      autoplayOnPublish: saveAutoplayOnPublish,
      isPublic: isPublic ?? false,
      playOnHover: false,
      presentationData,
      name,
      description,
      viewpoints,
      direction: inPlan.direction,
      style,
      speakerNotes,
      // the quality bar's checklist and its coaching (presentation-quality.mjs)
      quality,
      imagesDay: today(),
      imagesFound: foundImages,
      // Made without the AI (no provider key, no allowance): the presenter rebuilds it from the
      // slate as it is, and Present plans the slate again next time.
      automatic,
      planVersion: PLAN_VERSION,
      // The slate this plan was made for: Present on the same slate opens it at once (needsPlan).
      layoutKey,
      promptsKey: promptsKeyNow,
      userId: user._id,
      orgId: user.orgId,
      author: userNameOf(user),
      created: now,
      updated: now,
    })
  }

  if (user._id === slate.userId) {
    deckSaved(user._id, slate._id)
    if (!automatic) liftSaved(user._id, slate.shareId, latestDeck?.viewpoints, viewpoints)
  }

  // (pictures that arrive from now on are kept in it: onLate; of a plan that wasn't written none is, and none is charged)
  costs.saved = isSaved ? { id: presentationId, direction: inPlan.direction } : null

  // The conversation is kept only for a plan the AI made, so it can be refined.
  if (!automatic) {
    const { response, toolUse } = planned
    const answer = toolUse
      ? [
          { role: 'assistant', content: response.json.content },
          { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolUse.id, content: received }] },
        ]
      : [
          { role: 'assistant', content: JSON.stringify(plan) },
          { role: 'user', content: received },
        ]
    if (!refining) {
      await SlatePresentationConversations.removeAsync(conversation)
      await SlatePresentationConversations.insertAsync({
        ...conversation, version, systemPrompt, systemPromptRef,
        showNarrative: saveShowNarrative, hideMenuOnPublish: saveHideMenuOnPublish, autoplayOnPublish: saveAutoplayOnPublish, playOnHover: false,
      })
    }
    // What was asked this time: the opening request, and the refinement when there is one.
    const sent = promptsToSend.slice(earlier.length)
    await SlatePresentationConversations.rawCollection().insertMany(
      [...sent, ...answer].map((prompt) => ({ ...conversation, version, prompt }))
    )
  }
  if (!await keptWithItsSlate(slate.shareId)) throw new Meteor.Error('slate-denied', 'This slate was deleted meanwhile, so there is nothing to present.')

  return {
    presentationId,
    version,
    name,
    description,
    viewpoints: inPlan.viewpoints,
    direction: inPlan.direction,
    style,
    speakerNotes,
    quality,
    automatic,
    // a refusal by the meter says which, with the pay sheet's action (the banner offers it)
    ...(automatic && { reason: planned.reason, ...(planned.pay && { code: planned.code, pay: planned.pay }) }),
    ...(planned.trivial && { trivial: true }),
    ...(refining && { reply: onlyWords ?? saidOfSteps(plan, stepsSaid) }),
    // words that speak of pictures, read as no wish for any, on a presentation without pictures: one line on how to get some
    // pictures asked for on steps that could not be told: never silence (PLACES_HINT)
    ...(persist && (pictureChoice.unplaced ? { picturesHint: PLACES_HINT } : pictureChoice.hint && !hasPictures(inPlan.direction) && { picturesHint: PICTURES_HINT })),
  }
}

// The layout the page sent, checked and capped, without the words of a note the stored slate's boards still hide.
async function toPlan(raw, stored) {
  const sent = sanitizeLayout(raw), hidden = waitingNotes(await checkCopies.startForEveryone(stored))
  if (!sent.layout || !hidden.size) return sent
  return { ...sent, layout: wordless(sent.layout, undrawnOf((await hidingSlate(stored.shareId))?.nodes, hidden, [sent.layout])) }
}

// A slate too large for the agent: what the person already has, else the automatic plan and why.
// (a refinement is refused in words: an answer without steps would take the place of the ones on the screen)
const tooLargeToPlan = async (args, user) => {
  if (args.refinementMessage) throw new Meteor.Error('presentation-too-large', TOO_MANY_NOTES)
  return (await keptDeck(args, user, null)) ?? { automatic: true, viewpoints: [], reason: TOO_MANY_NOTES }
}

// Present: the deck this person keeps, or a new plan. The layout is checked and capped before
// anything else (presentationRequest.mjs): an empty slate is not planned or counted, a slate too
// large for the AI opens what the person already has or gets the automatic plan, and two presses at once share one plan.
// A plan takes the AI up to half a minute: unblocked, so the presenter's other calls on this
// connection (Join by phone's rooms.rotateCode and its badge code, End room) answer meanwhile.
// Nothing sent after it waits on its answer: Present awaits it, and planFlight keeps one plan at a
// time per person and slate (a refinement waits for a plan running, never shares it).
method[CONSTANTS.methods.presentations.analyze] = async function analyze(args) {
  this.unblock()
  const user = await Meteor.userAsync()
  if (!user) return null
  check(args?.slate, Match.ObjectIncluding({ shareId: String }))
  check(args.refinementMessage, Match.Maybe(String))
  check(args.asItPlays, Match.Maybe(Boolean))
  const stored = await guardPresentation(args.slate.shareId, user._id, { inPage: true })
  const { layout, count, tooMany } = await toPlan(args.presentationData, stored)
  if (tooMany) return tooLargeToPlan(args, user)
  if (!count) return { empty: true, automatic: true, viewpoints: [], reason: EMPTY_SLATE }
  const kept = await keptDeck(args, user, layout)
  if (kept) return kept
  // The AI's request is counted like any other (its estimate worked out from its prompt).
  const counted = (estimateMicros) => (fn) => runAIAction({ feature: 'presentation', estimateMicros, allOrNothing: true, makes: PRESENTATION }, fn)
  return planFlight(`${user._id}:${args.slate.shareId}`, () => workOn(args.slate, () => analyzePresentation(args, user, stored, layout, counted, { inApp: true })), { refining: Boolean(args.refinementMessage) })
}

// presentations.create (the create_presentation tool, exec and the API): Present's plan, made on
// the server from the slate as it is stored, for someone who may edit it (the Present button's
// rule). The AI's request is counted like Present's, for the person behind the token. Always a
// new plan: the person asked for one. `style` and `palette` play it in that style (the AI's art
// direction composed again, as presentations.setStyle does). A preview plans and composes the
// deck and saves nothing. `content` (a preview of create_presentation from a topic or outline): the
// slate that would be drawn, { options, nodes }, planned as it is and never stored (no shareId yet).
// `topic`: what the slate was drawn from, read only for a wish for pictures (deck-pictures-asked.mjs).
// → { row, empty?, tooMany?, reason? }
export async function createPresentationFor({ userId, shareId, brief = '', style = null, palette = null, preview = false, content = null, inApp = false, topic = '' }) {
  const user = userId ? await Meteor.users.findOneAsync(userId) : null
  if (!user) throw new Meteor.Error('sign_in', 'Sign in to present this slate.')
  if (content && !preview) throw new Meteor.Error('invalid-presentation', 'Only a preview plans a slate that is not saved.')
  // A draft has no address yet: '' matches no stored deck or conversation of this person's.
  const stored = content ? { _id: null, shareId: '', options: content.options } : await guardPresentation(shareId, user._id)
  // (a course's check is planned as every learner starts it, wherever its author's own try left the chips: check-copy.mjs)
  const slate = content
    ? { _id: null, shareId: '', options: content.options, nodes: content.nodes }
    : await checkCopies.startForEveryone(await Slates.findOneAsync({ _id: stored._id }, { fields: { _id: 1, shareId: 1, projectId: 1, options: 1, nodes: 1, creative: 1, boards: 1 } }))
  const { layout, count, tooMany } = sanitizeLayout(presentedSlateLayout(slate))
  if (tooMany) return { tooMany: true, reason: TOO_MANY_NOTES }
  if (!count) return { empty: true, reason: EMPTY_SLATE }
  const args = {
    slate: {
      shareId: slate.shareId,
      intentionId: slate.options?.ai?.isConversation?.intentionInitialData?.intentionId,
      isTemplate: slate.options?.basedOnTemplate,
      name: slate.options?.name,
    },
  }
  const counted = (estimateMicros) => (fn) => runAIAction({ feature: 'presentation', estimateMicros, userId: user._id, allOrNothing: true, ...(!preview && { makes: PRESENTATION }) }, fn)
  // A draft has no address to share a flight on: two previews of different topics at once are two plans, never one
  // answer handed to both.
  const plan = () => workOn(args.slate, () => analyzePresentation(args, user, stored, layout, counted, { brief, topic, persist: !preview, keyed: false, inApp }))
  const made = content ? await plan() : await singleFlight(`${user._id}:${slate.shareId}:create`, plan)
  let row = { _id: made.presentationId, version: made.version, name: made.name, isPublished: false,
    viewpoints: made.viewpoints, direction: made.direction, style: made.style, speakerNotes: made.speakerNotes || [], presentationData: layout, userId: user._id, quality: made.quality ?? null }
  if (style && row.direction?.steps) {
    const change = styleChange(row, palette ? { id: style, overrides: { palette } } : { id: style })
    if (change) {
      if (!preview) await saveDeck(row._id, change)
      row = { ...row, ...change }
    }
  }
  // "Present it in 3D" in the brief (docs/3d.md): the steps are chosen by the same rule as the 3D button's, no agent asked
  let flatHint = ''
  const said = solidsHere() ? liftAsk(brief) : null, ask = said && placed(said, -1)
  if (ask && ask.want !== 'off' && row.viewpoints?.length) {
    const done = liftsOrFlat(slate._id, () => {
      const deck = playableDeck({ deck: row.deck ?? null, viewpoints: row.viewpoints, slateJSON: { options: slate.options || {}, nodes: slate.nodes || [] } })
      return deck?.steps ? applyLift({ ask, deck, slate, boards: boardAreas(slate) }) : { lifts: [] }
    }), lifts = done?.lifts ?? []
    if ((!done || done.refused) && !row.viewpoints.some(liftedStep)) flatHint = done?.say ?? STAYS_FLAT
    if (lifts.length) {
      const change = withLifts(row, lifts)
      if (!preview) await saveDeck(row._id, change)
      row = { ...row, ...change }
    }
  }
  return { row, automatic: made.automatic, trivial: Boolean(made.trivial), reason: made.reason || '', wears: slate.options?.style?.id ?? null, ...(made.picturesHint && { picturesHint: made.picturesHint }), ...(flatHint && { flatHint }) }
}

/**
 * create_presentation from a one-line topic (A16b): the Slatebox agent plans the points (presentationPoints.mjs) and
 * they are drawn and presented as any slate. Counted like Present's plan: in the request it runs in (deckRequestFor
 * holds one for the whole call, so the points and the plan are one request), else in one of its own. The model and its
 * connection come from the presentation part's settings, never from here. → outline text (with how each section looks, where
 * 3D is on: { outline, looks?, says? }), or null when the answer held
 * too little to draw; a meter refusal (402) is thrown as it is; the agent being unreachable is 'points-unavailable'.
 */
export async function planDeckPointsFor({ userId, topic, brief = '' }) {
  const user = userId ? await Meteor.users.findOneAsync(userId) : null
  if (!user) throw new Meteor.Error('sign_in', 'Sign in to make a presentation.')
  const { system, user: asked } = pointsPrompts({ topic: String(topic || '').slice(0, 400), brief: String(brief || '').slice(0, MAX_SAID_CHARS), looks: solidsHere() })
  const prompts = [{ role: 'user', content: [{ type: 'text', text: asked }] }]
  const chosen = await resolveRequestConnection({ feature: 'presentation', request: { tools: true }, userId: user._id }).catch(() => null)
  const estimateMicros = pointsEstimateMicros(system.length + asked.length,
    planModels({ chosen }).map((model) => aiPrice(model, chosen?.scope === 'server' ? { provider: chosen.provider } : null)))
  // An answer that failed, or holds too little to draw, fails inside the counted request, so it costs nothing
  // (context.mjs allOrNothing), as Present's own does (planWithAI).
  const tooLittle = Symbol('too little')
  return runAIAction({ feature: 'presentation', estimateMicros, userId: user._id, allOrNothing: true }, async () => {
    const deadline = Date.now() + POINTS_TIME_LIMIT_MS
    const response = await req({
      system, prompts, functions: pointsFunctions(undefined, { looks: solidsHere() }), function_call: { name: 'planPoints' }, feature: 'presentation',
      userId: user._id, maxTokens: POINTS_OUTPUT_TOKENS, deadline, timeoutMs: POINTS_TIME_LIMIT_MS,
    })
    if (!response || response.abort) throw new Meteor.Error('points-unavailable', outWords(response, { words: false }) || planFailureReason(response))
    const toolUse = response?.json?.content?.find?.((part) => part.type === 'tool_use')
    const answer = toolUse?.input || response?.json
    const { asks, outline, says } = pointsBy(answer, [topic, brief])
    // what only the person knows, which nobody gave: asked for, never made up (nothing was made, so the request is given back)
    if (asks) { markNothingMade({ asks: true }); throw new Meteor.Error('needs-facts', asks) }
    if (!outline) throw tooLittle
    return solidsHere() || says ? { outline, ...(solidsHere() && { looks: pointsLooks(answer) }), ...(says && { says }) } : outline
  }).catch((error) => {
    if (error === tooLittle) return null
    throw error
  })
}

/** One metered request for a whole create_presentation from a topic: the points and Present's plan join it. */
export const deckRequestFor = (userId, fn) => runAIAction({ feature: 'presentation', userId, allOrNothing: true }, fn)

// (a timetable is saved by itself: whoever sends more with it hears so, instead of losing the rest)
const WITH_TIMETABLE = new Set(['presentationId', 'timetable', 'marks'])
method[CONSTANTS.methods.presentations.update] = async (args) => {
  if (args?.timetable !== undefined && Object.keys(args).some((key) => !WITH_TIMETABLE.has(key) && args[key] !== undefined)) throw new Meteor.Error('presentation-timetable', TIMETABLE_PROBLEMS.alone)
  const found = {}
  try {
    for (let tries = 0; tries < SAVE_TRIES; tries += 1) {
      const got = await updateOnce(args, found)
      if (got !== CHANGED_BETWEEN) { await delivered(found.request); return got }
      await savePause(tries)
    }
    throw stillSaving()
  } catch (error) {
    // the picture it found is on no presentation: the search for it is not charged
    await giveBackSearches(found.request)
    throw error
  }
}
const CHANGED_BETWEEN = Symbol('another save came between')
// What a new version takes from the one it is made from: its settings and the slate it was planned for.
const SAME = ['slateShareId', 'showNarrative', 'hideMenuOnPublish', 'autoplayOnPublish', 'isPublic', 'isEmbedded', 'playOnHover', 'presentationData', 'planVersion', 'layoutKey', 'promptsKey', 'imagesDay', 'imagesFound', 'userId', 'orgId', 'author']
const taken = (from, keys) => Object.fromEntries(keys.filter((key) => from?.[key] !== undefined).map((key) => [key, from[key]]))
// → { presentationId, version }: the number after this person's newest. Its steps are one list with lasting names, as in every row.
async function nextVersion(user, slate, from, fields) {
  const latest = await SlatePresentations.findOneAsync({ slateShareId: from.slateShareId, userId: user._id, ...deck }, { sort: { version: -1 }, fields: { version: 1 } })
  const version = Math.max(latest?.version || 0, from.version || 0) + 1, now = new Date(), row = { ...taken(from, SAME), ...fields }
  Object.assign(row, oneTalk(row, { fresh: true, wrote: true }))
  if (row.deck === null) delete row.deck
  const presentationId = await SlatePresentations.insertAsync({ ...row, version, timestamp: Date.now(), created: now, updated: now })
  if (user._id === slate.userId) deckSaved(user._id, slate._id)
  return { presentationId, version }
}
// What is kept of a step that a page plays: its notes and words, where it looks, its name and its scene.
const playedStep = (step) => ({
  nodeIds: [step.nodeIds].flat().map(String), narrative: String(step.narrative ?? ''), ...(typeof step.kicker === 'string' && { kicker: step.kicker }), ...(typeof step.layout === 'string' && { layout: step.layout }),
  ...Object.fromEntries(['duration', 'x', 'y', 'width', 'height'].filter((key) => Number.isFinite(step[key])).map((key) => [key, step[key]])), ...liftField(step),
})
// The steps somebody plays, as their next version beside `from`, with its settings and speaker notes: `from` stays as it is.
async function keepBeside(user, from, own, { viewpoints, direction = null, style = null }) {
  const slate = await guardPresentation(from.slateShareId, user._id, { inPage: true })
  const lines = await keptLines(from, own), sent = lines.back({ viewpoints, direction })
  if (lines.lost()) throw changedSince()
  const wears = style ? cleanStyleRef(style) : null, shaped = sent.direction ? sanitizeDirectionShape(sent.direction) : null, steps = sent.viewpoints.map(playedStep)
  return nextVersion(user, slate, from, {
    viewpoints: steps, direction: shaped && (wears ? { ...shaped, style: wears } : shaped), style: wears,
    name: `${slate.options?.name || 'Slate'} presentation`, description: '', automatic: false, quality: null,
    speakerNotes: from.speakerNotes?.length ? notesMoved(from.viewpoints, steps, from.speakerNotes) : [],
  })
}
// The same presentation once more, as this person's newest version; it stays in its own version too. → marks: what the marks of
// its hidden lines are in the new version, for a page that has the old ones.
async function asNewest(user, from, own) {
  const slate = await guardPresentation(from.slateShareId, user._id, { inPage: true })
  const newer = await SlatePresentations.findOneAsync({ slateShareId: from.slateShareId, userId: user._id, version: { $gt: from.version }, ...deck }, { fields: { _id: 1 } })
  if (!newer) return { presentationId: from._id, version: from.version }
  const now = await nextVersion(user, slate, from, {
    ...taken(from, ['viewpoints', 'direction', 'style', 'deck', 'boardStyle', 'name', 'description', 'automatic', 'quality', 'speakerNotes', 'viewpointsManuallyChanged', 'timetable', ORIGINAL_NAMES]), ...taken(own, [BEFORE_STYLE]),
  })
  const { shown } = await markedDeck(from, own), lines = await keptLines(from, own), mark = (await marking())({ slateShareId: from.slateShareId, _id: now.presentationId })
  const marks = Object.fromEntries([...new Set(marksIn(shown))].flatMap((was) => { const words = lines.words(was); return words ? [[was, mark(words)]] : [] }))
  return { ...now, ...(Object.keys(marks).length && { marks }) }
}
/**
 * When a deck's steps come and go, what is said, its hands and its sound, all by one clock (presentation-timetable.mjs), or null
 * to play by its steps again. Written alone. Its steps keep the names it calls them by. → null when another save came between
 */
async function keepTimetable(row, own, sent) {
  if (sent === null && !row.timetable) return { saved: true, timetable: null }
  if (sent === null) return await saveDeck(row._id, { timetable: null }, own?.[SAVE_MARK] ?? null) === null ? null : { saved: true, timetable: null }
  // (a line a board hides came to its owner blank, with its mark: it keeps its words)
  const lines = await keptLines(row, own), { timetable: words } = lines.back({ timetable: sent })
  if (lines.lost()) throw changedSince()
  // (and what the board's hidden notes do in it stays, though its owner was not shown that either)
  const forget = row.timetable ? await forgetHidden(row.slateShareId, row) : null, whole = forget ? timetableWithLeftOut(words, row.timetable, forget.undrawn) : words
  const { timetable, problem } = readTimetable(whole, row.deck?.steps ?? row.viewpoints)
  if (problem) throw new Meteor.Error('presentation-timetable', TIMETABLE_PROBLEMS[problem])
  return await saveDeck(row._id, { viewpoints: row.viewpoints, timetable }, own?.[SAVE_MARK] ?? null) === null ? null : { saved: true, timetable }
}
// found: the pictures searched for and copied already, so a second try asks (and counts) nothing again
async function updateOnce({
  presentationId,
  showNarrative,
  viewpoints,
  updatedViewpoint,
  deletedViewpoint,
  autoplayOnPublish,
  isEmbedded,
  playOnHover,
  isPublic,
  style,
  deck,
  direction,
  picture,
  revert,
  original,
  name,
  lifts,
  scenes,
  addScene,
  steps: stepsNow,
  beside,
  newest = false,
  timetable,
  marks = false,
  before = null,
}, found) {
  const user = await Meteor.userAsync()
  if (!user) return null
  check(name, Match.Maybe(String))
  const newName = name == null ? null : presentationName(name)
  if (name != null && !newName) throw new Meteor.Error('presentation-name', 'A presentation needs a name of 1 to 200 characters.')
  check(picture, Match.Maybe({ slot: Match.Integer, action: Match.OneOf('art', 'next') }))
  check(deck, Match.Maybe(Object))
  check(revert, Match.Maybe(Match.ObjectIncluding({ deck: Object })))
  if (revert && JSON.stringify(revert).length > 800_000) throw new Meteor.Error('presentation-deck', 'That presentation is too large to save.')
  check(direction, Match.Maybe(Object))
  // (the step it changed, as the page had it: with its words, or with their mark)
  check(before, Match.Maybe(Object))
  // (the id of the record the slate made of this deck in the same step: presentationBake keepOriginal)
  check(original, Match.Maybe(String))
  check(lifts, Match.Maybe([Match.ObjectIncluding({ step: Match.Integer })]))
  check(timetable, Match.Maybe(Object))
  if (timetable && JSON.stringify(timetable).length > TIMETABLE_MOST.chars) throw new Meteor.Error('presentation-timetable', TIMETABLE_PROBLEMS.size)
  check(scenes, Match.Maybe([Match.ObjectIncluding({ step: Match.Integer, notes: String })]))
  check(addScene, Match.Maybe(Match.ObjectIncluding({ step: Match.Integer, notes: String })))
  check(stepsNow, Match.Maybe(Object))
  if (stepsNow && JSON.stringify(stepsNow).length > 200_000) throw new Meteor.Error('presentation-deck', 'That presentation is too large to save.')
  check(beside, Match.Maybe({ viewpoints: [Match.ObjectIncluding({ nodeIds: Match.OneOf(String, [String]) })], direction: Match.Maybe(Object), style: Match.Maybe(Match.OneOf(String, Object)) }))
  check(newest, Boolean)
  if (beside && (beside.viewpoints.length > 200 || JSON.stringify(beside).length > 800_000)) throw new Meteor.Error('presentation-deck', 'That presentation is too large to save.')
  if (scenes?.length > 80 || (scenes && JSON.stringify(scenes).length > 100_000)) throw new Meteor.Error('presentation-deck', 'That presentation is too large to save.')
  if (lifts?.length > 200) throw new Meteor.Error('presentation-deck', 'That presentation is too large to save.')
  if (deck && JSON.stringify(deck).length > 400_000) throw new Meteor.Error('presentation-deck', 'That presentation is too large to save.')

  // first check to see if any SlatePresentations exist for this slate
  const own = await SlatePresentations.findOneAsync({ _id: presentationId, userId: user._id }, { fields: { [SAVE_MARK]: 1, [REWRITTEN]: 1, [BEFORE_STYLE]: 1 } })
  const row = await SlatePresentations.findOneAsync({
    _id: presentationId,
    userId: user._id,
  }), asRead = row?.viewpoints, existingPresentation = await asStored(row)

  if (!existingPresentation) {
    throw new Meteor.Error('presentation-not-found', 'Presentation not found')
  }
  if (existingPresentation.isPublished && !await mayChangePublished(user._id, existingPresentation)) {
    throw new Meteor.Error('slate-denied', 'Only someone who can edit this slate can change its published presentation.')
  }

  // Another sequence plays while this one waits to be used, and somebody changes it: what plays is a version of its own first.
  if (beside) return keepBeside(user, existingPresentation, own, beside)
  // Chosen by this person after a newer version of theirs: it is their newest now, which is what opens next.
  if (newest) return asNewest(user, existingPresentation, own)

  // Scenes set by hand, and another one after a step: written field by field (presentationScenes.mjs), nothing else with them.
  if (scenes?.length || addScene) {
    const { problem, back } = await keepScenes(presentationId, { scenes, addScene })
    if (problem) throw new Meteor.Error(problem, SCENE_PROBLEMS[problem])
    return { saved: true, ...(back?.length && { back }) }
  }

  // Steps taken off, one more, other notes on one, or one of those taken back: alone too.
  if (stepsNow) {
    const { problem } = await keepSteps(presentationId, stepChange(stepsNow))
    if (problem) throw new Meteor.Error(problem, SCENE_PROBLEMS[problem])
    return { saved: true }
  }

  // Its timetable, alone like them (null: none any more).
  if (timetable !== undefined) return await keepTimetable(existingPresentation, own, timetable) ?? CHANGED_BETWEEN

  // What the page has of this deck is without the lines a board hides (decksAsHiddenNow). A line it sends back blank for that
  // reason comes with its mark, and keeps the words it is stored with: only what the person changed changes.
  /* eslint-disable no-param-reassign */
  const stored = await hidingSlate(existingPresentation.slateShareId), heldNow = forgetHeldOf(stored, existingPresentation), told = heldNow?.told ?? (() => false)
  const lines = await keptLines(existingPresentation, own, { also: revert ? own?.[BEFORE_STYLE] : null }), sentBack = revert
  // (a page from before steps had names moved one of a style's: which place it means cannot be said, so nothing is written)
  if (updatedViewpoint && Array.isArray(viewpoints) && movedUnsaid(existingPresentation, asRead, viewpoints, updatedViewpoint)) throw changedSince()
  if (!marks && heldNow && ((viewpoints && losesLines(existingPresentation.viewpoints, viewpoints, told)) || (deck && losesLines([existingPresentation.deck ?? existingPresentation.viewpoints, existingPresentation.direction], [deck, direction], told)))) throw changedSince();
  ({ viewpoints, updatedViewpoint, deletedViewpoint, deck, direction, revert } = lines.back({ viewpoints, updatedViewpoint, deletedViewpoint, deck, direction, revert }))
  // (nobody else changed the words of a line that came back hidden, and none is lost without a word)
  // (a slate that is back at its original is not refused its deck: the person is told what is missing, below)
  if (lines.lost() && !revert) throw changedSince()
  // A step's caption typed over in two tabs, or by two people: the second is refused (the page keeps what was typed), never
  // the last save winning without a word. before: the step as this page had it (its words, or the mark of a line hidden there).
  const mine = Array.isArray(viewpoints) && updatedViewpoint ? stepWritten(viewpoints, updatedViewpoint) : -1
  // (its time too: the one somebody else gave it since stays, where this page only wrote words or moved it)
  const timed = before && mine >= 0 && stepId(before) && before.duration === updatedViewpoint.duration ? (existingPresentation.viewpoints ?? []).find((step) => stepId(step) === stepId(before))?.duration : undefined
  if (Number.isFinite(timed) && timed !== updatedViewpoint.duration) {
    viewpoints = viewpoints.map((step, k) => (k === mine ? { ...step, duration: timed } : step))
    updatedViewpoint = { ...updatedViewpoint, duration: timed }
  }
  const wrote = mine >= 0 ? { ...updatedViewpoint, at: mine } : updatedViewpoint
  if (before && mine >= 0 && Array.isArray(existingPresentation.viewpoints)) {
    const mark = isHiddenLine(before, 'narrative') ? marksOf(before).narrative : null
    const keeper = typeof mark === 'string' ? (await marking())(existingPresentation) : null
    const readThere = (step) => {
      const words = String(step?.narrative ?? '')
      return !mark ? words.trim() === String(before.narrative ?? '').trim() : keeper ? keeper(words) === mark : words === String(mark?.was ?? '')
    }
    // The stored step this page changes: the one it was when the page read it; of several on the same notes, one that still
    // says what the page read, if none of the page's other steps is that one.
    const storedSteps = existingPresentation.viewpoints, places = sentPlaces(existingPresentation, viewpoints.map((step, k) => (k === mine && !mark ? { ...step, narrative: before.narrative ?? '' } : step)))
    const there = storedSteps[places[mine]], same = there && !stepId(there) && storedSteps.some((one, j) => !places.includes(j) && stepKey(one) === stepKey(before) && readThere(one))
    if (there && !same && !readThere(there) && String(updatedViewpoint.narrative ?? '') !== String(there.narrative ?? '')) throw changedSince()
  }
  // The other steps' captions are the stored ones, so what another tab or person saved meanwhile stands too, and a scene added
  // elsewhere that the page has not heard of stays, so its line is not missing.
  const steps = Array.isArray(viewpoints) ? heldSteps(existingPresentation, viewpoints, deletedViewpoint, wrote) : viewpoints
  const asSent = heldNow && Array.isArray(viewpoints) ? heldSteps(existingPresentation, viewpoints, deletedViewpoint, wrote, { asSent: true }) : steps
  if (heldNow && viewpoints && stepsLose({ stored: existingPresentation, now: asSent, over: lines.over(), before, changed: marks ? null : updatedViewpoint, deleted: deletedViewpoint, notes: noteIds(stored), told })) throw changedSince()
  const viewpointsManuallyChanged = { deleted: [], updated: [], ...structuredClone(existingPresentation.viewpointsManuallyChanged) }

  // console.log(
  //   'got presentation',
  //   JSON.stringify(existingPresentation, null, 2),
  //   viewpointsManuallyChanged
  // )

  if (updatedViewpoint) {
    // if the updatedviewpoint nodeIds matches what is already saved in the manually changed viewpoints,
    // then we should update the existing viewpoint
    const existingViewpoint = viewpointsManuallyChanged.updated.find((ee) =>
      ee.nodeIds.every((nodeId) => updatedViewpoint.nodeIds.includes(nodeId))
    )
    if (existingViewpoint) {
      existingViewpoint.duration = updatedViewpoint.duration
      existingViewpoint.narrative = updatedViewpoint.narrative
      if (Number.isFinite(updatedViewpoint.x)) {
        existingViewpoint.x = updatedViewpoint.x
      }
      if (Number.isFinite(updatedViewpoint.y)) {
        existingViewpoint.y = updatedViewpoint.y
      }
      if (updatedViewpoint.width) {
        existingViewpoint.width = updatedViewpoint.width
      }
      if (updatedViewpoint.height) {
        existingViewpoint.height = updatedViewpoint.height
      }
      console.log('existingViewpoint updated', { nodes: existingViewpoint.nodeIds?.length ?? 0, narrativeLength: existingViewpoint.narrative?.length ?? 0 })
    } else {
      const newViewpoint = {
        nodeIds: updatedViewpoint.nodeIds,
        duration: updatedViewpoint.duration,
        narrative: updatedViewpoint.narrative,
      }
      if (Number.isFinite(updatedViewpoint.x)) {
        newViewpoint.x = updatedViewpoint.x
      }
      if (Number.isFinite(updatedViewpoint.y)) {
        newViewpoint.y = updatedViewpoint.y
      }
      if (updatedViewpoint.width) {
        newViewpoint.width = updatedViewpoint.width
      }
      if (updatedViewpoint.height) {
        newViewpoint.height = updatedViewpoint.height
      }
      viewpointsManuallyChanged.updated.push(newViewpoint)
    }
  }
  if (deletedViewpoint) {
    // if the deletedViewpoint nodeIds matches what is already saved in the manually changed viewpoints,
    // then we should remove the existing viewpoint
    const viewpointAlreadyDeleted = viewpointsManuallyChanged.deleted.find(
      (ee) =>
        ee.nodeIds.every((nodeId) => deletedViewpoint.nodeIds.includes(nodeId))
    )
    if (!viewpointAlreadyDeleted) {
      viewpointsManuallyChanged.deleted.push({
        nodeIds: deletedViewpoint.nodeIds,
      })
    }
  }

  const updateFields = {}
  let linesMissing = false, known = null

  if (showNarrative != null) {
    updateFields.showNarrative = showNarrative
  }
  // Its owner may rename it (the row is found by their own id above).
  if (newName) updateFields.name = newName
  // A one-click style switch: the same direction composed in the new style. The steps stay the
  // same notes in the same order; no AI is asked and nothing is counted.
  // Worn on the slate ("Wear this style"): the browser put the style on the slate itself (one undo
  // step, saved with the slate) and sends the deck that plays it: camera steps over the slate's own
  // notes. Kept as sent, made safe; the direction is checked as any is.
  const sent = style != null && deck != null ? sanitizeBakedDeck(deck) : null
  const { deck: worn, direction: wornDirection } = sent ? heldDeck(existingPresentation, sent, sanitizeDirectionShape(direction)) : {}
  if (style != null && deck != null && !worn) throw new Meteor.Error('presentation-deck', 'That presentation could not be saved. Choose the style again.')
  if (worn) {
    Object.assign(updateFields, {
      style: cleanStyleRef(style),
      deck: worn,
      ...(wornDirection ? { direction: { ...wornDirection, style: cleanStyleRef(style) } } : {}),
      viewpoints: worn.steps.map((step) => ({ nodeIds: step.nodeIds, narrative: step.narrative, duration: step.duration, ...liftField(step) })),
      // The slate keeps the look the deck has now, for "Revert to original", as the page sees it: its hidden lines are blank there.
      ...(heldNow && typeof original === 'string' && original && !deckWornStyle(existingPresentation) ? { [BEFORE_STYLE]: lookBeforeStyle(existingPresentation, original.slice(0, 64)) } : {}),
    })
  } else if (revert) {
    // "Revert to original": the slate went back to the original it kept when it first wore a style
    // (presentationBake.revertToOriginal), and the deck goes back to the one it played then: its
    // style (or none), its direction and the camera over the slate as it is again.
    const back = sanitizeBakedDeck(revert.deck)
    if (!back) throw new Meteor.Error('presentation-deck', 'That presentation could not be reverted. Try again.')
    // (the copy the server kept whole is the slate's record of this very deck: both have its id. The steps come from the record
    // when it has any, else from the page, which marks its hidden lines)
    const whole = own?.[BEFORE_STYLE]?.id && own[BEFORE_STYLE].id === revert.original ? own[BEFORE_STYLE] : null
    if (heldNow) back.steps = revertedSteps(back.steps, [whole?.steps, existingPresentation.viewpoints], told)
    const shaped = sanitizeDirectionShape(whole?.direction ? originalNamed({ id: whole.id, direction: whole.direction }, await originalNames(existingPresentation)).direction : revert.direction)
    // (its record is taken as it is. Some lines were hidden when it was made, and nobody has them whole: the person is told)
    // (the copy the server kept may have no steps, or no direction: then they are the page's, and a hidden line of theirs whose
    // words are not there any more is missing too. Steps without a box are not kept: sanitizeBakedDeck)
    linesMissing = (!whole && (revert.blanks === true || lines.lost() > 0))
      || stillBlank(sentBack.deck.steps.filter((step) => step?.box), back.steps) || (!whole?.direction && stillBlank(sentBack.direction, revert.direction))
    // A style brings no scene, so every one a step has now is somebody's and stays on it.
    Object.assign(updateFields, revertChange(existingPresentation, { deck: back, direction: shaped, style: revert.style }))
  } else if (style != null) {
    const change = styleChange(existingPresentation, style)
    if (!change) throw new Meteor.Error('presentation-unstyled', 'This presentation has no art direction to restyle. Press Present to plan it again.')
    Object.assign(updateFields, change)
  }
  // Steps shown in 3D, or flat again (the 3D button, and the chat's words): only the steps' lift changes.
  if (lifts) Object.assign(updateFields, withLifts({ ...existingPresentation, ...updateFields }, lifts))
  // A person's choice of a picture before publishing: the style's own art there, or another
  // picture for the same reason (a search, counted like any).
  let pictured = null
  if (picture) {
    // (as every search a person asks for: with an account, and said before anything is asked)
    if (picture.action === 'next' && user.isAnonymous) throw await guestRefusal({ deck: true })
    if (picture.action === 'next') await refuseAgentPictures({ userId: user._id, shareId: existingPresentation.slateShareId, deck: true })
    const who = { userId: user._id, shareId: existingPresentation.slateShareId }
    const mine = picture.action === 'next' && await ownPicturesOpen(who)
    const google = mine && await googlePicturesFirst(who)
    // (found: what an earlier try of this same change was answered, never asked or counted twice)
    const change = (own) => pictureChange(existingPresentation, picture, {
      search: (query, page) => (found[`${own} ${page} ${query}`] ??= own ? searchOwnPictures({ query, page, limit: 10 }) : searchPictures({ query, limit: openPicturesForDecks() ? 10 : 5, page, filter: LICENCE_FILTER, strict: true, careful: true })),
      copy: (link, item) => (found[link] ??= copyPicture(link, user._id, item)),
      ...(!own && !openPicturesForDecks() && { pages: [1, 2], tries: 8 }),
    })
    const counted = async () => {
      if (found.refused) return null
      if (found.counted) return change(false)
      const other = await workOn({ shareId: existingPresentation.slateShareId }, () => runSearches({ feature: 'image-search', kind: 'imageSearch', allOrNothing: true, makes: PRESENTATION }, async (group) => {
        found.request = group
        const other = await change(false)
        // (pictures were found, and none could be used: the search is not charged)
        if (!other) markNothingMade()
        return other
      })).catch((error) => { if (mine) { found.refused = true; return null } throw error })
      found.counted = !found.refused
      return other
    }
    // Only another picture is searched for (and counted, but for the open collections'); drawn art costs nothing.
    if (mine && !google) await refusePastCopies(user._id)
    if (picture.action !== 'next' || (mine && !google)) pictured = await change(mine)
    else {
      pictured = await counted()
      // Google refused or had no other: the free ones
      if (!pictured && mine) { await refusePastCopies(user._id); pictured = await change(true) }
    }
    if (!pictured) throw new Meteor.Error('picture-unavailable', picture.action === 'next' ? 'No other picture was found for this step. Try drawn art instead.' : 'That picture is no longer in this presentation.')
    Object.assign(updateFields, pictured, found.request && !found.request.gone && paidWith(existingPresentation, [found.request.id]))
    // On the presentation alone: a deck of a style its slate no longer wears (or the camera a revert left) stops playing, the
    // steps just composed with the picture play instead. A deck the slate wears stays: the page wears the picture on it.
    if (isBakedDeck(existingPresentation.deck)) {
      const on = await Slates.findOneAsync({ shareId: existingPresentation.slateShareId }, { fields: { 'options.style': 1 } })
      if (!playsWornStyle(existingPresentation, on)) updateFields.deck = null
    }
  }
  if (viewpoints) {
    if (wroteOnGone(existingPresentation, viewpoints, updatedViewpoint)) throw new Meteor.Error('step-gone', 'Somebody has taken this step off since. Copy your words, then open the presentation again.')
    updateFields.viewpoints = steps
    if (Array.isArray(viewpoints)) known = heldPlaces(existingPresentation, viewpoints, deletedViewpoint, wrote)
    // a talk in a style plays its deck, not these: the same words, order and steps there
    if (Array.isArray(viewpoints) && !updateFields.deck && !updateFields.direction) Object.assign(updateFields, heldLook(existingPresentation, viewpoints, deletedViewpoint, wrote))
    // A sequence someone has edited is theirs, no longer the automatic one.
    updateFields.automatic = false
  }
  if (isEmbedded != null) {
    updateFields.isEmbedded = isEmbedded
  }
  if (playOnHover != null) {
    updateFields.playOnHover = playOnHover
  }
  if (autoplayOnPublish != null) {
    updateFields.autoplayOnPublish = autoplayOnPublish
  }
  if (isPublic != null) {
    updateFields.isPublic = isPublic
  }
  if (playOnHover != null) {
    updateFields.playOnHover = playOnHover
  }
  if (autoplayOnPublish != null) {
    updateFields.autoplayOnPublish = autoplayOnPublish
  }

  if (
    viewpointsManuallyChanged.deleted.length > 0 ||
    viewpointsManuallyChanged.updated.length > 0
  ) {
    updateFields.viewpointsManuallyChanged = viewpointsManuallyChanged
  }
  // A worn style's deck is what plays: it takes the change too.
  if (viewpoints && !updateFields.deck) {
    const next = withOwnSteps({ ...existingPresentation, viewpoints: updateFields.viewpoints, viewpointsManuallyChanged })
    if (next.deck !== existingPresentation.deck) updateFields.deck = next.deck
  }

  // (a published one keeps the share card it went up with until it is published again, as it keeps all that visitors see)
  const hides = (existingPresentation === row ? null : heldNow) ?? forgetHiddenOf(stored, existingPresentation)

  if (Object.keys(updateFields).length > 0) {
    const rewritten = lines.rewritten()
    if (rewritten) updateFields[REWRITTEN] = rewritten
    const kept = await saveDeck(presentationId, updateFields, own?.[SAVE_MARK] ?? null, known)
    if (kept === null) return CHANGED_BETWEEN
    // (deleted meanwhile: the picture it found is on no presentation, so the search for it is not charged)
    if (!kept) await giveBackSearches(found.request)
  }

  // A picture change gives back the deck's new direction for the presenter to play.
  // A step taken off by a page that had not heard of the scene somebody made of it and worked on: that one stays, and is said so.
  const answer = pictured ? { ...viewpointsManuallyChanged, direction: pictured.direction } : known?.stayed.length ? { ...viewpointsManuallyChanged, sceneStays: true } : viewpointsManuallyChanged
  const shownAnswer = hides ? hides(answer, (await marking())(existingPresentation)) : answer
  return linesMissing ? { ...shownAnswer, linesMissing } : shownAnswer
  /* eslint-enable no-param-reassign */
}

Meteor.methods(method)
