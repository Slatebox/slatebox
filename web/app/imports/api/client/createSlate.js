/* eslint-disable new-cap */
import { Meteor } from 'meteor/meteor'
import { Slatebox } from 'slateboxjs'
// (read whole: loadGuard is absent from an engine without the guard, and a named import of it would not be there)
import * as engineEntry from 'slateboxjs'
import { noteEngine } from './engineMarks'
import './stickyShape'
import './stickyTyping.mjs'
import saveSlateLite from './saveSlate'
import { Organizations, OrganizationSettings } from '../common/models'
import CONSTANTS from '../common/constants'
import { callForTeam } from '../../ui/common/page-team'
import { presetNoteStyle } from '../../ui/common/noteStyle.mjs'
import { wearNoteStyle } from '../../ui/common/newNote.mjs'
import { DEFAULT_PRESET_QUERY, defaultPreset as teamStyle } from '../common/brandSettings.mjs'
import { designHere } from '../common/design/flag.mjs'
import { loadSlateFaces } from '../../ui/components/presentations/slateFaces.mjs'
import { backgroundColors, presetContainerStyle } from '../common/slateBackground.mjs'
import { claimProjectForSave } from './pendingProject.mjs'
import { drawRoomAtOnce, holdRoom, loadSlateInSlices } from './slate-load-slices.mjs'
import { placeEmbed } from './embed-sheet.mjs'
import { browserPause } from './boot-slices.mjs'
import * as workshopModel from 'slateboxjs/workshops/model'
import { openOnRegion, phoneOpening } from '../common/open-on.mjs'
import { showPage } from '../../ui/common/showPage.mjs'
import { firstView, stillShows } from '../common/first-view.mjs'
import { beginningView } from './beginning-view.mjs'
import { lastView } from './last-view.mjs'
import { PHONE_VIEW, boardNeedsRules, isPhoneView, phoneBoardRegion } from '../common/workshop-phone-view.mjs'
import { columnLayout, workshopOrigin } from '../common/workshop-look.mjs'
import { slateBoards } from '../common/slate-boards.mjs'
import { unseenUntilDrawn } from '../../ui/common/hiddenNotes.mjs'
import { quietPlaces, sayPlaces } from '../../ui/common/quietPlaces.mjs'

// Shows the page the slate says it opens on, or null: not a board, and a phone's window (open-on.mjs). One picked on "What
// should we make?" opens on its page at every width, whole and clear of the zoom buttons: it is what they pressed.
function openingPage(engine, stored) {
  if (stored?.creative?.model) return null
  const picked = stored?.options?.made ? openOnRegion(stored) : null
  return (picked && (() => showPage(engine, picked))) ?? phoneOpening(engine, stored)
}

