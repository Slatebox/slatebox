import {Meteor} from 'meteor/meteor'
import {Random} from 'meteor/random'
import {KEEP_WHY,previewCanvasOf} from '../../imports/api/common/conversation-preview.mjs'
import {createHash} from 'node:crypto'
import {resolvePresentationSlate} from './creative-slates'
import {sharedSaveConditions} from './native-slate-save.mjs'
import {CREDIT_REFUSALS,existingDrawingRequest,nativeCanvasDraft,nativeRequestKind} from '../../imports/api/common/native-canvas-conversation.mjs'
import {builderBoard,builderBrief,builderDescription,builderSaid,starterKnows} from '../../imports/api/common/builder-freeform.mjs'
import {asAsked,askedBoard,boardAsWritten,boardBrief,namedBoard} from '../../imports/api/common/named-board.mjs'
import {gridDescription} from '../../imports/api/common/builder-grid.mjs'
import {noteRequest,noteRequestProblem} from '../../imports/api/common/note-requests.mjs'
import {workshopFromLaneBrief} from '../../imports/api/common/native-lane-brief.mjs'
import {businessBoardFromBrief,businessBoardSaid} from '../../imports/api/common/business-board-brief.mjs'
import {rememberInvitedEdit} from './joined-slates'
import {noAgentFor} from './no-agent'
import {refusalErrorArgs} from '../metering/refusal-pay.mjs'
import 'slateboxjs/workshops/behaviour'
import '../../imports/api/common/library.mjs'
import {rulebook,studioBoard} from 'slateboxjs/workshops/model'
import {catalogSamples as samples} from 'slateboxjs/workshops/samples'
import {catalogFits} from 'slateboxjs/catalog'
import {boardNamesSlate,componentPlacing} from '../../imports/api/common/component-add.mjs'
import {datedLaunchPlan} from '../../imports/api/common/plan-dates.mjs'
import {MAIN_BOARD,MAX_BOARDS,emptyFirstPlace,slateBoards} from '../../imports/api/common/slate-boards.mjs'
import {firstRunReplace} from '../first-slate-board.mjs'
import {worksOnLine} from '../../imports/api/common/first-slate.mjs'

import {proposeLaneReply} from '../../imports/api/common/lane-conversation.mjs'
import {proposeDirectMapEdit} from '../../imports/api/common/map-direct-edits.mjs'
import {canRevise} from '../exec/waiting.mjs'
import {WAITS_MS} from '../exec/held.mjs'
import {held as holding} from '../exec/held-meteor'
import {sessionPrincipal} from '../exec/conversation.mjs'
import {landedBoard} from '../../imports/api/common/landed.mjs'
import {isRequestName,landedBefore,refusedAsFull,stillEmpty} from '../exec/landing.mjs'
import {arrivals,landing} from '../exec/landing-meteor'
import {growthStep} from '../growth/meteor.js'
import {chatOnPreview} from './workshops'
import {slateSaveCore} from '../slate-save'
import {LibraryItems} from '../../imports/api/common/models'
import {LibraryCounters} from '../library/counters'
import {countUse} from '../library/uses.mjs'
import {WORDS_SAID,MESSAGE_MAX,fitsWords} from '../../imports/api/common/words-limit.mjs'
import {LEFT_OUT,TALK_SENT,asksBack,isDone,isTalk} from '../../imports/api/common/talk-sent.mjs'
import {draftFromFiles} from './workshops'
import {asMeteorError,filesOfMessage,filesRefusal,messageFiles} from '../chat-files/meteor'
import { onSlates } from '../teams/working-on.mjs'
import {connectedTools} from '../profile/integration-hooks.mjs'
import {describedBoard} from '../tool-boards/draft.mjs'
import {deciding} from '../own-facts.mjs'
import {matchToolBoard} from '../../imports/api/common/chat-intents/tool-board.mjs'
import {fillToolBoards} from '../tool-boards/meteor'
import {exampleSource,sourceReply} from '../../imports/api/common/tool-boards.mjs'

