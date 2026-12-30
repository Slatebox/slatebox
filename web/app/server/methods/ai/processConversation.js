/* eslint-disable default-case */
/* eslint-disable no-inner-declarations */
/* eslint-disable no-underscore-dangle */
/* eslint-disable no-await-in-loop */
/* eslint-disable no-param-reassign */
/* eslint-disable no-restricted-syntax */
/* eslint-disable no-undef */
import { Meteor } from 'meteor/meteor'
import { Random } from 'meteor/random'
import omit from 'lodash.omit'
import get from 'lodash.get'
import utils from '../../../imports/api/common/utils'
import CONSTANTS from '../../../imports/api/common/constants'
import { AIContent, Messages } from '../../../imports/api/common/models'

import defaultShapes from '../../../imports/ui/components/node/defaultShapes'
import noteOutline from '../../../imports/ui/components/node/noteOutline.mjs'
import req from './req'
import { accountBringsPictures, articlePicturesFor, freePicturesOn, googleOrOwnPictureForNote, googlePicturesFirst, ownPictureForNote, ownPicturesOpen, pictureForNote, picturesOpen, searchYourselfWords } from '../images'
import { citeWithPicture } from '../../../imports/api/common/picture-credit.mjs'
import getNounPaths from './getNounPaths'
import { agentPicturesRefusal } from '../../classroom/outside-search-meteor.js'
import { UNASKED_CLASS_WORDS } from '../../classroom/outside-search.mjs'
import { getNormalizedAssistantContent } from './provider.mjs'
import { drewNothing, keepActionOpen, mayTryAgain, paidStamp, workSaved, workShown } from '../../metering/context.mjs'
import { checkThereWith } from '../../metering/open-charges.mjs'
import {
  asksBack,
  drawsSomething,
  firstDrawingAsk,
  holdsNothing,
  secondDrawingAsk,
  firstDrawingCheck,
  normalizeGenerationParentIds,
  MOST_PICTURES,
  withFewWords,
  offersPictures,
  withFewPictures,
  shouldAttachGenerationOrphansToMain,
  withoutPictures,
} from './generation-response.mjs'
import { briefNotes, withoutBriefNotes } from './brief-on-slate.mjs'
import { withoutSecondTitle } from './second-title.mjs'
import { holdsNote, markChanges, namesThing, PARTLY, picksWordsOrPicture, readLists, shapeOf, wordsNotPictures } from './note-lists.mjs'
import { outWords } from './abort-words.mjs'
import { NO_PICTURES_GUEST_WORDS, NO_PICTURES_WORDS, SKIPPED_PICTURE_WORDS, asksForPictures, lastWords, skippedPictureLog, skippedPictureNotes } from './skipped-pictures.mjs'

// What a drawing cost is open until something of it is saved (metering/open-charges.mjs). Its rows carry its request's name (paidStamp),
// so that it is known to be there when the server stops right after.
const savedWith = async (shareId, stamp) => Boolean(await AIContent.findOneAsync({ slateShareId: shareId, ...stamp }, { fields: { _id: 1 } })
  || await Messages.findOneAsync({ slateShareId: shareId, type: CONSTANTS.messageTypes.chat, ...stamp }, { fields: { _id: 1 } }))
checkThereWith('drawing', ({ by, what }) => savedWith(what.shareId, { paidBy: by }))
// (the short call that opened it: what its own drawing saved names it, and no later drawing does)
checkThereWith('opening', ({ by, what }) => savedWith(what.shareId, { openedBy: by }))

const pendingErrors = {}
let queuePostProcessing = null
// ends the hold a queued rerun keeps open when that rerun is replaced before it runs
let releaseQueuedRerun = () => {}
let currentlyProcessing = false
// how often an answer that breaks a kind's own rules is asked for again
const KIND_RETRIES = 2

const PART_OF_IT = 'Part of the agent’s answer could not be read, so something may be missing.'
// what one drawing has told the person so far
const outcomeOf = (aiOpts) => (aiOpts.outcome ??= {})

const UNUSABLE = 'The agent’s answer could not be used. Try again, or say it another way.'

// The end of a turn that came to nothing, said in the slate's chat and to the page that asked. It costs the person nothing,
// and the words say so where that is true (a day has its limit: nothing-made.mjs). Whatever shows the person the agent's own
// words is charged (answered: they are in the chat already), and so is what follows by itself on a turn that drew (skynet).
async function saidNothing(aiOpts, { text: why, refusal, skynet = false, answered = false }) {
  const free = skynet || answered ? '' : await drewNothing().catch((error) => { console.error('a turn that drew nothing could not be given back yet', error?.message); return '' })
  const text = free ? `${String(why ?? '').trim()} ${free}`.trim() : why
  outcomeOf(aiOpts).said = true
  if (!answered) await Messages.insertAsync({
    author: `Slatebox AI`,
    timestamp: new Date().valueOf(),
    slateShareId: aiOpts.shareId,
    userId: `ai`,
    text,
    type: CONSTANTS.messageTypes.chat,
    // a meter refusal handed to the pipeline: the person refused is offered the pay sheet's action
    ...(refusal && { refusal: { code: refusal.code, userId: aiOpts.userId } }),
  })
  await AIContent.insertAsync({
    _id: `${aiOpts.id}_${answered ? 'answered' : 'abort'}_${Random.id()}`,
    aid: aiOpts.id,
    userId: aiOpts.userId,
    orgId: aiOpts.orgId,
    created: Date.now(),
    abort: true,
    ...(answered && { answered: true, ...paidStamp() }),
    // the page that asked hears it too (its feed holds the agent's own rows): it says so where the drawing would be
    ...(!skynet && { aiDerived: true }),
    text,
    ...(refusal && { refusal: { code: refusal.code, userId: aiOpts.userId } }),
    type: CONSTANTS.ai.types.conversation,
    slateShareId: aiOpts.shareId,
    role: CONSTANTS.ai.role.node,
  })
}