// A workshop slate opened on a phone: the camera is put where the board will be framed (useWorkshopOnCanvas: lanes one a
// row, at the board's full width, from its top; workshop-phone-view.mjs) before any note is drawn, and the load leaves it
// there. Fitted to the slate's own notes first (the board's notes come later), a note beside the board was drawn large in
// the middle of the phone and became the page's largest paint, after the server's first view (9.3 s, walk C 2026-12-13).
// Returns the framing again (for after the load), or null: not a workshop slate (nor one that names the page it opens
// on), not a phone, a kit's board, or a board that cannot be laid out here (the load fits the camera as before).
async function phoneBoardCamera(slate, stored, { embed = false, reads = false } = {}) {
  // An empty slate where designs are on: nothing to frame yet. The engine would wait three seconds for its first notes and
  // fit all of them, over a page picked or added that soon and just shown (make/DoorCanvas.jsx, addPage.mjs).
  if (designHere() && !stored?.creative && !stored?.nodes?.length) return () => {}
  const model = stored?.creative?.model
  const workshop = model?.kind === 'workshop' ? model.workshop : null
  const engine = slate?.v2 ?? slate
  const width = engine?.element?.clientWidth
  const page = openingPage(engine, stored)
  page?.()
  if (page) return page
  // a slate an agent made whose words can't be read when it is shown whole opens at its beginning (first-view.mjs);
  // on another site's page, and for somebody who only reads it, it opens as every other slate does
  const beginning = !embed && !reads && typeof engine?.fitToWidth === 'function' ? firstView(stored, { width, height: engine?.element?.clientHeight }) : null
  if (beginning) {
    // (where this person last looked on it, if they have moved it before and notes still stand there: last-view.mjs)
    const kept = lastView(stored.shareId)
    const view = beginningView(engine, stored, stillShows(stored, kept, { width, height: engine.element.clientHeight }) ? kept : null)
    view.show()
    return Object.assign(() => view.show(), { beginning: view })
  }
  if (!workshop || !width || !isPhoneView(width) || typeof engine?.fitToWidth !== 'function') return null
  try {
    // the board's rules lay out its legend (the canvas loads them before it draws the board)
    if (boardNeedsRules(workshop)) await import('slateboxjs/workshops/behaviour')
    const origin = workshopOrigin(stored.options, Array.isArray(stored.nodes) ? stored.nodes : [])
    const framed = phoneBoardRegion(workshop, { origin, viewWidth: width, columnLayout, model: workshopModel })
    if (!framed) return null
    const show = () => engine.fitToWidth(framed.region, PHONE_VIEW.pad, 1)
    show()
    return show
  } catch (err) {
    console.warn('The board could not be framed before it loaded.', err)
    return null
  }
}

const sessionStore = () => { try { return window.sessionStorage } catch { return null } }