// The slate's boards are part of what a preview was made against: a board added meanwhile (here or by a
// teammate) moves where Keep would put this one, so it is asked again.
const digest = board => createHash('sha256').update(JSON.stringify([
  board.nodes || [], board.nativeConversationRevision || 0, board.creative?.model?.kind || null, slateBoards(board).map(item => item.id),
  board.options?.creationBrief || '', board.options?.name || ''
])).digest('hex')
const changed = () => new Meteor.Error('stale','The drawing changed. Preview the request again.')
const gone = () => new Meteor.Error('gone',KEEP_WHY.gone)
const KEY='slateboxNativeCanvasDraft'
async function resolve(shareId,uid) {
  if (!uid || typeof shareId!=='string' || !/^[A-Za-z0-9]{1,40}$/.test(shareId)) throw new Meteor.Error('unavailable')
  const access=await resolvePresentationSlate(shareId,uid)
  // A slate's drawing is the notes beside whatever it holds; a workshop is drawn on that same canvas.
  const creative=access?.slateBase.creative
  if (!access?.canEdit || creative && !access.slateBase.nativeCanvasDrawing && creative.model?.kind!=='workshop') throw new Meteor.Error('unavailable','Open a drawing you can edit.')
  return access.slateBase
}
// Beside the slate's boards, or in place of a first-run board nobody has changed yet.
function besideBoards(board,draft) {
  const replaced=firstRunReplace(board,draft.workshop)
  return replaced ? {...draft,workshop:replaced,replace:MAIN_BOARD,origin:slateBoards(board)[0].origin}
    : {...draft,beside:true,origin:componentPlacing(board,draft.workshop).origin}
}
// What the page is told of a draft. `canvas` is what it draws as the preview: what Keep would add, where it would add it.
const shownOf=(id,draft,provider)=>({id,mode:draft.mode,format:draft.format || 'map',provider,canvas:previewCanvasOf(draft),labels:draft.workshop.lanes.map(l=>l.label),
  ...(draft.replace && {replace:true}), ...(draft.beside && {beside:true,title:draft.workshop.title}),
  // A library entry: which one, and how it behaves (the lines of its "How this board behaves" note).
  ...(draft.component && {component:draft.component,title:draft.workshop.title,rules:draft.workshop.behaviour ? rulebook().lines(draft.workshop) : []}),
  capacities:draft.format==='lanes'?draft.workshop.lanes.filter(l=>l.capacity!==undefined).map(l=>({label:l.label,capacity:l.capacity})):[],
  links:draft.workshop.lanes.reduce((s,l)=>s+(l.station?.next?.length ?? 0),0)})

// A previewed board changed in the person's words, before it is on the slate: read as the board itself reads them, else by its
// agent. What it was stays, and can be kept, until the new one is ready, and once after it as one step back (unrevise).
// rows: the files sent with these words, theirs and not read yet: what they ask for with them is the agent's to say.
async function revised(call,{board,base,shareId,message,history,revise,id,rows=[]}) {
  const was=holding.find(call.connection,KEY,revise)
  if(!was) throw gone()
  if(!canRevise(was,{id:revise,uid:call.userId,boardId:board._id,base})) throw changed()
  was.until=Date.now()+WAITS_MS
  // kept, thrown away or changed in other words meanwhile: only the last change asked for takes its place
  was.asking=id
  call.unblock?.()
  const {workshop}=was.draft, map=Boolean(workshop.lanes[0]?.station)
  const attached=rows.length>0
  let next, provider='direct', told=null
  const byAgent=files=>chatOnPreview({shareId,workshop,message,files,still:async()=>{if(digest(await resolve(shareId,call.userId))!==base) throw changed()},history:history.slice(-TALK_SENT).flatMap(turn=>[{role:'user',content:turn.message},{role:'assistant',content:turn.reply.slice(0,1200)}]).filter(turn=>turn.content.trim())})
  if(attached) {
    if(!(await Meteor.callAsync('workshops.account')).canGenerate) throw await filesRefusal(await Meteor.userAsync()) ?? new Meteor.Error('draft-unavailable','Slatebox cannot read files on this server.')
    try {next=await messageFiles.open(rows,call.userId,async files=>{const answer=await byAgent(files);told=files.files;return answer})}
    catch(e) {throw asMeteorError(e)}
    provider='ai'
  }
  else try {next=map ? proposeDirectMapEdit(workshop,message) : proposeLaneReply(workshop,message,null)}
  catch(e) {
    if(!(await Meteor.callAsync('workshops.account')).canGenerate) throw new Meteor.Error('invalid-turn',e.message)
    next=await byAgent(null)
    provider='ai'
  }
  // a question answered in words, or a change its rules turn down: the preview stays as it is
  if(!next.workshop || next.override) return {id,mode:was.draft.mode,format:was.draft.format || 'map',provider,reply:next.reply || next.override?.reason || 'That changes nothing here.',...(told && {files:told}),labels:[],links:0,warnings:[],calls:[]}
  let draft={...was.draft,workshop:next.workshop}
  if(draft.beside || draft.replace) {const {beside:_b,replace:_r,origin:_o,...plain}=draft;draft=besideBoards(board,plain)}
  else if(draft.component && slateBoards(board).length) draft.origin=componentPlacing(board,draft.workshop).origin
  if(digest(await resolve(shareId,call.userId))!==base || call.connection.slateboxNativeCanvasDraft!==was || was.asking!==id) throw changed()
  holding.hold(call.connection,KEY,{...was,id,draft,...(attached && {ofFile:true}),asking:null,before:{...was,before:null,asking:null}})
  return {...shownOf(id,draft,provider),...(was.smart && {title:draft.workshop.title,rules:rulebook().lines(draft.workshop),smart:true}),
    ...(['launch-plan','pipeline','budget'].includes(draft.format) && {said:businessBoardSaid(draft.workshop)}),...(told && {files:told}),before:true}
}