// A turn that broke off on a fault of ours: unless some of it is on the slate already, that is nothing too.
async function brokeOff(aiOpts, since) {
  if (outcomeOf(aiOpts).said || await AIContent.findOneAsync({ aid: aiOpts.id, nodeId: { $exists: true }, created: { $gte: since } }, { fields: { _id: 1 } })) return
  await saidNothing(aiOpts, { text: 'Slatebox could not finish this drawing.' })
}

export default async function processConversation(aiOpts, skynet) {
  const since = Date.now()
  try {
    return await converse(aiOpts, skynet)
  } catch (fault) {
    if (!skynet) await brokeOff(aiOpts, since).catch((error) => console.error('a drawing that broke off could not be told', error?.message))
    throw fault // (openai.js logs it with its stack)
  }
}

// A person's own drawing: a few pictures from the open collections (images.js ownPicturesOpen).
const OWN = 'own'
const PICTURE_SIDE = 240

// How long a new slate's first drawing may take, a second try included.
const FIRST_DRAWING_MS = 3 * 60_000

async function converse(aiOpts, skynet) {
  // (shared by every copy of aiOpts made below: what the person was told is known where the pipeline breaks off)
  outcomeOf(aiOpts)
  const first = aiOpts.firstDrawing === true && !skynet
  let pictured = 0
  // each note's picture from the open collections, on its way
  const ownFound = new Map()
  // Google's pictures, with the free ones behind them: how many of those are left
  let spare = 0, sparesLeft = MOST_PICTURES
  const spareUsed = new Set()
  const useClaude = aiOpts?.provider
    ? aiOpts.provider === 'anthropic'
    : aiOpts?.engine?.includes('claude')

  async function createNode(pendingNode) {
    const nouns = []
    let plain = false
    if (aiOpts.defaultShapes) {
      const def = defaultShapes.find(
        (d) =>
          d.key ===
          aiOpts.defaultShapes[pendingNode.isCategory ? 'category' : 'note']
      )
      if (def) {
        nouns.push(noteOutline(def))
      }
    }
    // add an icon for category nodes
    if (namesThing(pendingNode.noun) && pendingNode.isCategory && aiOpts.defaultShapes) {
      const iconPath = await getNounPaths(
        [pendingNode.noun],
        1,
        pendingNode.boundToIconPack,
        aiOpts.shareId
      )
      if (iconPath.length) nouns.push(iconPath)
    }

    // add an icon for category nodes
    if (pendingNode.backgroundNoun) {
      const backgroundNounPath = await getNounPaths(
        [pendingNode.backgroundNoun],
        1,
        true,
        aiOpts.shareId
      )
      pendingNode.backgroundNoun = backgroundNounPath.length ? backgroundNounPath : undefined
    }

    // add the noun if given
    if (
      nouns.length === 0 &&
      pendingNode.noun &&
      !['rectangle', 'roundedrectangle', 'ellipse'].includes(
        pendingNode.noun
      ) &&
      !aiOpts.defaultShapes
    ) {
      const iconPath = await getNounPaths([pendingNode.noun], 1, true, aiOpts.shareId)
      // none was found, or none is looked for here: a note in its ordinary shape, never one with an empty outline
      if (iconPath.length) nouns.push(iconPath)
      else plain = true
    }

    // a student's note, and anybody's on a class slate, is made without a searched picture
    if (pictures === OWN || spare ? ownFound.has(pendingNode._id) : pictures && pendingNode.imageSearch && !(await agentPicturesRefusal({ userId: aiOpts.userId, shareId: aiOpts.shareId }))) {
      try {
        // Only a picture whose own words say what was asked for, copied into this server's store with its credit;
        // none is a note without a picture (never one that shows something else).
        const picture = ownFound.has(pendingNode._id) ? await ownFound.get(pendingNode._id) : await pictureForNote({ query: pendingNode.imageSearch, userId: aiOpts.userId })
        if (picture) {
          pendingNode.image = picture.url
          pictured += 1
          pendingNode.imageOrigWidth = picture.width
          pendingNode.imageOrigHeight = picture.height
          pendingNode.cite = citeWithPicture(null, picture.url, picture.credit) ?? undefined

          // (a kind that gives its notes no size leaves the page to measure their words: a picture needs one)
          pendingNode.width ||= PICTURE_SIDE
          pendingNode.height ||= PICTURE_SIDE
          // The smaller factor, so that neither side exceeds the allowed size; both sides scale together.
          const scaleFactor = Math.min(pendingNode.width / picture.width, pendingNode.height / picture.height)
          if (Number.isFinite(scaleFactor) && scaleFactor > 0) {
            pendingNode.width = Math.round(picture.width * scaleFactor)
            pendingNode.height = Math.round(picture.height * scaleFactor)
          }
        }
      } catch (err) {
        console.error('error searching for images', err)
      }
    }

    // console.log('got nouns', pendingNode.noun, nouns)

    // cleans up unneeded
    const cleanNode = Object.fromEntries(
      Object.entries(pendingNode).filter(([key, value]) => value !== undefined)
    )

    const node = {
      aid: aiOpts.id,
      userId: aiOpts.userId,
      orgId: aiOpts.orgId,
      created: Date.now(),
      type: CONSTANTS.ai.types.conversation,
      slateShareId: aiOpts.shareId,
      role: CONSTANTS.ai.role.node,
      ...cleanNode,
      defaultShaped: plain || !cleanNode.noun || !!aiOpts.defaultShapes,
      aiDerived: true,
      nouns,
      ...paidStamp(),
    }

    if (
      aiOpts.transparentConnections &&
      cleanNode.layoutStyle === 'slideDeck'
    ) {
      node.transparent = true
    }

    // console.log(
    //   'will create node',
    //   aiOpts.transparentConnections,
    //   pendingNode.layoutStyle,
    //   JSON.stringify(node, null, 2)
    // )

    try {
      // console.log('inserting node for ai content', node)
      await AIContent.upsertAsync({ _id: node._id }, omit(node, '_id'))
      workSaved()
      // await AIContent.insertAsync(node)
    } catch (err) {
      console.error(`Unable to insert aicontent: ${err}`)
      // await Messages.insertAsync({
      //   timestamp: new Date().valueOf(),
      //   userId: Meteor.userId(),
      //   aid: aiOpts.id,
      //   text: `Sorry, I'm having a little trouble - just keep chatting and I'll catch up!`,
      //   read: false,
      //   type: CONSTANTS.messageTypes.ai,
      // })
    }
  }

  const { prompts, system } = JSON.parse(JSON.stringify(aiOpts))

  // console.log(`AI: ${JSON.stringify(prompts[prompts.length - 1])}`)
  currentlyProcessing = true

  if (aiOpts.isNew) {
    // here we know the aiOpts.prompts with document types like the below have
    // already been sent to Claude and we just need to retain the structure of the
    // conversation but omit the actual base64 data. The initial data was sent as:
    // {
    //   type:  'document',
    //   source: {
    //     type: 'base64',
    //     media_type: 'application/pdf,
    //     data: base64.split(',')[1],
    //   },
    //   cache_control: { type: 'ephemeral' },
    // }
    // and now we need to iterate over the prompts and remove the data property
    // from any content that has a source type of base64

    // cache any base64 data in the aiOpts.prompts wherever cache_control is
    // ephemeral
    // aiOpts.prompts.forEach((p, i) => {
    //   if (p?.content) {
    //     p.content.forEach((c) => {
    //       if (c.source?.type === 'base64' && c.cache_control?.type === 'ephemeral') {
    //         documentCache[i] = c.source.data;
    //       }
    //     });
    //   }
    // });
    // const removedBase64Prompts = aiOpts.prompts.map((p) => {
    //   if (p?.content) {
    //     return {
    //       ...p,
    //       content: p.content.map((c) => {
    //         if (c.source?.type === 'base64') {
    //           // Keep the source structure but omit the data property
    //           return {
    //             ...c,
    //             source: {
    //               ...c.source,
    //               data: '',
    //             },
    //           }
    //         }
    //         return c
    //       }),
    //     }
    //   }
    //   return p
    // })

    // console.log(
    //   'removedBase64Prompts',
    //   JSON.stringify(removedBase64Prompts, null, 2)
    // )

    // kicks off the init
    const aiContent = {
      _id: Random.id(),
      aid: aiOpts.id,
      type: CONSTANTS.ai.types.conversation,
      role: CONSTANTS.ai.role.coordinator,
      state: CONSTANTS.ai.state.pending,
      engine: aiOpts.engine || CONSTANTS.ai.engines.chatgpt,
      levelOfDetail: aiOpts.detailLevel,
      wordsPerNode: aiOpts.wordsPerNode,
      fullPrompt: aiOpts.prompts,
      system: aiOpts.system,
      userId: Meteor.userId(),
      orgId: (await Meteor.userAsync())?.orgId,
      created: Date.now(),
      slateShareId: aiOpts.shareId,
      instructions: aiOpts.instructions,
    }

    // console.log('AI Content fullPrompt check:', {
    //   hasBase64Source: aiOpts.prompts.some(
    //     (p) => p?.content?.[0]?.source?.data
    //   ),
    //   originalPromptCount: aiOpts.prompts.length,
    //   processedPromptCount: aiContent.fullPrompt.length,
    //   sampleProcessedPrompt: JSON.stringify(
    //     aiContent.fullPrompt[0]?.content?.[0]?.source || {}
    //   ).substring(0, 100),
    //   stillContainsBase64: JSON.stringify(aiContent.fullPrompt).includes(
    //     'base64,'
    //   ),
    // })

    await AIContent.insertAsync(aiContent)
  }

  // the agent is only offered pictures this person can have: asked for and refused, they were left out without a word
  let pictures = true
  const who = { userId: aiOpts.userId, shareId: aiOpts.shareId }
  const picturesAsked = !skynet && asksForPictures(lastWords(aiOpts.prompts)), offered = offersPictures(aiOpts.functions)
  const own = (offered || picturesAsked) && await ownPicturesOpen(who)
  if (own && offered && await googlePicturesFirst(who)) {
    spare = MOST_PICTURES
    aiOpts = { ...aiOpts, functions: withFewWords(aiOpts.functions) }
  } else if (own) {
    // (what follows on by itself is the same drawing: it has what is left, and was told how)
    pictures = OWN
    if (aiOpts.picturesLeft === undefined) aiOpts = { ...aiOpts, ...withFewPictures(aiOpts), picturesLeft: MOST_PICTURES }
  } else if (offered && !(await picturesOpen(who))) {
    pictures = false
    // (with the free ones on, the line after the drawing says it: searchYourselfWords)
    const why = await agentPicturesRefusal({ userId: aiOpts.userId, shareId: aiOpts.shareId })
    aiOpts = { ...aiOpts, ...withoutPictures(aiOpts, { say: why === UNASKED_CLASS_WORDS && !freePicturesOn() ? why : null }) }
  }

  // A new slate's first drawing is one request, one charge. An answer that arrived whole and is no drawing (an outline in
  // words, nothing in it, one that breaks the kind's rules) is asked for once more, paid by Slatebox within its day
  // (nothing-made.mjs); past that the person decides on another try, on the slate. One that ran out of room is not repeated.
  let tried = false
  // (one end for both tries, before the page stops waiting: DRAWING_LIMIT_MS in SlateAIRunner.jsx)
  const deadline = Date.now() + FIRST_DRAWING_MS
  async function onceMore() {
    if (!first || tried) return false
    tried = true
    return mayTryAgain()
  }

  // (counted from the logs: which kind, which try, why; none of the answer's words)
  const noDrawing = (why, built) => console.warn('[ai] a first drawing without a note', JSON.stringify({ aid: aiOpts.id, kind: aiOpts.kind ?? null, try: tried ? 2 : 1, why, built }))
  let kindRetries = 0
  // how the answer was built, before its lists were read (note-lists.mjs)
  let builtAs = null
  async function kickoff() {
    const response = await req({ ...aiOpts, sdkChat: true, ...(first && { askOnce: true, maxResponseValidationRetries: 0, deadline, ...(tried ? secondDrawingAsk(aiOpts) : firstDrawingAsk(aiOpts)),
      ...(aiOpts.validateResponse && { validateResponse: firstDrawingCheck(aiOpts.validateResponse) }) }) })
    if (first && response.abort && response.shape) noDrawing(response.cut ? 'cut' : response.rejected?.code ?? 'unreadable')
    if (response.abort && response.shape && !response.cut && await onceMore()) return kickoff()
    const responseUsesClaude = response?.provider
      ? response.provider === 'anthropic'
      : useClaude
    const responseUsesDeepInfra = response?.provider === 'deepinfra'

    // console.log(
    //   'raw response convo',
    //   useClaude,
    //   JSON.stringify(response, null, 2)
    // )

    pendingErrors[aiOpts.id] = []
    let parsedResponse = null
    try {
      if (!response.abort) {
        if (response.toolCall?.arguments != null) {
          parsedResponse =
            typeof response.toolCall.arguments === 'string'
              ? JSON.parse(response.toolCall.arguments)
              : response.toolCall.arguments
        } else if (responseUsesClaude) {
          parsedResponse =
            response.json?.content?.find((c) => !!c.input)?.input || {}
        } else {
          parsedResponse = JSON.parse(response.json?.arguments)
        }

        // Move provider-normalized text beside a tool call into the chat box.
        const replaceSuggestion = getNormalizedAssistantContent(response).find(
          (content) => content.type === 'text'
        )?.text
        if (replaceSuggestion) parsedResponse.suggestion = replaceSuggestion
      }
    } catch (err) {
      pendingErrors[aiOpts.id].push(
        `You sent invalid JSON in the array of responses: ${err.message}`
      )
    }

    // console.log('raw parsedResponse', JSON.stringify(parsedResponse, null, 2))

    if (!parsedResponse && !response.abort) {
      pendingErrors[aiOpts.id].push(
        `You have not provided the JSON response, please do so now.`
      )
    }

    if (parsedResponse) {
      builtAs = shapeOf(parsedResponse, response.message)
      readLists(parsedResponse)
      if (picksWordsOrPicture(aiOpts.functions)) wordsNotPictures(parsedResponse.notes)
      for (const prop of ['notes', 'categories']) {
        const singleProp = prop === 'notes' ? 'note' : 'category'
        if (parsedResponse[prop]) {
          for (const args of parsedResponse[prop]) {
            // null entries from malformed replies: every check below
            // dereferences args; a null here aborts the pipeline otherwise.
            if (!args || typeof args !== 'object') {
              continue
            }
            for (const check of aiOpts.errorChecks) {
              switch (check.type) {
                case 'noteWordCount': {
                  if (prop === 'notes') {
                    // console.log(
                    //   'checking note word count',
                    //   args?.note?.description?.split(' ').length
                    // )
                    if (args?.description?.split(' ').length > check.limit) {
                      pendingErrors[aiOpts.id].push(
                        `You created note id ${args?.note?.id ?? 'unknown'} with ${
                          args?.description?.split(' ').length
                        } words but I asked you to keep descriptions under ${
                          check.limit
                        } words. Please recreate it with no more than ${
                          check.limit
                        } words.`
                      )
                    }
                  }
                  break
                }
                case 'noImmediateBackground': {
                  // not sure how to implmement
                  break
                }
                case 'noteAndCategoryIdsSet': {
                  const alreadyExists =
                    parsedResponse[prop].filter(
                      (p) => p?.id && args?.id && p?.id === args?.id
                    ).length > 1

                  if (
                    args?.isUpdate &&
                    (await AIContent.find({
                      nodeId: `${singleProp}_${args?.id}`,
                    }).countAsync()) === 0
                  ) {
                    pendingErrors[aiOpts.id].push(
                      `You set isUpdate to true for the ${singleProp} id of ${args.id} but that ${singleProp} does not exist.`
                    )
                  } else if (
                    alreadyExists ||
                    (args?.description && args?.id == null)
                  ) {
                    if (alreadyExists) {
                      pendingErrors[aiOpts.id].push(
                        `You provided a duplicate ${singleProp} id for the ${singleProp} with this description: ${args.description}. Please recreate this ${singleProp} with a unique id. Remember to always provide a ${singleProp} id or use 'main' as the ${singleProp} id if you want to attach it to the main topic.`
                      )
                    } else {
                      pendingErrors[aiOpts.id].push(
                        `You did not provide a unique ${singleProp} id for the ${singleProp} with this description: ${args.description}. Please recreate this ${singleProp} with a correct id. Remember to always provide a ${singleProp} id or use 'main' as the ${singleProp} id if you want to attach it to the main topic.`
                      )
                    }
                  }
                  break
                }
              }
            }
          }
        }
      }
    }

    if (pendingErrors[aiOpts.id].length > 0) {
      if (response.json) {
        const assistantContent = getNormalizedAssistantContent(response)
        prompts.push({
          role: 'assistant',
          content:
            responseUsesClaude || responseUsesDeepInfra
              ? assistantContent
              : JSON.stringify(response.json),
        })
      }

      if (responseUsesClaude || responseUsesDeepInfra) {
        const resp = parsedResponse
          ? {
              type: 'tool_result',
              tool_use_id:
                response.toolCall?.id ||
                response.json?.content?.find((c) => c.type === 'tool_use')?.id,
              content: pendingErrors[aiOpts.id].join(', '),
              is_error: true,
            }
          : { type: 'text', text: pendingErrors[aiOpts.id].join(', ') }
        console.log('pendingErrors fired', { aid: aiOpts.id, errors: pendingErrors[aiOpts.id].length })
        prompts.push({
          role: 'user',
          content: [resp],
        })
      } else {
        prompts.push({
          role: 'system',
          content: pendingErrors[aiOpts.id].join(', '),
        })
      }
      kindRetries += 1
      if (first) noDrawing('kindRules', builtAs)
      if (first ? !(await onceMore()) : kindRetries > KIND_RETRIES) {
        return { response: { abort: true, abortMessage: UNUSABLE }, parsedResponse: null }
      }
      return kickoff()
    }
    // (its own brief on the slate, as a note: not what was asked for)
    const briefs = first && !response.abort ? briefNotes(parsedResponse, aiOpts) : []
    if (briefs.length) {
      noDrawing('brief', builtAs)
      if (await onceMore()) return kickoff()
      withoutBriefNotes(parsedResponse, briefs)
    }
    if (first && !response.abort) withoutSecondTitle(parsedResponse, aiOpts.stands)
    if (first && !response.abort && !drawsSomething(parsedResponse) && !asksBack(parsedResponse)) {
      noDrawing('nothingDrawn', builtAs)
      if (await onceMore()) return kickoff()
    }
    return { response, parsedResponse }
  }

  /*
  {
    json: {
      id: 'msg_01USDDoXXGygdM5E5UMyVhgP',
      type: 'message',
      role: 'assistant',
      model: 'example-model',
      content: [ [Object] ],
      stop_reason: 'end_turn',
        stop_sequence: null,
        usage: {
          input_tokens: 2916,
          cache_creation_input_tokens: 0,
          cache_read_input_tokens: 0,
          output_tokens: 151
        }
      },
      message: {
        id: 'msg_01USDDoXXGygdM5E5UMyVhgP',
        type: 'message',
        role: 'assistant',
        model: 'example-model',
        content: [ [Object] ],
        stop_reason: 'end_turn',
        stop_sequence: null,
        usage: {
          input_tokens: 2916,
          cache_creation_input_tokens: 0,
          cache_read_input_tokens: 0,
          output_tokens: 151
        }
      },
      errs: 0
  }
  */
  const { response, parsedResponse } = await kickoff(prompts)
  // (as `respond` was called, kept for the next turn)
  const called = parsedResponse && JSON.parse(JSON.stringify(parsedResponse))
  // what was left out is said, or the agent's words tell of notes that never came (one without any note is told below)
  if (parsedResponse?.[PARTLY] && (!first || holdsNote(parsedResponse))) parsedResponse.suggestion = [String(parsedResponse.suggestion ?? '').trim().replace(/([^.!?…])$/, '$1.'), PART_OF_IT].filter(Boolean).join(' ')
  if (!first) await markChanges(parsedResponse, async (ids) => (await AIContent.find({ aid: aiOpts.id, nodeId: { $in: ids } }, { fields: { nodeId: 1 } }).fetchAsync()).map((row) => row.nodeId))

  // console.log('parsedResponse is', parsedResponse)

  if (response.abort) {
    // (which model it was says nothing to someone who waits for a drawing)
    if (first && response.shape && !response.cut) response.abortMessage = UNUSABLE
    else response.abortMessage = outWords(response, { words: !skynet }) || response.abortMessage
    await saidNothing(aiOpts, { text: response.abortMessage, refusal: response.refusal, skynet })
    return false
  }

  // A later turn is answered with changes, removals or words; an answer without any of them is no answer.
  if (!first && !skynet && holdsNothing(parsedResponse)) {
    await saidNothing(aiOpts, { text: UNUSABLE })
    return false
  }

  // A new slate's first answer that draws nothing: only a question back is shown (and charged); any other words are no drawing.
  const inWords = first && !drawsSomething(parsedResponse)
  if (inWords && !asksBack(parsedResponse, { doubt: true })) {
    await saidNothing(aiOpts, { text: UNUSABLE })
    return false
  }

  // from here on something of it is there for the person
  await workShown()
  const tell = (text) => Messages.insertAsync({
    ...paidStamp(),
    author: `Slatebox AI`,
    timestamp: new Date().valueOf(),
    slateShareId: aiOpts.shareId,
    userId: `ai`,
    text,
    type: CONSTANTS.messageTypes.chat,
  }).then((id) => { workSaved(); return id })
  // a first drawing's words are shown once it is on the slate: what breaks off before is given back, words and all
  let words = null
  const nodeDetails = new Set()
  const allArgParams = Object.keys(parsedResponse)
  let deletableIds = []

  for (const key of allArgParams) {
    const value = parsedResponse[key]
    // console.log('checking key', key, value)
    switch (key) {
      case 'deleteNoteIds': {
        deletableIds = [
          ...deletableIds,
          ...(value?.map((v) => `note_${v}`) || []),
        ]
        break
      }
      case 'deleteCategoryIds': {
        deletableIds = [
          ...deletableIds,
          ...(value?.map((v) => `category_${v}`) || []),
        ]
        break
      }
      case 'suggestion': {
        // to put in chatbox
        // console.log('adding suggestion', key, parsedResponse, value)
        if (value?.length) {
          if (first) words = value
          else await tell(value)
          // to put at top as suggestion info box
          // await Messages.insertAsync({
          //   timestamp: new Date().valueOf(),
          //   userId: Meteor.userId(),
          //   aid: aiOpts.id,
          //   text: args.suggestion,
          //   read: false,
          //   type: CONSTANTS.messageTypes.ai,
          // })
        }
        break
      }
      case 'waiting': {
        nodeDetails.add({
          _id: `${aiOpts.id}_waiting_${Random.id()}`.toLowerCase(),
        })
      }
    }
  }

  // console.log('deletableIds', deletableIds)

  // mark nodes as deleted
  if (deletableIds.length > 0) {
    const delQuery = {
      slateShareId: aiOpts.shareId,
      $or: [
        { parentId: { $in: deletableIds } },
        { childId: { $in: deletableIds } },
      ],
    }
    const deletableNodes = await AIContent.find(delQuery).fetchAsync()
    if (deletableNodes.length > 0) {
      const removingContent = deletableNodes
        .map((a) => a.description)
        .join(', ')

      await AIContent.updateAsync(
        delQuery,
        { $set: { deleted: true, created: Date.now() } },
        { multi: true }
      )
      if (removingContent.length) {
        await Messages.insertAsync({
          author: `Slatebox AI`,
          timestamp: new Date().valueOf(),
          slateShareId: aiOpts.shareId,
          userId: `ai`,
          text: `I removed ${deletableNodes.length} ${
            deletableNodes.length > 1 ? 'ideas' : 'idea'
          } that ${
            deletableNodes.length > 1 ? 'are' : 'is'
          } no longer relevant.`,
          type: CONSTANTS.messageTypes.chat,
        })
      }
      // await Messages.insertAsync({
      //   timestamp: new Date().valueOf(),
      //   userId: Meteor.userId(),
      //   aid: aiOpts.id,
      //   text: `I removed these ideas because they aren't relevant now: ${removingContent}`,
      //   read: false,
      //   type: CONSTANTS.messageTypes.ai,
      // })
    } else {
      console.error(
        `**error finding nodes to delete: ${JSON.stringify(delQuery)}`
      )
    }
  }

  const attachOrphansToMain = shouldAttachGenerationOrphansToMain(aiOpts)

  if (parsedResponse.categories) {
    for (const category of parsedResponse.categories) {
      // Malformed model replies can include null entries; reading .id on
      // them used to abort the whole pipeline mid-apply.
      if (!category) {
        continue
      }
      const cid = aiOpts.isAdhoc ? Random.id() : category.id
      if (cid) {
        const categoryId = `category_${cid.replace('category_', '')}`
        const parentCategoryIds = normalizeGenerationParentIds(
          category.parentCategoryIds,
          {
            mainNodeId: aiOpts.mainNodeId,
            attachOrphansToMain,
          }
        )

        nodeDetails.add({
          _id: `${aiOpts.id}_${categoryId}`,
          isUpdate: category.isUpdate,
          isCategory: true,
          parentCategoryIds,
          childId: categoryId,
          nodeId: categoryId,
          groupId: parentCategoryIds?.[0],
          noun: category.noun,
          imageSearch: category.imageSearch,
          description: category.description,
          xPos: category.xPos,
          yPos: category.yPos,
          height: category.height,
          width: category.width,
          fontFamily: category.fontFamily,
          fontSize: category.fontSize,
          rotationAngle: category.rotationAngle ?? 0,
          filter: category.filter,
          textLines: category.textLines,
          color: category.color,
        })
      }
    }
  }

  if (parsedResponse.notes) {
    for (const note of parsedResponse.notes) {
      if (!note) {
        continue
      }
      const nid = aiOpts.isAdhoc ? Random.id() : note.id
      if (nid) {
        const noteId = `note_${nid.replace('note_', '')}`

        // non adhoc requests always send the parentCategoryIds in without the prefix,
        // but aiOpts.exactEchoId means use the exact thing sent which includes the prefix
        let parentCategoryIds = []
        if (aiOpts.exactEchoId?.length) {
          parentCategoryIds = [aiOpts.exactEchoId]
        } else {
          const receivedNoteIds = parsedResponse.notes
            .filter((n) => !!n)
            .map((n) => n.id)
          parentCategoryIds = normalizeGenerationParentIds(
            note.parentCategoryIds,
            {
              mainNodeId: aiOpts.mainNodeId,
              noteIds: receivedNoteIds,
              forceNoteParents: aiOpts.skipCategories,
              attachOrphansToMain,
            }
          )
        }

        const n = {
          _id: `${aiOpts.id}_${noteId}`,
          isUpdate: note.isUpdate,
          isCategory: false,
          parentCategoryIds,
          childId: noteId,
          nodeId: noteId,
          groupId: parentCategoryIds?.[0],
          noun: note.noun,
          imageSearch: note.imageSearch,
          description: note.description,
          styleNodeId: note.styleNodeId,
          xPos: note.xPos,
          yPos: note.yPos,
          height: note.height,
          width: note.width,
          fontFamily: note.fontFamily,
          fontSize: note.fontSize,
          rotationAngle: note.rotationAngle ?? 0,
          filter: note.filter,
          animation: note.animation,
          textLines: note.textLines,
          color: note.color,
          opacity: note.opacity,
          borderWidth: note.borderWidth,
          borderOpacity: note.borderOpacity,
          borderStyle: note.borderStyle,
          borderColor: note.borderColor,
          layoutStyle: note.layoutStyle,
          backgroundNoun: note.backgroundNoun,
          meta: {},
        }

        // A note the model drew as raw SVG (templateDetails) is no longer drawn as a picture of it: infographics are
        // made as real notes by infographics.create (server/infographics), so such a note is left out (said below).
        const addNote = !note.templateDetails
        if (addNote) {
          nodeDetails.add(n)
        }
      }
    }
    // Never silent: a picture left out is logged and said in the conversation.
    const skipped = skippedPictureNotes(parsedResponse.notes).length
    if (skipped) {
      console.warn(skippedPictureLog(skipped, { kind: aiOpts.type ?? aiOpts.feature ?? null, conversation: aiOpts.id ?? null, shareId: aiOpts.shareId ?? null }))
      await Messages.insertAsync({
        author: `Slatebox AI`,
        timestamp: new Date().valueOf(),
        slateShareId: aiOpts.shareId,
        userId: `ai`,
        text: SKIPPED_PICTURE_WORDS,
        type: CONSTANTS.messageTypes.chat,
      })
    }
  }

  // always insert the human content
  // createNode({
  //   _id: `${aiOpts.id}_user_${Random.id()}`.toLowerCase(),
  //   nodeId: '',
  //   groupId: '',
  //   description: '',
  //   prompt: {
  //     role: 'user',
  //     content: null,
  //   },
  // })

  // All at once, so a drawing waits for the slowest of its few, not for each in turn.
  // (asked again now: the model took its time, and a student may have edited the slate since)
  const fetchThem = (pictures === OWN || spare > 0) && [...nodeDetails].some((one) => one.imageSearch) && await ownPicturesOpen(who)
  const withoutOne = (error) => { console.warn('no picture for a note:', error?.reason || error?.message); return null }
  if (pictures === OWN) {
    const used = new Set(), few = !fetchThem ? [] : [...nodeDetails].filter((one) => typeof one.imageSearch === 'string' && one.imageSearch.trim()).slice(0, aiOpts.picturesLeft)
    aiOpts = { ...aiOpts, picturesLeft: aiOpts.picturesLeft - few.length }
    const articles = few.length ? articlePicturesFor(few.map((one) => one.imageSearch)) : null
    for (const one of few) ownFound.set(one._id, ownPictureForNote({ query: one.imageSearch, userId: aiOpts.userId, used, articles }).catch(withoutOne))
    // a note that named a picture and forgot its words says at least what it is about
    for (const one of nodeDetails) if (one.imageSearch && !one.description && !one.noun && !one.textLines) one.description = one.imageSearch
  }

  if (spare && fetchThem) for (const one of nodeDetails) {
    if (!one.imageSearch) continue
    ownFound.set(one._id, googleOrOwnPictureForNote({ query: one.imageSearch, userId: aiOpts.userId, used: spareUsed, free: () => (sparesLeft -= 1) >= 0 }).catch(withoutOne))
  }

  // these should not have prompts attached
  for (const nodeDetail of nodeDetails) {
    await createNode({
      ...nodeDetail,
    })
  }

  if (words) { await tell(words); outcomeOf(aiOpts).said = true }
  // (the page waits for a drawing, so it is told there is none)
  if (inWords) await saidNothing(aiOpts, { text: words, answered: true })

  // pictures were asked for and none is on the slate: said, whatever the reason
  if (freePicturesOn() && picturesAsked && !pictured && nodeDetails.size) {
    await Messages.insertAsync({
      author: `Slatebox AI`,
      timestamp: new Date().valueOf(),
      slateShareId: aiOpts.shareId,
      userId: `ai`,
      text: await searchYourselfWords(who) ?? (pictures !== OWN && await accountBringsPictures(who) ? NO_PICTURES_GUEST_WORDS : NO_PICTURES_WORDS),
      type: CONSTANTS.messageTypes.chat,
    })
  }

  // always save off the prompt - just one aiContent record with a prompt
  const responseUsesClaude = response?.provider
    ? response.provider === 'anthropic'
    : useClaude
  const responseUsesDeepInfra = response?.provider === 'deepinfra'
  const savePrompt = responseUsesClaude || responseUsesDeepInfra
    ? {
        role: 'assistant',
        content: getNormalizedAssistantContent(response),
      }
    : {
        role: 'assistant',
        content: null,
        function_call: called,
      }

  await createNode({
    prompt: savePrompt,
  })

  // Preserve the completed tool turn for providers that use tool content.
  if (responseUsesClaude || responseUsesDeepInfra) {
    const toolUseId =
      response.toolCall?.id ||
      response.json?.content?.find((c) => c.type === 'tool_use')?.id

    console.log('marking tool use id', toolUseId, { bytes: JSON.stringify(response.json ?? null).length })
    if (toolUseId) {
      await createNode({
        prompt: {
          role: 'user',
          content: [
            {
              type: 'tool_result',
              tool_use_id: toolUseId,
              content: [
                {
                  type: 'text',
                  text: `Received ${
                    parsedResponse.notes?.length ?? 0
                  } notes and ${
                    parsedResponse.categories?.length ?? 0
                  } categories to process`,
                },
              ],
              is_error: false,
            },
          ],
        },
      })
    }
  }

  currentlyProcessing = false

  // console.log(
  //   'postProcessing is',
  //   skynet,
  //   currentlyProcessing,
  //   aiOpts.postProcessing
  // )

  // lastly, if this is postProcessing, enact it
  if (
    Array.isArray(aiOpts.postProcessing?.scenarios) &&
    !skynet &&
    !currentlyProcessing
  ) {
    // run the first scenario that happens
    for (const scenario of aiOpts.postProcessing.scenarios) {
      const autoPrompts = []
      let delay = 0
      switch (scenario.type) {
        case 'sizeCheck': {
          const tot = await AIContent.find({ aid: aiOpts.id }).countAsync()
          if (tot >= scenario.limit) {
            const { prompt, delayInSeconds } = scenario
            if (prompt) {
              autoPrompts.push(prompt)
            }
            delay = delayInSeconds
          }
          break
        }
        case 'whenTrue': {
          if (
            allArgParams.some(
              (a) =>
                scenario.params.some((ax) => ax.startsWith(a)) &&
                [
                  ...(parsedResponse?.notes || []),
                  ...(parsedResponse?.categories || []),
                ].some((obj) => get(obj, a) === true)
            )
          ) {
            const { prompt, delayInSeconds } = scenario
            if (prompt) {
              autoPrompts.push(prompt)
            }
            delay = delayInSeconds
          }
          break
        }
        case 'checkJSON': {
          const invalidJson = []
          scenario.params.forEach((a) => {
            if (!utils.isJSON(parsedResponse[a])) {
              invalidJson.push(a)
            }
          })
          if (invalidJson.length > 0) {
            const { prompt, delayInSeconds } = scenario
            if (prompt) {
              autoPrompts.push(
                prompt.replace('{invalidJSON}', invalidJson.join(', '))
              )
            }
            delay = delayInSeconds
          }
          break
        }
        case 'missing':
        default: {
          const isMissing = !scenario.params?.every((a) =>
            allArgParams.includes(a)
          )
          if (isMissing) {
            const { prompt, delayInSeconds } = scenario
            if (prompt) {
              autoPrompts.push(prompt)
            }
            delay = delayInSeconds
          }
          break
        }
      }

      if (autoPrompts.length > 0) {
        clearTimeout(queuePostProcessing)
        releaseQueuedRerun()
        let rerunEnded
        // the rerun is part of the same counted AI request: it stays open until the rerun ends
        keepActionOpen(new Promise((resolve) => { rerunEnded = resolve }))
        releaseQueuedRerun = rerunEnded
        const rerun = () => {
          const resendOpts = {
            ...aiOpts,
            prompts: [
              ...aiOpts.prompts,
              {
                role: 'user',
                content: autoPrompts.join(' '),
              },
            ],
          }
          return processConversation(resendOpts, true).catch((err) => {
            console.error('conversation rerun failed', err?.message || err)
          }).finally(rerunEnded)
        }
        queuePostProcessing = setTimeout(
          Meteor.bindEnvironment(rerun),
          delay * 1000
        )
      }
    }
  }
}
