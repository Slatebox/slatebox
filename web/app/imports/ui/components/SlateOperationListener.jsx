/* eslint-disable no-underscore-dangle */
import React from 'react'
import { Meteor } from 'meteor/meteor'
import CONSTANTS from '../../api/common/constants'
import { SlateOperationRuns } from '../../api/common/models'
import executeSlateOperations from '../../api/client/executeSlateOperations'
import { drawBubble } from '../../api/client/drawBubble.mjs'
import { bubbleOfPlan } from '../../api/common/comment-bubble.mjs'
import { knowsFonts } from '../../api/client/planFonts.mjs'
import { drawPutBack } from '../../api/client/drawPutBack.mjs'
import { waitForRun } from '../../api/client/waitForRun.mjs'
import { appliesToCanvas, askWhileOpen, runPlan, runsSince, isRestore } from '../../api/common/slate-operation-runs.mjs'
import { exportForSave, lacking, ownMeanwhile, drewRestored, overtakenDone, overtakenOn, ownOn, setAsideWhenOvertaken, tellRoom, whenBehind, whileDrawn } from '../../api/client/saveSlateLite'
import { foldOptionsIntoBase, foldRun, optionsOfPlan, restoreOf } from '../../api/common/slate-save-patch.mjs'
import { isOwnRun, isOwnVersion } from '../../api/client/ownRuns.mjs'
import { takenDown } from '../../api/common/slate-closed.mjs'
import { isOvertaken, ownRunsDrawn, restoreCame, runDrawn } from '../../api/client/keptElsewhere.mjs'
import { takeDownPreviewsOf } from '../../api/common/conversation-preview.mjs'
import { takeDownGhostsOf } from '../../api/common/suggestion-ghosts.mjs'

// The notes as this page has them, by id, as text: to see what a run it drew changed.
function notesAsText(slate) {
  try {
    return new Map((exportForSave(slate).nodes || []).map((note) => [note?.options?.id, JSON.stringify(note)]))
  } catch {
    return null
  }
}

// Whether a plan that was drawn left out a note it makes (the engine passes over one it can't draw, without a word).
const leftOut = (slate, plan) => {
  const nodes = (slate.v2 ?? slate).nodes, operations = plan?.operations ?? []
  const gone = new Set(operations.flatMap(({ kind, target }) => (kind === 'delete_nodes' ? target?.ids ?? [] : [])))
  return Boolean(nodes?.one) && operations.some(({ kind, ids }) => kind === 'add_nodes' && ids?.some((id) => !gone.has(id) && !nodes.one(id)))
}

// What changes as a run draws: the notes on this canvas, how many are drawn (a note gets its
// relationships once drawn), and their lines.
function canvasProgress(slate) {
  const notes = slate?.nodes?.allNodes || []
  const drawn = notes.filter((node) => node?.relationships).length
  const lines = notes.reduce((sum, node) => sum + (node?.relationships?.associations?.length || 0), 0)
  return `${notes.length}:${drawn}:${lines}`
}