// What a Keep answered, when it was this one that is on the slate last, or null.
const keptBefore=(board,id,uid)=>{
  const last=board.lastNativeCanvasProposal
  if(last?.id!==id || last.uid!==uid) return null
  const made=slateBoards(board).find(item=>item.id===(last.boardId??'main'))
  if(!made) return null
  const source=board.options?.boardSource?.[made.id]
  return {kept:true,boardId:made.id,origin:made.origin??board.options?.workshopOrigin??null,nativeConversationRevision:board.nativeConversationRevision??0,
    ...(source?.from==='examples' && board.userId===uid && {examples:{[made.id]:source}})}
}
// A board a person kept, or one that lands by itself (lands: what must still hold of the slate as it is saved), put on the slate.
async function put(call,{shareId,board,id,p,lands=null}) {
  const {draft}=p
  if(draft.mode!=='play' || (board.userId!==call.userId && !draft.component) || (board.creative && !draft.component && !draft.beside && !draft.replace)) throw changed()
  // The board sits beside the slate's notes and its other boards, covering none of them (where its preview
  // was shown), and the place is stored with it, so every page draws it there. The place and the board's id
  // are worked out on the slate as the write finds it (the save core fences it on the slate's revision).
  let made,named
  try {
    await slateSaveCore.save({slateId:board._id,actor:lands ? sessionPrincipal(call.userId,call.connection.id) : {kind:'person',userId:call.userId},source:'conversation',
      conditions:{userId:board.userId,
        'options.name':board.options?.name??null, 'options.creationBrief':board.options?.creationBrief??null, orgId:board.orgId??null,
        nodes:board.nodes ?? null, nativeConversationRevision:board.nativeConversationRevision??null,
        ...(!board.creative && {creative:null}), ...sharedSaveConditions(board,call.userId)},
      build:current=>{
        lands?.(current)
        // The 8th board landed between the preview and Keep: said as the cap, not as a changed drawing.
        if(slateBoards(current).length>=MAX_BOARDS) throw Object.assign(new Error('full'),{code:'save_refused',full:slateBoards(current).length})
        if(draft.replace) {
          // In place of the first-run board: only while it is still as it was made (revision 0, the only board).
          if(!firstRunReplace(current,draft.workshop)) throw Object.assign(new Error('changed'),{code:'save_refused'})
          made={boardId:MAIN_BOARD,origin:slateBoards(current)[0].origin}
          return {set:{lastNativeCanvasProposal:{id,uid:call.userId,boardId:MAIN_BOARD},'creative.model.workshop':draft.workshop,'creative.revision':1,...(draft.source && {['options.boardSource.'+MAIN_BOARD]:draft.source})},inc:{nativeConversationRevision:1}}
        }
        made=componentPlacing(current,draft.workshop)
        // An untitled slate takes the kept board's title as its name; a name the person gave stays.
        named=boardNamesSlate(current,draft.workshop)['options.name']
        return {set:{lastNativeCanvasProposal:{id,uid:call.userId,boardId:made.boardId,...(p.ask && {ask:p.ask}),...(lands && {landed:{...(named && {name:current.options?.name??null})}})},...made.set,...(draft.source && {['options.boardSource.'+made.boardId]:draft.source}),...(named && {'options.name':named})},inc:{nativeConversationRevision:1}}
      }})
  } catch(error) {
    if(error?.full) throw new Meteor.Error('opens-new',catalogFits('retro',{hasBoard:true,many:true,boards:error.full}).reason)
    if(lands && (refusedAsFull(error) || error?.code==='save_refused')) throw Object.assign(changed(),{details:{notEmpty:true}})
    if(error?.code==='save_refused') throw changed()
    throw error
  }
  const origin=made.origin
  call.connection.slateboxNativeCanvasDraft=null
  // One more add of a catalogue board, counted on its built-in library item once per signed-in person (never fails the Keep).
  if(draft.component) await countUse({items:LibraryItems.rawCollection(),counters:LibraryCounters.rawCollection(),itemId:'builtin-'+draft.component,field:'adds',userId:call.userId,guest:Boolean((await Meteor.users.findOneAsync(call.userId,{fields:{isAnonymous:1}}))?.isAnonymous)}).catch(()=>{})
  if (board.userId!==call.userId) await rememberInvitedEdit(call.userId,board,shareId).catch(()=>{})
  // A board about a tool of theirs gets their own items now, and says where they are from or why there are none.
  const sources=draft.source?.from==='tool' && ((await fillToolBoards(await Meteor.users.findOneAsync({_id:call.userId}),shareId))?.sources ?? {[made.boardId]:draft.source})
  // The page takes the board live (no reload): where it sits, and the revision its saves now name.
  // `name`: the slate's new name, when the board named it (the page shows it, and its saves keep it).
  return {kept:true,boardId:made.boardId,origin,nativeConversationRevision:(board.nativeConversationRevision??0)+1,...(named && {name:named}),...(sources && {sources,said:sourceReply(sources[made.boardId])}),
    // (cards the agent wrote as examples: the page offers to clear them at once, as it does after a reload)
    ...(draft.source?.from==='examples' && board.userId===call.userId && {examples:{[made.boardId]:draft.source}}),...(draft.replace && {replaced:true})}
}

