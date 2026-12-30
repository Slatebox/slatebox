/* eslint-disable no-underscore-dangle */
import React, { useEffect } from 'react'
import { Meteor } from 'meteor/meteor'
import { useAtom, useAtomValue, useSetAtom } from 'jotai'
import Snackbar from '@mui/material/Snackbar'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import { usePayAction } from '../PayNotice'
import { asksPerson, drawingWayOn } from './drawing.mjs'
import { takeFirstNoteBack } from './first-note'
import SlateAudioPlayer from '../SlateAudioPlayer'
import CONSTANTS from '../../../api/common/constants'
import initAIConversation from '../../../api/common/initAIConversation'
import { arrivingWords, firstWordsRefused, hasNotes } from '../../../api/common/arriving-words.mjs'
import { claimPrompt } from '../../common/promptLatch'
import executeSlateOperations from '../../../api/client/executeSlateOperations'
import { summarizeSlate as summarizeSlateForAI } from 'slateboxjs/operations'
import {
  createSlateWithAIContent,
  currentSlateAudioUrl,
  outstandingAIRequests,
  slateDrawing,
  slateDrawingOnCard,
  currentUploadedFiles,
  initialPrompt,
  slateBackgroundColorAtom,
} from '../../jotai/atoms'

// Runs the AI a person brought to this slate: the prompt they arrived with (`?prompt=`, the
// get-started page, /ai/...), its welcome turn, the plan the server answers with, and the voice
// the AI speaks in. It draws no window: the slate's one AI surface is the "Ask Slatebox" panel,
// and the work shows on the canvas. Its progress is announced to screen readers here.
// Longer than every try of the server's together: past it, nothing is coming.
const DRAWING_LIMIT_MS = 4 * 60 * 1000