// projectKey: a project link's key this slate was opened with (?p=). page, opening: what the page called itself as it opened
// the slate, and what the server told it then (server/common/opening-note.mjs). onBehind: this page lacks an edit it can only
// get by reading the slate anew; onAnswered: it is sent the slate's edits. onRun: told the ids of the notes a run brought in and took
// away, and, for a run of this page's own person, the notes it reworded ({ id, was, now }), and the notes it moved that had
// a place here not saved yet ({ id, x, y }). ask: what the server says of values
// a run came for that were changed here meanwhile (keepNewer.mjs). onLacks: a note somebody works on is stored and not on this page.
// reopen(standsOn): the slate as it is stored now (slates.open), for a version put back on the server; onRestored(patch, own): it is
// drawn; what this page's person had changed there and not saved, or null; own: they put it back themselves, here.
export default function SlateOperationListener({ slate, revision = 0, projectKey = null, page = null, opening = null, onBehind = null, onAnswered = null, onRun = null, ask = null, onLacks = null, reopen = null, onRestored = null }) {
  const canvas = React.useRef({})
  canvas.current = { reopen, onRestored, onRun }
  // The runs saved after the revision this canvas loaded, by the server's numbering: one saved
  // between loading the slate and starting to listen is drawn, one already in what was loaded is
  // not, whatever the browser's clock says.
  const since = React.useMemo(() => ({ revision: Number.isInteger(revision) && revision >= 0 ? revision : 0 }), [slate, revision])
  // has: the revision up to which this page has every saved edit; asked: what that was when it last asked; note: what the server last told it as it opened the slate.
  const told = React.useMemo(() => ({ has: since.revision, asked: since.revision, note: opening, all: false, newest: since.revision }), [since])
  const processed = React.useRef(new Set())
  // Runs are drawn one after another, in the order they were saved: a Mermaid import saves once and
  // sends its plans as several runs, and a later plan joins notes an earlier one made.
  const queue = React.useRef(Promise.resolve())

  // The server ends this when what the person may do here gets less: asked again, it answers by what they may do now.
  // A reader's page is sent them from where it opened the slate. When that does not count any more (its sharing changed, a day
  // went by) it opens the slate again; what is on the canvas stays, unless an edit was missed.
  React.useEffect(() => {
    const byLink = projectKey ? { projectKey } : {}
    const from = () => { told.asked = told.has; told.all = false; return { revision: told.asked } }
    return askWhileOpen((callbacks) =>
      Meteor.subscribe(CONSTANTS.publications.slateOperationRuns, slate.shareId, from(), { ...byLink, page, opening: told.note }, callbacks), {
      ready: () => { told.all = true; told.has = told.newest; onAnswered?.() },
      reopened: async ({ behind }) => {
        // (after a lost connection Meteor asks again in the words of the first time: what came since then is not missing)
        if (behind && told.asked === told.has) { onBehind?.(); return false }
        const now = await Meteor.callAsync(CONSTANTS.methods.slates.open, { shareId: slate.shareId, ...byLink, page }).catch(() => null)
        told.note = now?.opening ?? null
        return true
      },
    })
  }, [slate.shareId, since, projectKey])

  // A teammate's undo can take a note from this page that it did not take away, and one an agent took away here may be stored again.
  React.useEffect(() => {
    const engine = slate.v2 ?? slate
    engine.onDrew = () => { if (ask && onLacks && lacking(slate).length) import('../../api/client/keepNewer.mjs').then((keep) => keep.looksLacking(slate, ask, onLacks)).catch(() => {}) }
    return () => { engine.onDrew = null }
  }, [slate])

  // `back`: its run says that only notes that had been removed came back (a reader's page is told by that alone)
  const restore = React.useCallback(async (back = false) => {
    // (few pages ever need it: it is no part of what a slate loads first)
    const { drawRestored } = await import('../../api/client/drawRestored.mjs')
    let notKept = null
    const drawn = await drawRestored(slate, {
      reopen: (standsOn) => canvas.current.reopen(standsOn), exported: exportForSave, ownOn, drawing: (...what) => whileDrawn(slate, ...what), overtaken: () => overtakenOn(slate),
      drew: (one, ...what) => { overtakenDone(one); return drewRestored(one, ...what) }, tell: tellRoom,
      offer: (patch) => { notKept = patch }, mine: (all) => isOwnVersion(slate, all), stopped: () => takenDown(slate),
    })
    if (!drawn) return
    canvas.current.onRun?.(drawn.notes, drawn.removed, [], [])
    canvas.current.onRestored?.(notKept, isOwnVersion(slate, restoreOf((slate.v2 ?? slate).options?.collabBaseline)), Boolean(drawn.notesBack || back))
  }, [slate])
  // A save says the slate stands on a version this page does not have. Its run is on its way, as a rule: the page reads the
  // slate again where that does not come.
  React.useEffect(() => {
    let waits = null
    const stop = whenBehind(slate, (all) => {
      clearTimeout(waits)
      waits = setTimeout(() => {
        queue.current = queue.current.then(() => (overtakenOn(slate) || restoreOf((slate.v2 ?? slate).options?.collabBaseline) < all ? restore() : null))
          .catch((error) => console.warn('A restored version was not drawn.', error?.message ?? error)) // eslint-disable-line no-console
      }, 3000)
    })
    const putBack = setAsideWhenOvertaken(slate)
    return () => { stop(); putBack(); clearTimeout(waits) }
  }, [slate, restore])

  React.useEffect(() => {
    const edits = {
      // (`later`: of a run drawn before, what was held back of it)
      added(run) {
        if (processed.current.has(run._id)) return
        processed.current.add(run._id)
        told.newest = Math.max(told.newest, run.revision ?? 0)
        if (told.all) told.has = told.newest
        // A workshop edit reaches this canvas through creativeSlates.state, not here.
        if (!appliesToCanvas(run)) return
        const savedBefore = slate.savedExportAt
        if (isRestore(run)) restoreCame(slate, run.revision)
        queue.current = queue.current.then(async () => {
          // A run is saved on the server already: what it draws here is what the server holds, so it
          // joins this page's save base (slate-save-patch.mjs) and the page's next save does not send
          // it back as an edit of its own over someone's later change.
          // A run this page's person caused (a Keep, an import) is a step of theirs, which they can undo;
          // anyone else's (an agent's, another page's) is not, and no undo of theirs takes it away.
          // A comment bubble someone started is nobody's step here: it goes when its comments do.
          if (isRestore(run)) {
            const notesBack = runPlan(run)?.operations?.[0]?.notesBack === true
            if (!await isOwnRun(slate, run) && isOvertaken(slate, run.revision)) { told.version ||= !notesBack; return }
            // (more than notes came back where a version before it was not drawn by itself)
            const drawing = restore(notesBack && !told.version)
            told.version = false
            drawing.catch((error) => console.warn('A restored version was not drawn.', error?.message ?? error)) // eslint-disable-line no-console
            await waitForRun(drawing, { progress: () => canvasProgress(slate), stallMs: 10000 })
            slate.onRunDrawn?.()
            return
          }
          const bubble = bubbleOfPlan(runPlan(run))
          const own = !bubble && await isOwnRun(slate, run)
          // (drawn here already from the stored slate, for this came too late (standsHere.mjs): what its person did with it since stays, an Undo too)
          if (own && !run.later && ownRunsDrawn(slate).has(run.revision) && (await import('../../api/client/drawStored.mjs')).fetchedWith(runPlan(run))) return
          // (a font from after this page was opened: the plan kept without it)
          const plan = await knowsFonts(runPlan(run)) ? runPlan(run) : run.plan
          if (!plan.operations.length && !run.putBack) return
          // What somebody changes on this page stays theirs, also while this is drawn. Of what this edit changes too, that is
          // held back until the server has said which is the newer. (A page that only looks on draws every edit as it comes.)
          const keep = (slate.v2 ?? slate).isReadOnly?.() ? null : await import('../../api/client/keepNewer.mjs').catch(() => null)
          let shown = run.later ? run.later() : plan
          if (keep && ask && !bubble && !run.later) shown = await keep.holdBack({ slate, plan, own, ask, run, edits, queue }).catch(() => plan)
          // (an undo's own drawing is not its plan: it leaves out the same. What was held back comes later, as a plan)
          const putBack = run.putBack && !run.later ? keep?.lessHeld(slate, run.putBack, plan === shown && own) ?? run.putBack : null
          if (!shown && !putBack) return
          // The page as it is right before the drawing (not before those waits, which can take seconds: what the person
          // changed meanwhile is theirs to save), and of its settings only those the run's plan changes (an
          // infographic's record, a background), so a setting the person changes while it is drawn is still sent.
          const before = slate.saveBase ? notesAsText(slate) : null
          const keeping = keep && before && keep.folding(slate, plan)
          const touched = ownMeanwhile(slate), meanwhile = ownMeanwhile(slate)
          const settings = optionsOfPlan(plan)
          const settingsBefore = slate.saveBase && settings.size ? exportForSave(slate).options || {} : null
          let drawing
          slate.noteGone?.by(run.agent?.name ?? null) // (whose deletion it is, for somebody who is writing in that note)
          try {
            // The preview of what this run keeps goes in the same task, right before it is drawn (a plan the engine refuses
            // leaves it up): never on the list beside the kept notes, and never a moment with neither (conversation-preview.mjs takeDownPreviewsOf).
            takeDownGhostsOf(slate.v2 ?? slate, runPlan(run))
            const previewGoes = own ? () => takeDownPreviewsOf(slate.v2 ?? slate, runPlan(run)) : null
            // What an undo put back is drawn as it was stored, in place of its plan.
            if (putBack) previewGoes?.()
            if (putBack) drawing = drawPutBack({ slate, putBack, as: own ? 'own' : 'others' })
            else drawing = bubble ? drawBubble(slate, bubble) : executeSlateOperations({
              as: own ? 'own' : 'others',
              slate,
              plan: shown,
              userMessage: run.userMessage || '',
              // A saved run's plan is already carried out: ids it names that
              // this canvas already holds were made by that run.
              replay: true,
              // Every canvas only draws it: none saves what the server already holds (that raised
              // the slate's revision behind the agent) or passes it on to the room, since every
              // open canvas that may read the slate draws runs itself.
              send: false,
              onDraw: previewGoes,
            })
          } catch (error) {
            drawing = Promise.reject(error)
          }
          // Refused by this page's engine, or not all of it drawn: the same plan would be again, and it is saved. So the slate is read
          // as it is stored, and what this page lacks of it is drawn in its place (drawStored.mjs), for whoever has it open.
          let reading = false
          drawing = drawing.then(async () => {
            await (slate.v2 ?? slate).whenBuilt?.()
            // (a note its person took away meanwhile is not left out)
            return !touched().length && !bubble && !putBack && leftOut(slate, shown) ? new Error('A note of a saved edit was not drawn.') : null
          }, (error) => { touched(); return error }).then(async (error) => {
            if (!error || !canvas.current.reopen) { if (error) throw error; return }
            console.warn('A saved edit could not be drawn here, so the slate is read as it is stored.', error?.message ?? error) // eslint-disable-line no-console
            const from = Date.now()
            reading = true
            try {
              const { drawStored, madeBy, isHere } = await import('../../api/client/drawStored.mjs')
              const stored = await drawStored(slate, { read: async () => (await canvas.current.reopen())?.slateBase ?? null, exported: exportForSave, plan: runPlan(run), as: own ? 'own' : 'others' })
              if (takenDown(slate)) return // (closed, or made anew from the stored slate, meanwhile)
              const made = madeBy(runPlan(run)), here = isHere(slate, made)
              // (numbers alone, for the server's own count: server/metrics/connection-metrics.mjs)
              Meteor.callAsync(CONSTANTS.methods.connection.report, { landing: { how: 'refused', end: stored ? 'drawn' : 'failed', waitedMs: Date.now() - from, notes: made.length, here } }).catch(() => {})
              if (!stored) { onBehind?.(); throw error }
            } finally { reading = false }
          })
          drawing.catch((error) => {
            // eslint-disable-next-line no-console
            console.error('Unable to apply external slate operations', error)
          })
          // The next run waits while this one keeps drawing (it may join notes this one makes);
          // only a run that has stopped changing the canvas for 10 seconds is let go.
          const outcome = await waitForRun(drawing, { progress: () => (reading ? Date.now() : canvasProgress(slate)), stallMs: 10000 })
          if (outcome === 'stalled') {
            // eslint-disable-next-line no-console
            console.warn('A replayed slate operation run stopped drawing; drawing the next one.')
          }
          slate.noteGone?.by(null)
          const mine = meanwhile()
          slate.onRunDrawn?.() // 3D reads the slate again (SolidStage)
          if (before && slate.saveBase) {
            const after = exportForSave(slate).nodes || []
            // (`lines`: a save answered while the run waited to be drawn may have put the page's lines over the run's: they go
            // again. A comment bubble is one note: whatever else differs by now is its person's own.)
            const { drawn, were, added, removed, placed } = foldRun(slate.saveBase, { plan, before, after, mine, fold: keeping, lines: slate.savedExportAt === savedBefore, only: bubble?.id })
            const reworded = !own ? [] : drawn.flatMap(({ options: { id, text: now } }) => {
              const was = were.has(id) ? were.get(id).options.text : now
              return typeof now === 'string' && was !== now ? [{ id, was, now }] : []
            })
            onRun?.(added.filter((one) => slate.saveBase.notes.has(one)), removed, reworded, placed)
          }
          if (settingsBefore && slate.saveBase) {
            const now = exportForSave(slate).options || {}
            const fold = () => foldOptionsIntoBase(slate.saveBase, settingsBefore, now, settings)
            fold()
            keep?.foldAgain(slate, fold, settings)
          }
          // All of it is on this page: a Keep on another page asks nothing more of this one (keptElsewhere.mjs).
          if (plan === runPlan(run) && outcome === 'finished') runDrawn(slate, run.revision, own)
        })
      },
    }
    const observer = SlateOperationRuns.find(runsSince(slate.shareId, since), { sort: { revision: 1, createdAt: 1 } }).observe(edits)
    return () => { edits.ended = true; observer.stop() }
  }, [slate, since, restore])

  return null
}
