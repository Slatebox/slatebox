/* eslint-disable default-case */
/* eslint-disable no-underscore-dangle */
/* eslint-disable no-await-in-loop */
/* eslint-disable no-restricted-syntax */
import React from 'react'
import { Meteor } from 'meteor/meteor'
import { useAtom, useSetAtom, useAtomValue, useStore } from 'jotai'
import { useTracker } from 'meteor/react-meteor-data'
import { dailyCall } from '../huddle/daily-call.mjs'
import { Slatebox } from 'slateboxjs'
import {
  createSlateWithAIContent,
  globalMessage,
  allowance,
  isCanvasAICustomActionsOpen,
  huddleEnabled,
  currentSlateAudioUrl,
  currentSlateName,
  outstandingAIRequests,
  slateDrawing,
} from '../../jotai/atoms'
import { createAIConversationNode } from '../../../api/common/ai'
import executeSlateOperations from '../../../api/client/executeSlateOperations'

import { AIContent } from '../../../api/common/models'
import CONSTANTS from '../../../api/common/constants'
import { allFitted } from '../../../api/common/drawn-size.mjs'
import { summarizeSlate } from 'slateboxjs/operations'
import { finishedView } from '../../../api/common/finished-view.mjs'
import { onceEach } from '../../../api/common/once-each.mjs'
import { pictureCreditOperations } from '../../../api/common/picture-credit-note.mjs'
import { drawnNotes } from '../../../api/common/drawn-layout.mjs'
import { drawingNamesSlate } from '../../../api/common/first-note-words.mjs'
import { watchView } from '../../common/view-moves.mjs'
import { takeFirstNoteBack } from './first-note'

const boxesOf = (slate) => (slate?.nodes?.allNodes ?? []).map((n) => {
  const o = n?.v2?.options ?? n?.options ?? {}
  return { id: o.id, x: o.x ?? o.xPos, y: o.y ?? o.yPos, width: o.width, height: o.height, fontSize: o.fontSize, text: o.text, fitted: n?.v2?._fitted }
})

// The finished drawing: whole where its words can be read, else its beginning (finished-view.mjs).
function showFinished(slate) {
  const engine = slate?.v2
  const canvas = engine?.element?.getBoundingClientRect?.()
  const view = canvas && engine.canvas?.viewbox ? finishedView({
    canvas,
    notes: boxesOf(slate),
    children: summarizeSlate(slate).connections.map((line) => line.to),
  }) : null
  if (view) engine.canvas.viewbox(view.x, view.y, view.width, view.height)
  else slate.controller.scaleToFitAndCenter()
}

