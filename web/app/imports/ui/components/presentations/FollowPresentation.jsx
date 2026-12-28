import React, { useEffect, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import { useAtom } from 'jotai'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import BasePresent from './BasePresent'
import prepareSlateSurface, { stageFollowsHidden } from './prepareSlateSurface'
import { cssUrl } from './presentationBackground.mjs'
import { reconcileViewpoints } from './buildFallbackPresentation.mjs'
import { workshopScenes } from './workshopScenes.mjs'
import { ledAgain, stageCopy } from './stageCopy.mjs'
import { useCleanStage } from './useCleanStage.js'
import { currentPresentation } from '../../jotai/atoms'
import { solidsHere } from '../../../api/common/solids/flag.mjs'
import { isBakedDeck, playableDeck } from './presentationBake.mjs'
import { boardStyleOf, isTrivialLayout } from './presentationPlan.mjs'
import MadeWithSlatebox from '../MadeWithSlatebox'
import { SoundButton } from './SoundButton'
import useTalkSound from './useTalkSound'
import { useStageHold } from '../../../api/client/release-hold.mjs'
import { showMadeWith } from '../../../api/common/made-with.mjs'

/** A followed talk without a style, on the live canvas: 3D is on (liveDeckLook). */
const plainStage = (deck) => Boolean(deck.stage && !deck.direction?.steps && !isBakedDeck(deck.deck) && solidsHere())

/**
 * Following a live presentation: the presenter's sequence (`deck`), played over this person's own
 * drawing of the same slate, at the viewpoint the presenter is on (`step`; -1 is the whole slate).
 * The follower does not steer: no controls, keys or swipes. What they do have is the slate's sound, where its owner turned
 * it on: silent and lit until they press it, for them alone. `sound`: the address this page has the slate by, `projectKey`:
 * the project's link it was opened by; without an address (a recorded walkthrough, which has a voice) there is none.
 */
export default function FollowPresentation({ slate, deck, step, workshop, sound = null, projectKey = null }) {
  const { hooks, talk, step: soundStep } = useTalkSound({ shareId: sound && slate?.shareId, address: sound, projectKey })
  const containerRef = useRef(null)
  useStageHold()
  const [presentation, setPresentation] = useAtom(currentPresentation)
  const stageJSON = useCleanStage(presentation.slateJSON, slate)
  const [failed, setFailed] = useState(false)
  // "Made with Slatebox" (made-with.mjs) for a follower from outside the slate's team; not for its owner or team.
  const viewer = useTracker(() => ({ userId: Meteor.userId(), orgId: Meteor.user()?.orgId ?? null, loading: Boolean(Meteor.userId() && !Meteor.user()) }))
  const madeWith = showMadeWith({
    surface: 'follow', loading: viewer.loading,
    isOwner: Boolean(viewer.userId && viewer.userId === slate?.userId),
    sameTeam: Boolean(viewer.orgId && viewer.orgId === slate?.orgId),
  })
  useEffect(() => {
    let active = true
    // The lanes the presenter's deck frames are drawn before this drawing is taken.
    const lanes = [...new Set(deck.viewpoints.flatMap(point => point.nodeIds).filter(id => id.startsWith('lane-')))]
    prepareSlateSurface(slate, { drawn: lanes, workshop }).then(surface => {
      const scenes = workshopScenes(workshop)
      if (!active) return
      const said = ledAgain(slate, deck)
      if (surface.backgroundImage && containerRef.current) {
        containerRef.current.style.backgroundImage = cssUrl(surface.backgroundImage)
        containerRef.current.style.backgroundSize = 'cover'
      }
      // A deck with a look plays on a live canvas over this person's copy of the slate, as the
      // presenter's does: a worn style is on the slate itself; the player draws nothing of its own.
      // So does one without a style where the presenter's is there too, 3D being on (deck.stage: liveDeckLook).
      const looks = isBakedDeck(deck.deck) || Boolean(deck.direction?.steps) || Boolean(deck.stage && solidsHere())
      let copy = null
      copy = looks ? stageCopy(slate) : null
      let styled = null
      if (copy) {
        // (one without a style writes none of its words on the stage: they stand over it, below, and a phone shows each step whole, as over the drawing)
        const viewpoints = plainStage(deck) ? said.viewpoints.map((point) => ({ ...point, camera: { ...point.camera, fitFrame: true } })) : said.viewpoints
        try { styled = playableDeck({ deck: deck.deck, viewpoints, slateJSON: copy }) } catch { styled = null }
      }
      setPresentation(previous => ({
        ...previous,
        isAnalyzing: false, isPlaying: false, currentView: -1,
        autoplayOnPublish: false, isEmbedded: false, playOnHover: false, showNarrative: true,
        slateSVG: surface.svg, orientData: surface.orient, presentationData: surface.layout,
        presentationName: said.name,
        slateJSON: copy,
        deckLook: styled && copy ? { deck: styled, ...(plainStage(deck) && { stage: true }) } : null,
        // The deck as the presenter plays it; cards that moved since are framed where they are now.
        viewpoints: styled && copy ? styled.steps : reconcileViewpoints(said.viewpoints, surface.layout, scenes, { keep: true }),
        // A board's deck over the drawing is dressed in its deck's style, as the presenter's is (BasePresent boardDress).
        boardStyle: !(styled && copy) && scenes.length && !isTrivialLayout(surface.layout) ? boardStyleOf(slate?.options?.style) : null,
      }))
    }, () => { if (active) setFailed(true) })
    return () => {
      active = false
      setPresentation(previous => ({ ...previous, slateSVG: null, slateJSON: null, deckLook: null, boardStyle: null, orientData: null, presentationData: null, viewpoints: [], currentView: -1 }))
    }
  }, [slate, deck])

  // A board answered during the talk shows the note it kept back until then, as on the presenter's stage.
  const boardsNow = useRef(workshop)
  boardsNow.current = workshop
  useEffect(() => stageFollowsHidden(slate, setPresentation, { boards: () => boardsNow.current }), [slate])

  useEffect(() => { soundStep(step, deck.viewpoints.length) }, [step, deck, soundStep])

  if (failed) return <Typography role="alert" sx={{ p: 3 }}>This slate could not be drawn for the presentation. Leave and follow again.</Typography>
  return <>
    <BasePresent containerRef={containerRef} stageJSON={stageJSON} viewIndex={step} captions={plainStage(deck) || null} showControls={false} isEditable sound={hooks} />
    {talk?.sound.on && <Box data-follow-sound data-over-stage sx={{ position: 'absolute', left: { xs: 8, sm: 12 }, bottom: { xs: 8, sm: 12 }, zIndex: 12, borderRadius: '50%', bgcolor: 'rgba(0,0,0,.42)', color: '#fff' }}><SoundButton talk={talk} /></Box>}
    <MadeWithSlatebox surface="follow" show={madeWith} placement="bottom-right" tone="dark" zIndex={11} />
  </>
}