export default function SlateAIRunner({
  slate,
  possibleInitialPrompt,
  onInitialPromptConsumed,
  onAIContextReady,
}) {
  const [currentAIContext, setAIContext] = useAtom(createSlateWithAIContent)
  const [initialPromptValue, setInitialPromptValue] = useAtom(initialPrompt)
  const [areAIRequestsOutstanding, setOutstandingAIRequests] = useAtom(
    outstandingAIRequests
  )
  const latestAudioUrl = useAtomValue(currentSlateAudioUrl)
  const [uploadedFiles, setUploadedFiles] = useAtom(currentUploadedFiles)
  const setSlateBackgroundColor = useSetAtom(slateBackgroundColorAtom)
  const [drawing, setDrawing] = useAtom(slateDrawing)
  const saidOnCard = useAtomValue(slateDrawingOnCard)
  const [notRun, setNotRun] = React.useState('')
  const payAction = usePayAction()
  const [requestStatus, setRequestStatus] = React.useState(null)

  // Nothing was drawn: said where the drawing would be, the words kept, with a way to ask again (or the meter's own way on).
  // The note its kind began with (firstNote) goes again.
  const saidNothing = (words, text, { retry, refusal, firstNote } = {}) => {
    setOutstandingAIRequests(false)
    setRequestStatus(null)
    takeFirstNoteBack({ firstNote }, slate)
    setDrawing({ shareId: slate.shareId, state: 'nothing', words, text, retry, ...(refusal && { refusal }) })
  }

  // Try again after a drawing that never came: one that still comes then belongs to a try that was given up.
  const tries = React.useRef(0)

  const handleWelcome = async (resp, userMessage = '', begun = {}) => {
    const mine = tries.current
    if (resp?.operationPlan) {
      try {
        setRequestStatus('Applying those changes…')
        // The whole plan is one step this person can undo.
        await executeSlateOperations({
          slate,
          plan: resp.operationPlan,
          userMessage,
          as: 'own',
        })
        await Meteor.callAsync(CONSTANTS.methods.openai.operationCompleted, {
          shareId: slate.shareId,
          operationRequestId: resp.operationRequestId,
        })
      } catch (operationError) {
        try {
          await Meteor.callAsync(CONSTANTS.methods.openai.operationCompleted, {
            shareId: slate.shareId,
            operationRequestId: resp.operationRequestId,
            status: 'error',
          })
        } catch (completionError) {
          // eslint-disable-next-line no-console
          console.error(
            'Failed to record Slatebox AI operation error',
            completionError
          )
        }
        throw operationError
      } finally {
        setOutstandingAIRequests(false)
        setRequestStatus(null)
      }
      return
    }
    if (resp?.intention) {
      begun.overNotes = hasNotes(slate)
      let templateLoaded = true
      let templateLoadError = null
      // (never over notes: some can be there since the words were sent)
      if (resp.slateTemplateId && !hasNotes(slate)) {
        // Await the template load: the kickoff below reads
        // slate.options.basedOnTemplate + the category set to build the
        // populate prompt. Unloaded = contentless kick (or clean abort after
        // iter 11); either way the template journey never had content.
        try {
          await loadTemplateIntoSlate(resp.slateTemplateId)
        } catch (loadErr) {
          // eslint-disable-next-line no-console
          console.error('[templateLoadFail]', resp.slateTemplateId, loadErr)
          templateLoaded = false
          templateLoadError =
            loadErr?.message || `${loadErr}` || 'unknown load error'
        }
      }

      const result = (resp.intentionItems ?? []).reduce((acc, item) => {
        acc[item.key] = item.value
        acc[`${item.key}_unchecked`] = item.value
        return acc
      }, {})
      // the agent named the kind of slate but left out what it is about: the person's own words say it
      for (const item of resp.intention.gather?.items ?? []) {
        if (item.required && !result[item.key]) result[item.key] = result[`${item.key}_unchecked`] = userMessage
      }
      result.titled = { asked: userMessage, title: resp.title }
      result.val = true
      result.dedicated = true
      result.instructions = resp.instructions
      result.technicalInstructions = resp.technicalInstructions
      result.baseColor = resp?.background?.baseColor || '#fff'
      result.template = resp.slateTemplateId // localAIContext.template

      if (resp.background && resp.applyBackground) {
        // apply the { baseColor, gradientLength, radialOrLinear } to the slate
        const { baseColor, gradientLength, radialOrLinear } = resp.background

        // build the pallette based on the colors
        const palette = await Meteor.callAsync(
          CONSTANTS.methods.colors.buildColorPalette,
          { type: 'shades', base: baseColor }
        )
        const payload = {
          color: baseColor,
          asGradient: true,
          gradientType: radialOrLinear,
          gradientColors: palette.slice(0, gradientLength),
          gradientStrategy: 'shades',
        }
        setSlateBackgroundColor(baseColor)
        slate?.collab.exe({
          type: 'onSlateBackgroundColorChanged',
          data: payload,
        })
      }

      setOutstandingAIRequests(true)
      const initResult = await initAIConversation({
        slate,
        intention: resp.intention,
        result: {
          ...result,
          intentionId: resp.intention._id,
        },
        aid: currentAIContext?.aid,
        uploadedFiles,
        opening: resp.opening,
        begun,
        // One-line transport probe: if a template journey aborts, this line
        // in the abort text says whether the template id survived the server
        // round-trip and whether the client load threw (and why).
        probe: `tpl=${resp.slateTemplateId || 'none'} loadOk=${templateLoaded}${templateLoadError ? ` err=${templateLoadError}` : ''}`,
      })
      if (mine !== tries.current) return
      if (initResult?.abort) {
        // No conversation could start (e.g. template content missing, or the meter refused it).
        // Tell the user instead of spinning forever on a contentless request; a refusal by the
        // meter offers its way on (Get Pro, top up) and asks again after.
        const text = initResult.abortMessage ||
            'Slatebox could not start this request. Try again from Ask Slatebox.'
        saidNothing(userMessage, text, { retry: () => drawAgain(resp, userMessage), refusal: initResult.refusal, firstNote: begun.firstNote })
        return
      }
      const { entireAIContext } = initResult
      // outstanding requqests will be set to false in AIContentListener.jsx
      setAIContext(entireAIContext)
      onAIContextReady?.(entireAIContext)
      setDrawing({ shareId: slate.shareId, state: 'drawing', words: userMessage, aid: entireAIContext?.aid, firstNote: initResult.firstNote, ask, retry: () => drawAgain(resp, userMessage) })
    } else if (resp.slateTemplateId && !hasNotes(slate)) {
      // the user wants to see the template but maybe not use it yet...
      try {
        await loadTemplateIntoSlate(resp.slateTemplateId)
      } catch (loadErr) {
        // eslint-disable-next-line no-console
        console.error('[templateLoadFail]', resp.slateTemplateId, loadErr)
      }
      setOutstandingAIRequests(false)
      setRequestStatus(null)
      setDrawing(null)
    } else {
      // Plain conversation replies are already persisted by the server.
      setOutstandingAIRequests(false)
      setRequestStatus(null)
      setDrawing(null)
    }
  }

  // The call that chose the kind of slate belongs to the first drawing alone: with that one it is paid, or goes back.
  const drawAgain = (resp, words) => draw({ ...resp, opening: undefined }, words)

  // What the agent chose to make, drawn; a fault on the way is said, never left as a slate that stays empty.
  async function draw(resp, words) {
    const mine = tries.current
    setDrawing({ shareId: slate.shareId, state: 'drawing', words, retry: () => drawAgain(resp, words) })
    const begun = {}
    try {
      await handleWelcome(resp, words, begun)
    } catch (fault) {
      // eslint-disable-next-line no-console
      console.error('The drawing could not be started', fault)
      if (mine !== tries.current) return
      saidNothing(words, 'Slatebox could not start this drawing.', { retry: () => drawAgain(resp, words), firstNote: begun.firstNote })
    }
  }

  // A drawing whose end never came (the server restarted, the connection was lost) is said too. Only said: the page goes on
  // listening, so a drawing that is only late is still drawn, and its first note takes the card away (AIContentListener.jsx).
  // Trying again lets go of it: only one of the two is drawn.
  useEffect(() => {
    if (drawing?.state !== 'drawing' || drawing.shareId !== slate?.shareId) return undefined
    const late = setTimeout(() => {
      setOutstandingAIRequests(false)
      setRequestStatus(null)
      setDrawing({ ...drawing, state: 'nothing', text: 'No drawing has arrived.', retry: () => {
        tries.current += 1
        setAIContext(null)
        onAIContextReady?.(null)
        takeFirstNoteBack(drawing, slate)
        drawing.retry()
      } })
    }, DRAWING_LIMIT_MS)
    return () => clearTimeout(late)
  }, [drawing, slate])

  useEffect(() => {
    if (!areAIRequestsOutstanding) setRequestStatus(null)
  }, [areAIRequestsOutstanding])

  const loadTemplateIntoSlate = async (templateId) => {
    // need to replace the existing slate with the template
    const getSlate = await Meteor.callAsync(CONSTANTS.methods.slates.open, {
      shareId: templateId,
    })
    if (!getSlate || !getSlate.slateBase) {
      // slates.open legitimately returns null when the guest has no access
      // path to the template; without this guard the kickoff died with an
      // opaque TypeError and the user saw nothing.
      throw new Error(`template fetch returned no slateBase for ${templateId}`)
    }
    // getSlate.slateBase.isEmbedded = isEmbedded
    getSlate.slateBase.options.id = slate.options.id
    getSlate.slateBase.options.shareId = slate.options.shareId
    getSlate.slateBase.options.createdViaIA = true
    getSlate.slateBase.options.isTemplate = false
    getSlate.slateBase.options.templateApproved = false
    getSlate.slateBase.options.basedOnTemplate = templateId
    getSlate.slateBase.options.templateName = getSlate.slateBase.options.name
    await slate.loadJSON(JSON.stringify(getSlate.slateBase))
  }

  useEffect(() => {
    async function initWelcome() {
      // No engine slate yet: nothing to run against. (Historically this
      // threw on null slate and the effect died; the real chain only fired
      // once slate existed.)
      if (!slate) return
      setUploadedFiles(
        slate?.options?.ai?.isConversation?.uploadedDocs ??
          slate?.options?.uploadedFiles ??
          []
      )
      // 'Empty ai' ({}) is the default shape on fresh canvas docs and is
      // TRUTHY — it must not read as "AI context already exists". Only skip
      // the initial prompt when a conversation context actually exists.
      // (v3 engine now mirrors loaded doc options onto the facade, which
      // exposed this guard to ai:{} and silently killed the wizard's
      // /canvas?prompt= auto-submit for every fresh canvas.)
      if (slate?.options?.ai?.isConversation) {
        return
      }
      // A slate that already had its welcome turn does not start again.
      if (slate.options.welcomeAid) return

      const { run: usePrompt, say } = arrivingWords({ slate, link: possibleInitialPrompt, kept: initialPromptValue })
      // Used once: the next slate opened in this tab never gets them.
      if (initialPromptValue) setInitialPromptValue(null)
      if (!usePrompt) {
        if (say) setNotRun(say)
        if (possibleInitialPrompt) onInitialPromptConsumed?.()
      }

      if (usePrompt) {
        // ONE prompt dispatch per canvas+prompt for the page lifetime.
        // This effect can execute more than once (mount timing around
        // slate init + prop churn + remounts): live run 3f04265bdf proved
        // two full welcome chains and two kickoffs raced one submit and one
        // shared slate. The latch is page-scoped and survives remounts.
        if (!claimPrompt(`${slate.shareId}|${usePrompt}`)) {
          console.log(
            'initWelcome: duplicate auto-submit suppressed (prompt already claimed)'
          )
          if (possibleInitialPrompt) {
            onInitialPromptConsumed?.()
          }
          return
        }
        if (possibleInitialPrompt) {
          onInitialPromptConsumed?.()
        }
        await ask(usePrompt)
      }
    }
    initWelcome()
  }, [slate])

  async function ask(words, again = false) {
    const mine = tries.current
    setOutstandingAIRequests(true)
    setRequestStatus('Understanding your request…')
    setDrawing({ shareId: slate.shareId, state: 'drawing', words, retry: () => ask(words) })

    let resp
    try {
      resp = await Meteor.callAsync(CONSTANTS.methods.openai.welcome, {
        templateId: slate.options.basedOnTemplate,
        shareId: slate.shareId,
        initialPrompt: words,
        currentSlate: summarizeSlateForAI(slate),
      })
      if (mine !== tries.current) return
      setOutstandingAIRequests(false)
      if (slate.shareId && resp.slateAid) {
        await Meteor.callAsync('slates.updateSettings', {
          shareId: slate.shareId,
          welcomeAid: resp.slateAid,
        })
      }
    } catch (refused) {
      if (mine !== tries.current) return
      // The slate is empty here: what went from it (the note of a drawing that came to nothing) is on its way to the server.
      if (refused?.error === firstWordsRefused[0] && !again && !hasNotes(slate)) {
        await new Promise((done) => { setTimeout(done, 2000) })
        if (mine === tries.current) await ask(words, true)
        return
      }
      // The welcome turn throws a refusal (its code, its words, the pay sheet's action): the slate's
      // chat already says it; here it is said once more with its way on (save your work, Pro, a balance).
      saidNothing(words, refused?.reason || 'Slatebox could not start this request.', {
        retry: () => ask(words),
        refusal: refused?.details?.pay ? { code: refused.error, pay: refused.details.pay } : undefined,
      })
      return
    }
    if (resp.drewNothing) {
      saidNothing(words, resp.drewNothing, { retry: () => ask(words) })
      return
    }
    await draw(resp, words)
  }

  useEffect(() => {
    async function updatedAttachedFiles() {
      // Only an editor's files are kept with the slate; the server answers no change with no write.
      // Opening a slate sends nothing: only a change of the attached files is saved.
      if (!slate?.shareId) return
      if (JSON.stringify(uploadedFiles) === JSON.stringify(slate.options?.uploadedFiles ?? [])) return
      await Meteor.callAsync('slates.updateSettings', {
        shareId: slate.shareId,
        uploadedFiles,
      }).catch(() => {})
    }
    updatedAttachedFiles()
  }, [slate, uploadedFiles])

  const undone = drawing?.state === 'nothing' && drawing.shareId === slate?.shareId
  // A question over notes (somebody wrote here meanwhile) is answered in Ask Slatebox, which has it: it draws beside them.
  const wayOn = !undone ? null : !asksPerson(drawing) ? drawingWayOn(drawing, payAction)
    : { label: 'Answer', run: () => { setDrawing(null); window.dispatchEvent(new Event('slatebox:open-canvas-conversation')) } }
  // The empty slate's card says it; the notice waits a moment for that card, so the two never show together.
  const [noCard, setNoCard] = React.useState(false)
  useEffect(() => {
    setNoCard(false)
    if (!undone || saidOnCard) return undefined
    const wait = setTimeout(() => setNoCard(true), 1200)
    return () => clearTimeout(wait)
  }, [undone, saidOnCard])

  return (
    <>
      {requestStatus && (
        <span role="status" aria-live="polite" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' }}>
          {requestStatus}
        </span>
      )}
      {/* An empty slate's own card says what the agent is doing and what came of it (SlateWelcome.jsx); over notes, here. */}
      <Snackbar open={undone && !saidOnCard && noCard} anchorOrigin={{ vertical: 'top', horizontal: 'center' }}>
        <Alert severity="warning" onClose={() => setDrawing(null)} action={wayOn ? (
          <>
            <Button color="inherit" size="small" onClick={wayOn.run}>{wayOn.label}</Button>
            <Button color="inherit" size="small" onClick={() => setDrawing(null)}>Close</Button>
          </>
        ) : undefined}>{drawing?.text}</Alert>
      </Snackbar>
      <Snackbar open={Boolean(notRun)} autoHideDuration={12000} onClose={() => setNotRun('')} anchorOrigin={{ vertical: 'top', horizontal: 'center' }}>
        <Alert severity="info" onClose={() => setNotRun('')}>{notRun}</Alert>
      </Snackbar>
      <SlateAudioPlayer src={latestAudioUrl} />
    </>
  )
}