export default function AIContentListener({
  slate,
  collaboratorInstanceId = null,
  aiContext = null,
  onAIContextChange = null,
}) {
  const [atomAIContext, setAtomAIContext] = useAtom(createSlateWithAIContent)
  const currentAIContext = aiContext?.aid ? aiContext : atomAIContext
  const setCurrentAIContext = React.useCallback(
    (nextContext) => {
      setAtomAIContext(nextContext)
      onAIContextChange?.(nextContext)
    },
    [onAIContextChange, setAtomAIContext]
  )
  const setHuddleEnabled = useSetAtom(huddleEnabled)
  const { templates } = useAtomValue(isCanvasAICustomActionsOpen)
  const setSlateAudioURL = useSetAtom(currentSlateAudioUrl)
  // console.log('ailistener context', currentAIContext)
  const setAllowance = useSetAtom(allowance)
  const [message, setGlobalMessage] = useAtom(globalMessage)
  const setOutstandingAIRequests = useSetAtom(outstandingAIRequests)
  const setSlateName = useSetAtom(currentSlateName)
  const store = useStore()

  // Whether the person moved the view while notes arrive: the finished drawing then leaves it alone.
  const views = React.useRef(null)
  React.useEffect(() => {
    const engine = slate?.v2
    if (!engine?.canvas?.viewbox) return undefined
    const watch = watchView({ view: () => engine.canvas.viewbox(), size: () => engine.element?.getBoundingClientRect?.(), target: document })
    views.current = watch
    return () => { watch.stop(); views.current = null }
  }, [slate])

  // pin the slate to a ref so it is available in the observe below
  // const slateRef = React.useRef(slate)

  const drawn = React.useRef(null)
  drawn.current ??= drawnNotes()

  let layoutSettled = null
  async function runLayout(useQuandrants, isComplete, type) {
    // The engine's own layouts, the ones an agent's arrange_nodes uses: a
    // generated slate is a connected tree, so it is laid out as one; a slate
    // whose layout is off only has its overlaps removed. The live applier
    // saves the move and sends it to everyone on the slate. What stays where
    // it is: drawn-layout.mjs.
    const layout = slate?.options?.layoutType?.val === 'none' ? 'tidy' : 'tree'
    try {
      await allFitted()
      const notes = boxesOf(slate)
      const operations = drawn.current.operations(currentAIContext, notes, layout, summarizeSlate(slate).connections)
      // (a plan holds at most 50 operations)
      for (let i = 0; i < operations.length; i += 50) {
        await executeSlateOperations({
          slate,
          plan: {
            message: 'Laid out the slate.',
            operations: operations.slice(i, i + 50),
          },
          // The layout is one undo step.
          as: 'own',
        })
      }
      drawn.current.settled(notes, boxesOf(slate))
      // (a slate nobody has named is called what is drawn on it; Canvas.jsx sends and keeps the name)
      const name = drawingNamesSlate(slate?.options?.name, currentAIContext?.isConversation?.intentionInitialData)
      if (name) setSlateName(name)
      // who made its pictures, where a license asks for the name
      const credits = pictureCreditOperations(slate?.nodes?.allNodes ?? [])
      if (credits.length) await executeSlateOperations({ slate, plan: { message: 'Named who made the pictures.', operations: credits }, as: 'own' })
      clearTimeout(window.fitAIContentLayout)
      window.fitAIContentLayout = setTimeout(() => {
        if (views.current?.moved()) return
        if (views.current) views.current.show(() => showFinished(slate))
        else showFinished(slate)
      }, 600)
    } catch (error) {
      // eslint-disable-next-line no-console
      console.warn('Unable to lay out the AI slate', error.message)
    }

    if (currentAIContext?.isConversation) {
      // update asOfDAte
      const lastUpdate = Date.now()
      slate.collab.exe({
        type: 'onSlateAISet',
        data: {
          asOfDate: lastUpdate,
        },
      })

      setCurrentAIContext({
        ...currentAIContext,
        asOfDate: lastUpdate,
      })

      // slate?.controller.scaleToFitAndCenter()
    }
    if (isComplete) {
      clearTimeout(layoutSettled)
      layoutSettled = setTimeout(async () => {
        await AIContent.insertAsync({
          _id: `${currentAIContext?.aid}_layout_settled`,
          type,
          aid: currentAIContext?.aid,
          slateShareId: slate.shareId,
          layoutSettled: true,
        })
      }, 5000)
    }
  }

  async function redoLayout(useQuandrants, isImmediate, isComplete, type) {
    clearTimeout(window.resizeAILayout)
    if (isImmediate) {
      runLayout(useQuandrants, isComplete, type)
    } else {
      window.resizeAILayout = setTimeout(async () => {
        runLayout(useQuandrants, isComplete, type)
      }, 1500)
    }
  }

  useTracker(() => {
    Meteor.subscribe(
      CONSTANTS.publications.aiContent,
      currentAIContext?.aid,
      currentAIContext?.isConversation
    )
  }, [currentAIContext?.aid])

  // hook for listening to AIContent
  useTracker(() => {
    const aiListener = AIContent.find({
      created: { $gte: currentAIContext.asOfDate },
    }).observe({
      added: onceEach(async (doc) => {
        setOutstandingAIRequests(false)
        // console.log('got ai doc ', doc)
        switch (doc.role) {
          case CONSTANTS.ai.role.coordinator: {
            if (doc.state === CONSTANTS.ai.state.pending) {
              // console.log('pending found', doc)
              switch (doc.type) {
                case CONSTANTS.ai.types.template:
                default: {
                  const projectNode = slate?.nodes?.allNodes.find((n) =>
                    n.options.text.match(/project name/gi)
                  )
                  // console.log('got projectNode', projectNode)
                  if (projectNode) {
                    // set the project name
                    slate?.collab.exe({
                      type: 'onSlateNameChanged',
                      data: { name: `${doc.userPrompt.substring(0, 100)}...` },
                    })
                    const textPkg = {
                      type: 'onNodeTextChanged',
                      data: {
                        id: projectNode.options.id,
                        instanceId: 'ai_system',
                        text: doc.userPrompt,
                        fontColor: '#000',
                      },
                    }
                    // console.log('sending project name', textPkg)
                    slate?.collab.exe(textPkg)
                  }
                  break
                }
              }
            } else if (doc.state === CONSTANTS.ai.state.complete) {
              setCurrentAIContext({ ...currentAIContext, aid: null })
              aiListener.stop()
              setAllowance(await Meteor.callAsync(CONSTANTS.methods.meter.summary).catch(() => null))

              // console.log('final layout')
            } else if (doc.state === CONSTANTS.ai.state.failed) {
              setCurrentAIContext({ ...currentAIContext, aid: null })
              aiListener.stop()
              setGlobalMessage({
                visible: true,
                text: `I'm sorry! The AI Unicorn has done all it can on this one.`,
                severity: 'error',
                autoHide: 60000,
              })
            }
            if (doc.type === CONSTANTS.ai.types.scratch) {
              redoLayout(false, false, true, doc.type)
            }
            break
          }
          // (The first AI flow's idea plans, stickies and scratch nodes are gone: the server writes no such rows any more,
          // and common/ai.js no longer has the functions that drew them.)
          case CONSTANTS.ai.role.node:
          default: {
            switch (doc.type) {
              case CONSTANTS.ai.types.conversation: {
                //
                const drawing = store.get(slateDrawing)
                if (doc.abort && drawing?.aid && drawing.aid === doc.aid) {
                  // Nothing was drawn: the card (or the runner) says so, with the words kept and Try again. A call going
                  // on beside it is left alone.
                  setCurrentAIContext(null)
                  const ended = { ...drawing, state: 'nothing', text: doc.text, answered: doc.answered === true, ...(doc.refusal && { refusal: doc.refusal }) }
                  store.set(slateDrawing, ended)
                  await takeFirstNoteBack(ended, slate)
                } else if (doc.abort && currentAIContext?.isConversation) {
                  // a later turn that came to nothing: the slate's chat has said it
                } else if (doc.abort) {
                  // need to shut down the AI context
                  // and the microphone if it is on
                  if (
                    currentAIContext?.isConversation ||
                    Object.keys(currentAIContext ?? {}).filter((k) => k != null)
                      .length <= 1
                  ) {
                    setCurrentAIContext(null)
                  }

                  // stop transcription (if it is running)
                  dailyCall()?.stopTranscription()

                  // always disable the huddle
                  setHuddleEnabled(false)

                  setSlateAudioURL(null)
                } else if (doc.deleted && doc.nodeId) {
                  // let's set the node's opacity and give the user heads up that this
                  // is going to be going away
                  const delPkg = {
                    type: 'onNodeDeleted',
                    data: {
                      id: doc.nodeId,
                    },
                  }
                  slate.collab.exe(delPkg)

                  // actually delete the aicontent now
                  await Meteor.callAsync(
                    CONSTANTS.methods.openai.deleteAIContent,
                    doc
                  )
                  redoLayout()
                } else if (doc.nodeId && doc.description?.trim() !== '') {
                  store.set(slateDrawing, null)
                  views.current?.note()
                  doc.id = doc.nodeId
                  delete doc.nodeId
                  const nodeToCreate = drawn.current.add(doc, currentAIContext)
                  const needs = await createAIConversationNode(
                    nodeToCreate,
                    currentAIContext,
                    slate,
                    Slatebox.utils.whiteOrBlack(
                      slate?.options.containerStyle.backgroundColor
                    ),
                    doc.mainNodeId,
                    doc.isParent ?? false,
                    templates,
                    collaboratorInstanceId
                  )
                  drawn.current.needs(doc.id, needs)
                  if (
                    !currentAIContext.isConversation?.intentionInitialData
                      ?.isAdhoc
                  ) {
                    redoLayout()
                  }
                }
                break
              }
            }
          }
        }
      }),
    })
  }, [slate, currentAIContext.asOfDate])

  return null
}
