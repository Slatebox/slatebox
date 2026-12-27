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
import { appliesToCanvas, askWhileOpen, runPlan, runsSince } from '../../api/common/slate-operation-runs.mjs'
import { exportForSave } from '../../api/client/saveSlateLite'
import { foldIntoBase, foldOptionsIntoBase, optionsOfPlan, removedByRun } from '../../api/common/slate-save-patch.mjs'
import { isOwnRun } from '../../api/client/ownRuns.mjs'
import { runDrawn } from '../../api/client/keptElsewhere.mjs'

// The notes as this page has them, by id, as text: to see what a run it drew changed.
function notesAsText(slate) {
  try {
    return new Map((exportForSave(slate).nodes || []).map((note) => [note?.options?.id, JSON.stringify(note)]))
  } catch {
    return null
  }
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
// away, and, for a run of this page's own person, the notes it reworded ({ id, was, now }).
export default function SlateOperationListener({ slate, revision = 0, projectKey = null, page = null, opening = null, onBehind = null, onAnswered = null, onRun = null }) {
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

  React.useEffect(() => {
    const observer = SlateOperationRuns.find(runsSince(slate.shareId, since), { sort: { revision: 1, createdAt: 1 } }).observe({
      added(run) {
        if (processed.current.has(run._id)) return
        processed.current.add(run._id)
        told.newest = Math.max(told.newest, run.revision ?? 0)
        if (told.all) told.has = told.newest
        // A workshop edit reaches this canvas through creativeSlates.state, not here.
        if (!appliesToCanvas(run)) return
        queue.current = queue.current.then(async () => {
          // A run is saved on the server already: what it draws here is what the server holds, so it
          // joins this page's save base (slate-save-patch.mjs) and the page's next save does not send
          // it back as an edit of its own over someone's later change.
          // A run this page's person caused (a Keep, an import) is a step of theirs, which they can undo;
          // anyone else's (an agent's, another page's) is not, and no undo of theirs takes it away.
          // A comment bubble someone started is nobody's step here: it goes when its comments do.
          const bubble = bubbleOfPlan(runPlan(run))
          const own = !bubble && await isOwnRun(slate, run)
          // (a font from after this page was opened: the plan kept without it)
          const plan = await knowsFonts(runPlan(run)) ? runPlan(run) : run.plan
          if (!plan.operations.length && !run.putBack) return
          // The page as it is right before the drawing (not before those waits, which can take seconds: what the person
          // changed meanwhile is theirs to save), and of its settings only those the run's plan changes (an
          // infographic's record, a background), so a setting the person changes while it is drawn is still sent.
          const before = slate.saveBase ? notesAsText(slate) : null
          const settings = optionsOfPlan(plan)
          const settingsBefore = slate.saveBase && settings.size ? exportForSave(slate).options || {} : null
          let drawing
          try {
            // What an undo put back is drawn as it was stored, in place of its plan.
            if (run.putBack) drawing = drawPutBack({ slate, putBack: run.putBack, as: own ? 'own' : 'others' })
            else drawing = bubble ? drawBubble(slate, bubble) : executeSlateOperations({
              as: own ? 'own' : 'others',
              slate,
              plan,
              userMessage: run.userMessage || '',
              // A saved run's plan is already carried out: ids it names that
              // this canvas already holds were made by that run.
              replay: true,
              // Every canvas only draws it: none saves what the server already holds (that raised
              // the slate's revision behind the agent) or passes it on to the room, since every
              // open canvas that may read the slate draws runs itself.
              send: false,
            })
          } catch (error) {
            drawing = Promise.reject(error)
          }
          drawing.catch((error) => {
            // eslint-disable-next-line no-console
            console.error('Unable to apply external slate operations', error)
          })
          // The next run waits while this one keeps drawing (it may join notes this one makes);
          // only a run that has stopped changing the canvas for 10 seconds is let go.
          const outcome = await waitForRun(drawing, { progress: () => canvasProgress(slate), stallMs: 10000 })
          if (outcome === 'stalled') {
            // eslint-disable-next-line no-console
            console.warn('A replayed slate operation run stopped drawing; drawing the next one.')
          }
          slate.onRunDrawn?.() // 3D reads the slate again (SolidStage)
          if (before && slate.saveBase) {
            const after = exportForSave(slate).nodes || []
            const removed = removedByRun(plan, [...before.values()].map((note) => JSON.parse(note)), after)
            const drawn = after.filter((note) => before.get(note?.options?.id) !== JSON.stringify(note))
            const added = drawn.map((note) => note?.options?.id).filter((one) => one && !slate.saveBase.notes.has(one))
            foldIntoBase(slate.saveBase, drawn, removed)
            const reworded = !own ? [] : drawn.flatMap(({ options: { id, text: now } }) => {
              const was = before.has(id) ? JSON.parse(before.get(id)).options.text : now
              return typeof now === 'string' && was !== now ? [{ id, was, now }] : []
            })
            onRun?.(added, removed, reworded)
          }
          if (settingsBefore && slate.saveBase) foldOptionsIntoBase(slate.saveBase, settingsBefore, exportForSave(slate).options || {}, settings)
          // All of it is on this page: a Keep on another page asks nothing more of this one (keptElsewhere.mjs).
          if (plan === runPlan(run) && outcome === 'finished') runDrawn(slate, run.revision)
        })
      },
    })
    return () => observer.stop()
  }, [slate, since])

  return null
}