async function createSlate(
  slateBase,
  events,
  isNew,
  isGuest,
  currentAIContext,
  // offline: drawn from the copy kept on this device with no connection (offlineCanvas.js). The
  // account and its team are not loaded then, so the team's style is not read: the slate's own is used.
  // reads: this person can't edit it, so an empty place for a photo doesn't ask them for one (quietPlaces.mjs).
  // embed: drawn whole in another site's frame, where nothing moves it: no small map and no zoom control.
  { offline = false, reads = false, embed = false } = {}
) {
  let publicDefault = false
  let newSlate = slateBase
  async function ensureDeps() {
    return new Promise(async (resolve) => {
      if (
        (Meteor.user() &&
          Meteor.user().orgId &&
          (await Organizations.findOneAsync())) ||
        (Meteor.user() && !Meteor.user().orgId) ||
        isGuest
      ) {
        resolve(true)
      } else {
        setTimeout(async () => {
          resolve(await ensureDeps())
        }, 500)
      }
    })
  }

  if (!offline) await ensureDeps()

  let defaultPreset = null
  const fonts = {}

  // A stored slate is shown in the style of its own team, whichever one this person has open (server: styleOfSlate); a new one starts on
  // that of the open team. Somebody in no team asks only where the slate has no background of its own.
  const ofSlate = !isNew && newSlate.shareId ? { slate: newSlate.shareId } : {}
  if (!offline && (Meteor.user()?.orgId || (ofSlate.slate && !newSlate.options?.containerStyle))) {
    // The team's one slate style: the brand kit's default preset (the newest one not removed).
    try {
      const matchingSettings = await callForTeam(
        CONSTANTS.methods.organizationSettings.getByQuery,
        { ...DEFAULT_PRESET_QUERY, ...ofSlate }
      )
      defaultPreset = teamStyle(matchingSettings)
    } catch (error) {
      console.error('Error fetching default organization preset:', error)
      defaultPreset = null // Ensure it's null on error
    }

    // A preset names its note font by a typography setting's name: find that font's family (the
    // name itself is used when it can't be found).
    if (defaultPreset?.value?.categoryFont) {
      try {
        const typography = await callForTeam(
          CONSTANTS.methods.organizationSettings.getByQuery,
          { type: 'typography', ...ofSlate }
        )
        ;(typography ?? []).forEach((setting) => {
          if (setting?.value?.name && setting.value.value) fonts[setting.value.name] = setting.value.value
        })
      } catch {
        // The preset's font name stands.
      }
    }

    // New slates are private for everyone.
  }

  // The slate's background: the team's style (the brand kit's default preset), else white, the
  // background nobody chose (in dark mode the canvas shows it as the dark canvas, ui/common/canvasTheme.mjs;
  // it is saved as white). A stored slate's own containerStyle replaces it when the slate is loaded; one
  // stored without any stays on this, and its card on My slates is drawn on the same (slateBackground.mjs).
  let containerStyle = presetContainerStyle(defaultPreset?.value)
  let bgColors = backgroundColors(containerStyle)

  if (!offline && !defaultPreset?.value?.background && currentAIContext?.aid) {
    // Fallback for AI context if no preset (kept original logic)
    bgColors = (
      await Meteor.callAsync(CONSTANTS.methods.colors.buildColorPalette, {
        type: 'shades',
      })
    ).slice(0, 5)
    containerStyle = {
      ...containerStyle,
      backgroundColor: bgColors[0],
      backgroundGradientColors: bgColors,
    }
  }

  const opts = {
    id: newSlate.options?.id, // important so that the collab init works correctly
    name: newSlate.options?.name || currentAIContext?.prompt || 'Untitled slate',
    description: newSlate.options?.description || '',
    defaultLineColor: currentAIContext?.aid
      ? Slatebox.utils.whiteOrBlack(bgColors[0])
      : '#333',
    viewPort: {
      allowDrag: true,
      useInertiaScrolling: true,
      showGrid: false,
      snapToObjects: true,
    },
    // debugMode: true,
    showMultiSelect:
      newSlate.options?.showMultiSelect != null
        ? newSlate.options?.showMultiSelect
        : true,
    showUndoRedo:
      newSlate.options?.showUndoRedo != null
        ? newSlate.options?.showUndoRedo
        : true,
    showbirdsEye: !embed && (newSlate.options?.showbirdsEye ?? true),
    showZoom: !embed && (newSlate.options?.showZoom ?? true),
    isSharing: true,
    imageFolder: '/images/',
    container: 'slateCanvas',
    // The app draws the bar over a selection itself (stylebar/StyleBar.jsx) from the engine's
    // onSelectionFrame; the engine draws no pill of its own.
    contextToolbar: 'host',
    isEmbedded: currentAIContext?.isEmbedded,
    enabled: true,
    containerStyle, // Use the calculated containerStyle
    allowCollaboration: true,
    huddleType: newSlate.options?.huddleType ?? 'audio',
    mindMapMode: true,
    autoResizeNodesBasedOnText: false,
  }
  if (isNew) {
    opts.isPublic = publicDefault
    opts.isPrivate = !publicDefault
    opts.isUnlisted = false
  }
  if (currentAIContext?.aid) {
    opts.layoutType = {
      val: 'dot',
      overlap: 'scalexy',
      rankdir: 'TB',
    }
    opts.createdViaAI = true
  }

  noteEngine(engineEntry)
  const slate = await new Slatebox.slate(opts, events).init()
  // the live room is joined from here on: what it says waits for the slate itself (slate-load-slices.mjs)
  const letRoomIn = holdRoom(slate)
  // The page gets the main thread back between making the canvas and drawing the slate's notes, and between pieces of
  // the drawing (slate-load-slices.mjs): a cold /canvas ran all of it in one 0.59 s task of a phone's thread (4x).
  const pause = typeof window !== 'undefined' ? browserPause(window) : null
  if (pause) await pause()
  // How a new note looks on this slate (the welcome's note, a double-click, the tool dock): the
  // organisation's default preset, or the default note.
  slate.noteStyle = presetNoteStyle(defaultPreset?.value, fonts)
  wearNoteStyle(slate)

  slate.shareId = newSlate.shareId

  if (isNew) {
    // A plain new slate starts empty: the canvas shows its welcome (ui/components/SlateWelcome.jsx)
    // until the first note or board, so every slate is not one more lone note.
    // "Add a slate" in a project (/new?projectId=): the first save files it there (pendingProject.mjs).
    const projectId = isGuest ? null : claimProjectForSave(sessionStore())
    // Canvas.jsx's first save of a new slate (saveSlateLite.js) reaches the server before this queued
    // one, so it carries the project too: whichever makes the slate files it there.
    slate.newSlateProjectId = projectId || null
    await saveSlateLite({
      slate,
      userId: newSlate.userId, // Ensure correct user ID context
      orgId: newSlate.orgId, // Ensure correct org ID context
      ...(projectId && { projectId }),
      pkg: {},
    })
    newSlate = JSON.parse(slate.exportJSON())
  }

  // A workshop's notes and cards that traded places are as the server recorded each trade, with the
  // board: the engine keeps to the stored slate for those notes until the room has been told.
  const loaded = newSlate.creative
    ? { ...newSlate, options: { ...newSlate.options, collabTrades: { through: newSlate.creative.revision ?? 0, trades: newSlate.creative.trades ?? {} } } }
    : newSlate
  // The design studio's fonts, where it is on, join this page's list (a note's bar names the font it is in).
  if (designHere()) import('../common/design/fonts/offer.mjs').then((m) => m.offerDesignFonts()).catch(() => null)
  // What a board still hides is on no frame before the board itself is drawn (hiddenNotes.mjs).
  const hiding = slateBoards(loaded).map(({ id, model }) => ({ id, workshop: model.workshop, notes: workshopModel.revealRule(model.workshop)?.notes ?? [] })).filter(({ notes }) => notes.length)
  if (hiding.length) await import('../common/waiting-notes.mjs').then(({ quotingArt, waitingOn }) => { for (const board of hiding) { board.notes = waitingOn(board.workshop); board.art = [...quotingArt(loaded.nodes, new Set(board.notes))] } }, () => { /* all of them, then */ })
  unseenUntilDrawn(hiding, slate)
  if (reads) quietPlaces(loaded.nodes); else sayPlaces()
  // an embed shows all of its slate, or the page it names, as every other view does
  if (embed && !openingPage(slate.v2 ?? slate, loaded)) placeEmbed(slate.v2 ?? slate, loaded)
  const framedBoard = await phoneBoardCamera(slate, loaded, { embed, reads })
  // Every note drawn in its own face from the start, as Present draws it (slateFaces.mjs): the
  // engine wraps and fits a note's words with the face it has when the note is drawn.
  await loadSlateFaces(loaded)
  await loadSlateInSlices(slate, loaded, { pause, now: () => performance.now(), fit: !framedBoard })
  framedBoard?.()
  // How far the slate's room had gone, as its saves said (server/common/older-page-saves.mjs): what this page writes is
  // later than that, even where the relay has forgotten the room.
  ;(slate.v2 ?? slate).collab?.sawTime?.(loaded.roomTime)
  // Canvas.jsx frames it again once a phone's toolbars are in
  if (framedBoard && !loaded.creative) slate.phoneFrame = framedBoard
  // ("See the whole slate" is offered while this is set: SeeWholeSlate.jsx)
  if (framedBoard?.beginning) slate.firstView = framedBoard.beginning
  // (a page that checks its room, Canvas.jsx followRoom: any but a new slate, also one whose connection comes later)
  if (!isNew) drawRoomAtOnce(slate)
  letRoomIn()

  // if (currentAIContext?.aid && !currentAIContext?.isConversation) {
  //   // set initial layout
  //   const packageLayout = slate.nodes.packageLayout()
  //   const recalculate = await Meteor.callAsync(
  //     CONSTANTS.methods.layouts.calculate,
  //     {
  //       layoutType: {
  //         val: 'dot',
  //       },
  //       packageLayout,
  //     }
  //   )
  //   slate.nodes.applyLayout({ ...recalculate, skipCenter: true })
  // }

  return slate // Return the client-side slate object
}

export default createSlate // Export as default again
