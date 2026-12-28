// An infographic's preview counts, and where it is charged is charged, once it was sent to its person (server/metering/
// unmade-limit.mjs). So the server only says that it is there (tellShown), and sends it when the page asks for it: when
// somebody can look at it. One that was canceled, or whose tab was closed or never looked at, is never asked for and is charged
// to nobody.
import {Meteor} from 'meteor/meteor'

/** Nobody will keep this preview of Ask Slatebox (Discard, or Cancel while it was prepared): what it holds goes back now. */
export function dropCanvasPreview(shareId,via,id) {
  // Nothing waits for it: left alone, it comes back by itself within half an hour.
  if(via==='canvasConversation' && id) Meteor.callAsync('canvasConversation.discard',shareId,id).catch(()=>{})
}

// How often a page nobody looks at asks itself whether anybody still waits for the answer.
const AWAY_MS=1000
/** Once somebody looks at this tab. → false when nobody waits for the answer any more (here) */
const lookedAt=here=>new Promise(done=>{
  let timer=null
  const look=()=>{
    const wanted=here()
    if(wanted && document.visibilityState==='hidden') return
    clearInterval(timer);document.removeEventListener('visibilitychange',look);done(wanted)
  }
  document.addEventListener('visibilitychange',look)
  timer=setInterval(look,AWAY_MS)
  look()
})

/**
 * answer: canvasConversation.preview's. → the preview to show, with charged: the words above Keep when showing it was charged.
 * Any other answer as it is, and so is one nobody waits for any more (here() false): the caller drops it by its id.
 * aloud: a voice session tells its person at once, whoever looks at the tab.
 */
export default async function shownPreview(shareId,answer,{here=()=>true,aloud=false}={}) {
  if(!answer?.tellShown) return answer
  if(!(aloud ? here() : await lookedAt(here))) return answer
  try {
    return await Meteor.callAsync('canvasConversation.shown',shareId,answer.id)
  } catch(error) {
    dropCanvasPreview(shareId,'canvasConversation',answer.id)
    throw error
  }
}