// A board made for an empty slate, put on it, once: by its page, or by itself when that page is gone. → { landed } or { waits }
function landed(call,{shareId,board,id,p}) {
  p.lands=false
  p.landing??=land(call,{shareId,board,id,p}).finally(()=>{p.landing=null})
  return p.landing
}
async function land(call,{shareId,board,id,p}) {
  // (a board beside those of the start page is one more of them, with no Undo of its own there: it waits)
  const about={message:p.message,beside:false,too:p.too===true}
  if(p.left || !p.alone || p.draft.mode!=='play' || !await landing.may(board,call.userId,about)) return waitsNow(call,{shareId,p})
  try {
    const answer=await put(call,{shareId,board,id,p,lands:stillEmpty(call.userId,about,p)})
    p.kept=true
    if(!p.put) growthStep(call.userId,'made','board')
    return {landed:{...answer,...toPutBack(call,p)}}
  } catch(error) {
    if(error?.details?.notEmpty) return waitsNow(call,{shareId,p})
    throw error
  }
}
// A board that landed and is taken off again (nativeCanvas.takeBack) can be put back, once more as it was made: Redo, and Make it again
// that came to nothing. Its page is given it, sealed as a preview's is (held.mjs), so that no lost connection takes it away.
function toPutBack(call,p) {
  // (it is on their slate by now: a board made from a file goes along too)
  const {landing:_l,ofFile:_f,shown:_s,...plain}=p
  holding.hold(call.connection,KEY,{...plain,lands:false,kept:false,left:false,put:true,before:null,asking:null})
  const {seal}=holding.sealed(call.connection,KEY,{id:p.id})
  return seal ? {seal} : {}
}
// Somebody put something on the slate meanwhile: the same board, clear of what is there, waiting for Keep or Discard.
async function waitsNow(call,{shareId,p}) {
  const board=await resolve(shareId,call.userId), {beside:_b,replace:_r,origin:_o,...plain}=p.draft, held=slateBoards(board).length
  if(held>=MAX_BOARDS) throw new Meteor.Error('opens-new',catalogFits('retro',{hasBoard:true,many:true,boards:held}).reason)
  const draft=held && !plain.component ? besideBoards(board,plain) : {...plain,origin:componentPlacing(board,plain.workshop).origin}
  holding.hold(call.connection,KEY,{...p,landing:null,base:digest(board),draft})
  const {lands:_l,replace:_was,beside:_too,...shown}=p.shown ?? {}
  return {waits:holding.sealed(call.connection,KEY,{...shown,...shownOf(p.id,draft,shown.provider)})}
}

// view.lands: the page puts a board made for an empty slate of theirs on it at once (nativeCanvas.land), as canvasConversation.preview does.
const landsWhenEmpty=preview=>async function previewOrLand(shareId,message,history,selection,view) {
  const asked=[shareId,message,history,selection,view]
  if(!isRequestName(view?.lands) || view.revise || typeof message!=='string') {
    if(this.userId) arrivals.leave({userId:this.userId,shareId})
    return preview.apply(this,asked)
  }
  // (Stop has to be heard while the agent still answers: canvasConversation.leave)
  this.unblock()
  const call={userId:this.userId,connection:this.connection}, name=view.lands
  const comes=p=>arrivals.whenGone(call.connection,p,async()=>landed(call,{shareId,board:await resolve(shareId,call.userId),id:p.id,p}))
  const {shown,p,again}=await arrivals.once({userId:call.userId,shareId,name},async left=>{
    const board=await resolve(shareId,call.userId), there=landedBefore(board,call.userId,name)
    if(there) return {shown:there,p:null}
    const too=typeof view.beside==='string', may=await landing.may(board,call.userId,{message,beside:false,too})
    const answer=await preview.apply(this,may ? [...asked,true] : asked)
    const made=may && call.connection[KEY]?.id===answer.id ? call.connection[KEY] : null
    // (one that fills itself from a tool of theirs is not as it landed a moment later, so no Undo could take it off: Keep it is)
    if(!made || made.draft.mode!=='play' || made.draft.source?.from==='tool' || left()) return {shown:answer,p:null}
    Object.assign(made,{lands:true,alone:true,message,shown:answer,ask:name,...(too && {too})})
    comes(made)
    return {shown:{...answer,lands:true},p:made}
  })
  if(again && p) {call.connection[KEY]=p;if(p.lands) comes(p)}
  return shown
}

// Drawing requests run on exec (canvasConversation.*, canvas-conversation.js). These methods
// keep the workshop and interactive-route requests until the registry has actions for them.
Meteor.methods(onSlates({
  // `selection` is what is selected on the canvas (a workshop's card or lane, or the board in focus), given to drafting as context.
  // `view`: { revise }, the id of the board's preview these words are about; { files }, the ids of the files attached to this
  // message (server/chat-files): a board is then drafted from both.
  // { ask }: this request's own name, by which it can be stopped (metering/left-asks.mjs; lands is one too).
  // view.beside: these words are the part of a longer request that asks for a board, made after the design that came with it: all they said,
  // for the day and the place (make/pair.mjs workPart).
  // lands: the server's own word (landing), never the page's.
  'nativeCanvas.preview': holding.sealing(KEY, landsWhenEmpty(async function preview(shareId,message,history=[],selection=null,view=null,lands=false) {
    if(typeof message!=='string'||!message.trim()||!fitsWords(message,MESSAGE_MAX)) throw new Meteor.Error('invalid-turn',`Write a request of up to ${WORDS_SAID} characters.`)
    if(!isTalk(history)) throw new Meteor.Error('invalid-turn','Reload the conversation and try again.')
    if(selection!==null && (typeof selection!=='object' || !['card','lane','board'].includes(selection.kind) || typeof selection.label!=='string' || selection.label.length>120)) throw new Meteor.Error('invalid-turn','Reload the conversation and try again.')
    if(view!==null && (typeof view!=='object' || Array.isArray(view) || Object.keys(view).some(key=>!['revise','files','lands','ask','beside'].includes(key)) || !(view.beside===undefined || typeof view.beside==='string' && view.beside.trim() && fitsWords(view.beside,MESSAGE_MAX)) || ![view.lands,view.ask].every(name=>name===undefined || isRequestName(name)) || !(view.revise===undefined || /^[A-Za-z0-9]{17}$/.test(view.revise)))) throw new Meteor.Error('invalid-turn','Reload the conversation and try again.')
    const asked=nativeRequestKind(message)
    const board=await resolve(shareId,this.userId), base=digest(board), id=Random.id()
    const rows=await filesOfMessage(view?.files,{userId:this.userId,slateId:board._id}), attached=rows.length>0
    if(view?.revise) return revised(this,{board,base,shareId,message,history,revise:view.revise,id,rows})
    // A smart component described on a builder slate with no board yet is a board of lanes, whatever its words
    // (builder-freeform.mjs): drafted by the agent, or started here.
    const freeform=asked==='draw' && builderDescription(board,message)
    // A composed page to print ("snappable congruent pieces to compose new printable materials") is a grid sheet: a page of
    // cells and a tray of tiles (builder-grid.mjs), not lanes.
    const grid=freeform && gridDescription(message)
    // "a board with the columns To do, Doing and Done", "a task board for the opening day": a real board, with their columns (named-board.mjs)
    const whole=view?.beside ?? null
    const named=whole!==null && !board.creative ? askedBoard(message) ?? {columns:null,alone:false} : asked==='draw' && !freeform ? namedBoard(board,message) : null
    // A launch plan, pipeline or budget made from a file is the agent's to draft: the sentence alone does not hold it.
    const fromFiles=attached && asked==='board'
    const kind=freeform || fromFiles || named ? 'lanes' : asked
    if(kind==='draw') throw new Meteor.Error('invalid-turn','Drawing requests use canvasConversation.preview.')
    // A library entry (Add a retro): any editor may add one, beside the boards the slate holds, up to 8
    // (library final.md §2.2, catalogFits); past that it opens on a new slate.
    const held=slateBoards(board).length
    // A launch plan, pipeline or budget asked for on a slate that holds boards: built beside them, or, on a
    // first-run slate nobody has changed yet, in place of its board (firstRunReplace).
    const beside=(kind==='board' || fromFiles) && board.creative?.model?.kind==='workshop'
    if((kind==='component' || beside) && held>=MAX_BOARDS) throw new Meteor.Error('opens-new',catalogFits('retro',{hasBoard:true,many:true,boards:held}).reason)
    if(kind!=='component' && !beside && board.creative || (board.userId!==this.userId && kind!=='component')) throw new Meteor.Error('unavailable',board.creative?'Open the interactive view to edit its behavior.':'Only the owner can add interactive behavior to this drawing.')
    const ai=(await Meteor.callAsync('workshops.account')).canGenerate
    // Notes asked for by number or name are drawn as they stand. A request that has to be thought
    // up is drafted by AI, counted by the meter (or on an install with AI turned on).
    // (a library entry comes as it is, whatever is attached: said below)
    if(attached && !ai && kind!=='component') throw await filesRefusal(await Meteor.userAsync()) ?? new Meteor.Error('draft-unavailable','Slatebox cannot read files on this server.')
    const direct=!attached && Boolean(noteRequest(message))
    // Too many notes at once, or markup in their words: say what to change.
    const problem=attached ? null : noteRequestProblem(message)
    if(problem) throw new Meteor.Error('invalid-turn',problem)
    // (its cards are the agent's to write: with none here, nothing is made that only looks like what was asked for)
    if(named && !named.alone && !ai) throw new Meteor.Error(...refusalErrorArgs(await noAgentFor(await Meteor.userAsync())))
    let literalWorkshop=Boolean(named?.alone && !attached)
    if(kind==='lanes' && !attached && !named) {
      try {workshopFromLaneBrief(message);literalWorkshop=true} catch {}
    }
    let generated=literalWorkshop && named ? boardAsWritten(named.columns,message) : undefined, drafted=false, guest=false, told=null
    // workshops.draft, and with files the same draft made from both. Read only once it is known that they may ask.
    const draftOf=async (brief,format) => {
      if(!attached) return Meteor.callAsync('workshops.draft',brief,format,undefined,shareId)
      try {return await messageFiles.open(rows,this.userId,async files=>{const made=await draftFromFiles({brief,format,files});told=files.files;return made})}
      catch(e) {throw asMeteorError(e)}
    }
    // Drafted from the words when an agent may draft for this person; a refusal the pay sheet answers, or the
    // wait past three drafts a minute, is said as it is. Null for any other failure, or with no agent.
    const fromWords=async()=>{
      // (a word the starter boards know makes its board at once; any other is the agent's, however short, in its own language)
      if(!ai || !attached && message.trim().length<10 && starterKnows(message)) return null
      try {return await draftOf(builderBrief(message),grid ? 'grid' : 'component')}
      catch(e) {
        if(e?.error==='busy' || e?.details?.pay || CREDIT_REFUSALS.includes(e?.error) || /^file-/.test(e?.error)) throw e
        // (a board started from the words alone would not hold what is in the file)
        if(attached) throw e
        console.warn('[nativeCanvas.preview] builder draft fell back to a starter:',e?.error || e?.message)
        return null
      }
    }
    // The one sentence that can only mean a tool's board needs no agent; any other is drafted, and the draft says whether what
    // goes on it is something only the person knows (own-facts.mjs). Then it comes with its lanes and no made-up cards, and
    // Keep puts their own items on it where a tool holds them (tool-boards).
    const lanesAsked=freeform || kind==='lanes' && !literalWorkshop && !direct
    let ofTool=lanesAsked && !named?.columns && matchToolBoard(message) ? describedBoard({tools:await connectedTools(this.userId),message}) : null, own=null
    if(ofTool) generated=ofTool.workshop
    else if(freeform) {
      // A draft that is no board of lanes, or none, starts the board here instead (builderBoard): a description
      // always makes a board.
      const made=await deciding(fromWords), asked=made.value
      own=made.own
      ofTool=own?.kind==='missing' && !grid ? describedBoard({tools:await connectedTools(this.userId),message,own,workshop:asked}) : null
      let repairs=[]
      if(ofTool) generated=ofTool.workshop
      else ({workshop:generated,drafted,repairs}=grid ? builderBoard(asked,message,{kind:'grid'}) : builderBoard(asked,message))
      if(repairs.length) console.info('[nativeCanvas.preview] builder draft repaired:',repairs.join('; '))
      if(asked && !ofTool && !drafted) console.warn('[nativeCanvas.preview] builder draft failed the quality gate; started from the words')
      // A visitor who is not signed in is told signing in lets the agent draft it (builderSaid).
      if(!drafted && !ofTool) guest=Boolean((await Meteor.users.findOneAsync(this.userId,{fields:{isAnonymous:1}}))?.isAnonymous)
    }
    // A launch plan, a pipeline or a budget is read from the person's own words, never drafted.
    if(kind==='board') {
      try {generated=businessBoardFromBrief(message)} catch(e) {throw new Meteor.Error('invalid-turn',e.message)}
    }
    if(!ofTool && !freeform && kind!=='board' && kind!=='component' && ai && !direct && !literalWorkshop && (attached || message.trim().length>=10 && !/[→]|->/.test(message)) && !existingDrawingRequest(board.nodes||[],message)) {
      // what was said since the last finished piece, whole; of the two newest that are done, a line as context
      const open=history.slice(history.findLastIndex(isDone)+1)
      const tail=history.slice(-2).filter(turn=>!open.includes(turn)).map(turn=>'Earlier request: '+turn.message.slice(0,120)+'\nKept: '+turn.reply.slice(0,180))
      const brief=board.options?.creationBrief
      if(brief && brief!==message) tail.unshift('Original brief: '+brief.replace(/[<>]/g,'').slice(0,160))
      // After sign-in, the one line the first run keeps about this person ("Works on: shipping by a date").
      const account=await Meteor.users.findOneAsync(this.userId,{fields:{isAnonymous:1,'profile.start':1}})
      const works=!account?.isAnonymous && worksOnLine(account?.profile?.start)
      if(works) tail.unshift(works)
      if(selection) tail.push('Selected on the canvas: the '+selection.kind+' “'+selection.label.replace(/[<>]/g,'')+'”')
      const room=MESSAGE_MAX-message.length-12
      // (the newest first, as many as fit whole, each with what the agent asked after it: the next one may be the answer; what does not fit is said)
      const lines=(whole===null ? open : [...open.filter(turn=>turn.message!==whole),{message:whole,reply:''}]).map(({message:theirs,reply})=>'Earlier: '+theirs+(asksBack(reply) ? '\nAsked: '+reply.slice(0,180) : ''))
      let left=room-tail.join('\n').length-LEFT_OUT.length-2, first=lines.length
      while(first>0 && lines[first-1].length+1<=left) {first-=1;left-=lines[first].length+1}
      tail.push(...(first>0 || open[0]?.cut==='long' ? [LEFT_OUT] : []),...lines.slice(first))
      const prompt=tail.length && room>40 ? tail.join('\n').slice(-room)+'\nRequest: '+message : message
      const made=await deciding(()=>named ? draftOf(boardBrief(prompt,named.columns),'component') : draftOf(prompt,kind==='lanes'?'lanes':'map'))
      generated=named ? asAsked(made.value,named,message) : made.value;own=made.own
      // steps of theirs that nobody gave are asked for, never drawn
      if(own?.kind==='missing' && kind!=='lanes') return {id,mode:'play',format:'map',provider:'ai',reply:own.say,...(told && {files:told}),labels:[],links:0,warnings:[],calls:[]}
      // (the columns they named stay: a board of a tool's own would come with others)
      if(own?.kind==='missing') ofTool=named?.columns ? {workshop:generated,source:exampleSource(generated,own),said:own.say} : describedBoard({tools:await connectedTools(this.userId),message,own,workshop:generated})
      if(ofTool) generated=ofTool.workshop
    }
    let draft
    try {draft=nativeCanvasDraft(board,message,id,generated,samples,ofTool ? {kind:'lanes'} : freeform || fromFiles || named ? {kind:grid ? 'grid' : whole===null || !generated?.kind ? 'lanes' : generated.kind==='grid' ? 'grid' : 'board'} : {})}
    catch(e){throw new Meteor.Error('invalid-turn',e.message)}
    // A new board, marked as made in the studio look: its preview is the board Keep adds (Workshop.look).
    if(draft.workshop) draft={...draft,workshop:studioBoard(draft.workshop)}
    const source=ofTool ? ofTool.source : own?.kind==='examples' && lanesAsked && !grid ? exampleSource(draft.workshop,own) : null
    if(source) draft={...draft,source}
    // A library launch plan launches on the day the request names (“… launching in March”), not on the sample's third Friday.
    if(draft.component) draft={...draft,workshop:datedLaunchPlan(draft.workshop,message)}
    // Beside the slate's boards: shown where Keep puts it (Keep places it again on the slate as it stands then).
    if(draft.component && held) draft={...draft,origin:componentPlacing(board,draft.workshop).origin}
    if(beside) draft=besideBoards(board,draft)
    // (one that is to land by itself is placed again on the slate as it is then: nativeCanvas.land)
    if(!lands && digest(await resolve(shareId,this.userId))!==base) throw changed()
    holding.hold(this.connection,KEY,{id,boardId:board._id,uid:this.userId,base,draft,smart:freeform,...(attached && {ofFile:true})})
    return {...shownOf(id,draft,(freeform ? drafted : generated && kind!=='board' && !literalWorkshop)?'ai':'direct'),
      ...(kind==='board' && {said:businessBoardSaid(draft.workshop)}),
      // A described smart component: what was made, and how it behaves (its rulebook's lines: a drafted board's lane
      // limits too, which it carries as capacities, not rules).
      ...(ofTool ? {said:`Added “${draft.workshop.title}”: ${draft.workshop.lanes.map(l=>l.label).join(', ')}.`,title:draft.workshop.title,rules:[],smart:true} : freeform && {said:builderSaid(draft.workshop,{drafted,guest,message}),title:draft.workshop.title,rules:rulebook().lines(draft.workshop),smart:true}),
      // that its cards are examples, or that their real ones are not there: above Keep, as a drawing says it (previewCheck)
      ...((ofTool || own?.say) && {warnings:[{rule:'own_facts',words:ofTool?.said ?? own.say}]}),
      ...(attached && {files:told ?? rows.map(({_id,name})=>({id:_id,name,used:false,say:`I added the board as it is. To use ${name}, say what to put on it.`}))})}
  })),
  // The previewed board a page shows, handed back by it (canvasConversation.bring).
  async 'nativeCanvas.bring'(shareId,seal) {
    const board=await resolve(shareId,this.userId)
    if(!holding.bring(this.connection,KEY,seal,{uid:this.userId,boardId:board._id})) return false
    const p=this.connection[KEY]
    return board.lastNativeCanvasProposal?.id===p.id ? 'kept' : digest(board)===p.base ? 'here' : 'stale'
  },
  // One step back from the last change to the previewed board: no request is spent.
  async 'nativeCanvas.unrevise'(shareId,id) {
    const board=await resolve(shareId,this.userId), p=holding.find(this.connection,KEY,id)
    if(!p) throw gone()
    if(!p.before || !canRevise(p,{id,uid:this.userId,boardId:board._id,base:digest(board)})) throw changed()
    holding.hold(this.connection,KEY,{...p.before})
    return true
  },
  async 'nativeCanvas.keep'(shareId,id) {
    const board=await resolve(shareId,this.userId)
    if(typeof id!=='string'||!/^[A-Za-z0-9]{17}$/.test(id)) throw changed()
    const before=keptBefore(board,id,this.userId)
    if(before) return before
    const p=holding.find(this.connection,KEY,id)
    if(!p) throw gone()
    if(p.id!==id || p.uid!==this.userId || p.boardId!==board._id || digest(board)!==p.base) throw changed()
    return put(this,{shareId,board,id,p})
  },
  // A board that was just made for an empty slate of theirs, on it: no Keep, one Undo (nativeCanvas.takeBack).
  // → { landed: what .keep answers, with seal } or { waits: what is shown of it } when something is on the slate by now.
  // seal: what .land answered of this board before, for one that was taken off and is put back (toPutBack).
  async 'nativeCanvas.land'(shareId,id,seal=null) {
    const board=await resolve(shareId,this.userId)
    if(typeof id!=='string'||!/^[A-Za-z0-9]{17}$/.test(id)) throw changed()
    const before=keptBefore(board,id,this.userId)
    if(before) {
      const one=arrivals.find(this.userId,id)
      return {landed:{...before,...(one && toPutBack(this,one))}}
    }
    if(seal!==null && !holding.find(this.connection,KEY,id)) holding.bring(this.connection,KEY,seal,{uid:this.userId,boardId:board._id})
    const p=holding.find(this.connection,KEY,id) ?? arrivals.find(this.userId,id)
    if(!p) throw gone()
    if(p.uid!==this.userId || p.boardId!==board._id) throw changed()
    return landed(this,{shareId,board,id,p})
  },
  // Undo of a board that landed by itself: the slate is as it was before it. Only while it is as it landed: once anybody
  // changed the board, taking it off would take their work with it.
  async 'nativeCanvas.takeBack'(shareId,id) {
    const board=await resolve(shareId,this.userId), latest=board.lastNativeCanvasProposal, last=landedBoard(latest)
    const boards=slateBoards(board), mine=last?.id===id && last.uid===this.userId
    if(typeof id==='string' && (mine ? !boards.some(item=>item.id===(last.boardId??MAIN_BOARD)) : !boards.length)) throw new Meteor.Error('gone','This board is off the slate already.')
    // (with another board beside it, it is one of theirs like any other: the slate would not be as it was before it)
    if(typeof id!=='string' || !mine || boards.length>1) throw new Meteor.Error('stale','Undo cannot take this board off any more.')
    const boardId=last.boardId??MAIN_BOARD, untouched=slate=>slateBoards(slate).find(item=>item.id===boardId)?.revision===0
    const refuse=()=>new Meteor.Error('changed-since','Somebody changed this board, so it stays.')
    if(!untouched(board)) throw refuse()
    try {
      await slateSaveCore.save({slateId:board._id,actor:{kind:'person',userId:this.userId},source:'undo',
        conditions:{userId:board.userId,orgId:board.orgId??null,'lastNativeCanvasProposal.id':latest.id,...sharedSaveConditions(board,this.userId)},
        build:current=>{
          if(!untouched(current) || slateBoards(current).length>1) throw Object.assign(new Error('changed'),{code:'save_refused'})
          const name=last.landed.name!==undefined && current.options?.name===slateBoards(current).find(item=>item.id===boardId).model.workshop.title ? {'options.name':last.landed.name} : {}
          const {board:_b,...others}=latest
          return {set:{lastNativeCanvasProposal:latest.id===id ? null : others,...name,...(boardId===MAIN_BOARD ? {creative:null,'options.workshopOrigin':null} : {[`boards.${boardId}`]:null,...(emptyFirstPlace(current) && {creative:null})}),...(current.options?.boardSource?.[boardId] && {['options.boardSource.'+boardId]:null})},inc:{nativeConversationRevision:1}}
        }})
    } catch(error) {
      if(error?.code==='save_refused') throw refuse()
      throw error
    }
    const stored=await resolve(shareId,this.userId)
    return {boardId,nativeConversationRevision:stored.nativeConversationRevision??0,name:stored.options?.name??null}
  },
}))
