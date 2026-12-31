/* eslint-disable prefer-destructuring */
/* eslint-disable one-var */
/* eslint-disable no-nested-ternary */
/* eslint-disable react/no-array-index-key */
/* eslint-disable consistent-return */
/* eslint-disable no-underscore-dangle */
/* eslint-disable no-restricted-syntax */
import React, { useState, useEffect, useRef } from 'react'
import useCanvasTheme from '../common/useCanvasTheme'
import { Meteor } from 'meteor/meteor'
import ReplayIcon from '@mui/icons-material/Replay'
import Button from '@mui/material/Button'
import Box from '@mui/material/Box'
import IconButton from '@mui/material/IconButton'
import Typography from '@mui/material/Typography'
import Tooltip from '@mui/material/Tooltip'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useAtom, useAtomValue, useSetAtom } from 'jotai'

import BasePresent from './presentations/BasePresent'
import MadeWithSlatebox from './MadeWithSlatebox'
import CONSTANTS from '../../api/common/constants'
import slateReportsApi from '../../api/client/slateReports'
import { useNavigate } from '../router'
import { currentPresentation, isMobileOrTouchDevice } from '../jotai/atoms'
import { playerCanPlay, publishedLook } from './presentations/libraryPlay.mjs'
import { publishedBoardStyle } from './presentations/presentationPlan.mjs'
import { pageDeck } from './presentations/designPlay.mjs'
import { stepOf } from './presentations/presentationSteps.mjs'
import { PHONE_QUERY, phoneAskShown } from './presentations/presenterBar.mjs'
import { PlayLoading } from './SlateLoading'
import { SoundButton } from './presentations/SoundButton'
import useTalkSound from './presentations/useTalkSound'
import { rememberSound, soundMemory } from './presentations/soundLoader.mjs'
import { PLAY_BG, PLAY_INK } from './library/playLoading.mjs'
import { plainBackground } from '../../api/common/svg-values.mjs'
import { solidsHere } from '../../api/common/solids/flag.mjs'
import { slateReportsHere } from '../../api/common/slate-reports/offer.mjs'
import { REPORT_PARAM, useReportSlate } from './report/ReportSlate'

// load: where the deck comes from (default: the slate's published presentation); a library item's Play hands in its own.
const publishedDeck = (slateShareId) => Meteor.callAsync(CONSTANTS.methods.presentations.forPlayer, { slateShareId, asPublished: true })

// loadingLabel: what a screen reader hears while it loads (a library item says what it is: "Loading infographic")
// ending({ replay }): what the bar shows on the deck's last step once the viewer gets there (a library item's next
// step, LibraryNext.jsx LibraryPlayEnd); nothing by default.
// own: a change of theirs that waits for Keep, played to themselves (PlayPreview.jsx): no mark, no way to somewhere else.
// onWaits(true): whoever opened it is its author, and it has changes its visitors don't see yet (Present.jsx says so).
// copyTo: a library deck's Copy this, beside "Made with Slatebox" (Present.jsx libraryCopyPath); none for a slate's own.
// copyLabel: its words (a shared link's: Make your own copy). oneAsk: that and the mark are one chip on a wide screen too. help: what to do when there is nothing to play.
export default function PresentPublishedSlate({ slateShareId, surfaceId = 'presentMain', load = publishedDeck, loadingLabel = 'Loading presentation', ending = null, copyTo = null, copyLabel = undefined, oneAsk = false, help = 'Ask the presenter for a published presentation link.', own = false, onWaits = null, library = null }) {
  const refMethods = useRef(null)
  const containerRef = useRef(null)
  const [curPresentation, setCurPresentation] = useAtom(currentPresentation)
  // Report (server/slate-reports; off until the setting is on): on a slate's own deck. A library item has its own page.
  const report = load === publishedDeck && slateReportsHere() ? { key: slateShareId, presenting: true } : null
  // Report beside an embed opens the presentation here with the form up (?report=1)
  const asked = useReportSlate(report || { key: slateShareId })
  useEffect(() => { if (report && new URLSearchParams(window.location.search).get(REPORT_PARAM) === '1') asked.open() }, [])
  const navigate = useNavigate()
  const [showFooter, setShowFooter] = useState(false)
  const [unavailable, setUnavailable] = useState(false)
  // The published slate's background, as it was published: one nobody chose follows the viewer's
  // mode, as the slate's own canvas does (canvasTheme.mjs). A styled deck keeps its style's backdrop
  // and ink in both modes: no theming.
  const [published, setPublished] = useState(null)
  // the slate's own sound (docs/presentation-sound.md): silent until this viewer presses Play, and it can always be muted; a library item
  // (`library`: its slug) has the one Slatebox gave it. A presentation with a timetable brings its own music: two would play at once, so
  // the slate's waits until that is known.
  const { hooks: soundHooks, talk: talkSound, step: soundStep, listen } = useTalkSound({ shareId: load === publishedDeck && published && !published.timed ? slateShareId : null, library: published?.timed ? null : library })
  // the stage has drawn its first step (BasePresent onReady): until then the Slatebox mark waits on the player's ground
  const [drawn, setDrawn] = useState(false)
  // the stage could not start (LiveStage's alert says so): the mark gives way to it, never covers it
  const [stageFailed, setStageFailed] = useState(false)
  // a presentation with a timetable plays by it (presentations/timed/): { Player, row, opensSlate }
  const [timed, setTimed] = useState(null)
  useCanvasTheme(() => (published && !published.styled ? document.getElementById(surfaceId) : null), () => published?.background, [published, surfaceId])
  const [, baseUrl] = useState(Meteor.settings.public.baseUrl)
  // On a phone the deck's asks (Made with Slatebox, Copy this, Create your own) are one chip, from step 3 or at the end
  // (presenterBar.mjs phoneAskShown): the first steps have the screen to themselves.
  const phone = useMediaQuery(PHONE_QUERY)
  const askShown = !phone || phoneAskShown(stepOf(curPresentation.currentView, curPresentation.viewpoints, { live: Boolean(published?.styled) }))
  // (a page alone has no steps to wait for, and no bar to keep clear of)
  const onePage = published?.pages === 1

  const mobileOrTouch =
    /(android|bb\d+|meego).+mobile|avantgo|bada\/|blackberry|blazer|compal|elaine|fennec|hiptop|iemobile|ipad|iphone|ipod|iris|kindle|lge |maemo|midp|mmp|mobile.+firefox|netfront|opera m(ob|in)i|palm( os)?|phone|p(ixi|re)\/|plucker|pocket|psp|series40|symbian|treo|up\.browser|up\.link|vodafone|wap|windows (ce|phone)|xda|xiino/i.test(
      navigator.userAgent
    ) || 'ontouchend' in document

  const playsBySteps = () => { setTimed(null); setPublished((was) => was && { ...was, timed: false }) }
  useEffect(() => {
    let active = true
    setUnavailable(false)
    async function fetchPresentations() {
      const startTime = Date.now()
      const pinned = await load(slateShareId)
      console.log('ms taken to fetch presentation', Date.now() - startTime)
      if (!active) return
      const pinnedPrezi = pinned?.presentation
      // Only a deck (its viewpoints and the drawing or the slate they frame) can be played.
      const styled = publishedLook(pinnedPrezi)
      // A design is looked at page by page: one page has no steps at all (not where a library item's next step ends it).
      const paged = styled && !ending ? pageDeck(pinnedPrezi, { upright: window.matchMedia?.(`${PHONE_QUERY} and (orientation: portrait)`).matches }) : null
      if (paged) styled.deck = paged
      if (!playerCanPlay(pinnedPrezi)) {
        // its slate may be closed while it is checked (server/slate-reports): that page says so
        const checking = report && await slateReportsApi.closed({ key: slateShareId, presenting: true }).catch(() => null)
        if (!active) return
        if (checking) navigate(`/checking/${slateShareId}?present=1`, { replace: true })
        else setUnavailable(true)
        return
      }
      if (pinned.waits) onWaits?.(true)
      // set the background color of the Container to match the background color of the slate
      let bg = plainBackground(pinnedPrezi.background) || '#19241e'
      if (mobileOrTouch && bg.match(/linear-|radial-/)) {
        const parts = bg.split('(')
        if (parts.length > 1) {
          const innerParts = parts[1].split(',')
          if (innerParts.length > 0) {
            const middleIndex = Math.floor(innerParts.length / 2)
            bg = innerParts[middleIndex]
          }
        }
      }
      // A deck on a live canvas sits on its slate's own background (read from the slate).
      document.getElementById(surfaceId).style.background = styled ? styled.background || bg : bg
      setPublished({ background: pinnedPrezi.background, styled: Boolean(styled), pages: paged?.steps.length ?? 0, words: pinnedPrezi.stepWords === true, timed: Boolean(styled && pinnedPrezi.timetable) })
      // (its player is fetched for it alone; one that doesn't come, or not in time, and it plays by its steps)
      if (styled && pinnedPrezi.timetable) {
        const player = await Promise.race([import('./presentations/timed/TimedPlayer').catch(() => null), new Promise((late) => { setTimeout(late, 8000) })])
        if (!active) return
        if (player?.timedOf(pinnedPrezi)) setTimed({ Player: player.default, row: pinnedPrezi, opensSlate: pinned.opensSlate === true }); else playsBySteps()
      }

      console.log(
        'got control controls',
        pinned.presentationMenuBgColorKey,
        pinned.presentationControlsColorKey
      )

      setCurPresentation((prev) => ({
        ...prev,
        isAnalyzing: false,
        slateSVG: pinnedPrezi.svg,
        orientData: pinnedPrezi.orientData,
        presentationData: pinnedPrezi.presentationData,
        presentationName: paged ? String(pinnedPrezi.name ?? '').replace(/ — automatic$/, '') : pinnedPrezi.name,
        slateJSON: styled ? pinnedPrezi.slateJSON : null,
        deckLook: styled ? { deck: styled.deck, ...(styled.stage && { stage: true }) } : null,
        // A board's deck plays dressed in the presenter's style, as published (presentationPlan publishedBoardStyle).
        boardStyle: styled ? null : publishedBoardStyle(pinnedPrezi.boardStyle),
        viewpoints: styled ? styled.deck.steps : pinnedPrezi.viewpoints,
        autoplayOnPublish: (paged?.steps.length !== 1 && pinnedPrezi.autoplayOnPublish) ?? false,
        isEmbedded: pinnedPrezi.isEmbedded ?? false,
        showControls: !pinnedPrezi.isEmbedded,
        playOnHover: pinnedPrezi.playOnHover ?? false,
        isPublic: pinnedPrezi.isPublic ?? false,
        // The deck's own setting: a dynamic deck saved without narrative stays without it.
        showNarrative: (!paged && pinnedPrezi.showNarrative) ?? false,
        presentationMenuBgColorKey: pinned.presentationMenuBgColorKey,
        presentationControlsColorKey: pinned.presentationControlsColorKey,
        logoUrl: pinned.logoUrl,
      }))
    }
    fetchPresentations().catch(() => { if (active) setUnavailable(true) })
    return () => { active = false }
  }, [slateShareId, surfaceId])

  // Function to handle mouse enter (hover start)
  const handleMouseEnter = () => {
    if (!curPresentation.playOnHover) {
      setShowFooter(true)
    }

    if (curPresentation.playOnHover) {
      setCurPresentation((prev) => ({
        ...prev,
        isPlaying: true,
        currentView: prev.currentView + 1,
      }))
      // console.log('going next', curPresentation.currentView)
      refMethods.current.handleNavigate('next', { playing: true })
    }
  }

  // Function to handle mouse leave (hover end)
  const handleMouseLeave = () => {
    if (!curPresentation.playOnHover) {
      setShowFooter(false)
    }
    // Apply dimming when mouse leaves and playOnHover is set
    if (curPresentation.playOnHover) {
      // Reset the transform to show the entire SVG
      // refMethods.current.setInitTransform()

      // stop playing
      setCurPresentation((prev) => ({
        ...prev,
        isPlaying: false,
      }))
    }
  }

  if (unavailable && own) return <Box role="status" sx={{ mx: 'auto', mt: '18vh', maxWidth: 480, px: 2 }}><Typography variant="h4" component="h1">Nothing to play yet</Typography><Typography sx={{ mt: 1 }}>Go back and look at it on the slate.</Typography></Box>
  if (unavailable) return <Box sx={{ mx: 'auto', mt: '18vh', maxWidth: 480 }}>
    <Typography variant="h4" component="h1">Presentation unavailable</Typography>
    <Typography sx={{ mt: 1 }}>{help}</Typography>
  </Box>

  // the last step of a deck of more than one, once drawn: the page's ending (a library item's next step). In the bar, where
  // it covers nothing of the step; over the stage, as before, where 3D is not turned on.
  const atLast = ending && drawn && published && curPresentation.viewpoints?.length > 1 && curPresentation.currentView === curPresentation.viewpoints.length - 1
  if (timed) return <>
    {!drawn && <PlayLoading label={loadingLabel} bg={PLAY_BG} ink={PLAY_INK} fixed={false} zIndex={12} />}
    <timed.Player row={timed.row} slateHref={timed.opensSlate ? `/canvas/${slateShareId}` : null} ending={ending}
      onReady={() => setDrawn(true)} onFailed={() => { playsBySteps(); setDrawn(false) }}
      muted={load === publishedDeck && soundMemory(slateShareId)?.muted === true} onSound={(on) => { if (load === publishedDeck) rememberSound(slateShareId, { muted: !on }) }} onClose={() => (window.history.length > 1 ? window.history.back() : window.location.assign('/'))} />
    <MadeWithSlatebox surface={curPresentation.isEmbedded ? 'embed' : 'present'} placement="present" at={{ right: 12, top: 12 }} tone="dark" zIndex={11} copyTo={copyTo} one={phone} />
  </>
  return (
    <>
      {curPresentation.autoplayOnPublish && (
        <>
          {!curPresentation.isEmbedded && (
            <Box
              sx={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                margin: '0 auto',
                width: 'fit-content',
                zIndex: 10,
                display: 'flex',
                alignItems: 'center',
                gap: (theme) => theme.spacing(2), // Add gap between elements
                backgroundColor: 'white',
                paddingRight: (theme) => theme.spacing(3),
                paddingLeft: (theme) => theme.spacing(3),
                paddingTop: (theme) => theme.spacing(0.5),
                paddingBottom: (theme) => theme.spacing(0.5),
                borderBottomLeftRadius: '12px',
                borderBottomRightRadius: '12px',
                boxShadow: (theme) => theme.shadows[2],
              }}
            >
              <Button
                href="https://app.slatebox.com"
                target="_blank"
                color="secondary"
                variant="outlined"
                rel="noopener noreferrer"
                size="small"
                sx={{
                  color: '#666',
                  fontSize: '0.8rem',
                  minWidth: 'auto',
                  padding: '4px 8px',
                  textTransform: 'none',
                  '&:hover': {
                    color: '#000',
                    backgroundColor: 'rgba(0, 0, 0, 0.04)',
                  },
                }}
              >
                {Meteor.user() ? 'Dashboard →' : 'Create your own →'}
              </Button>
              <Typography
                variant="h6"
                sx={{
                  color: '#000',
                  fontSize: '1.2rem',
                  fontWeight: 500,
                }}
              >
                {curPresentation.currentView + 1} /{' '}
                {curPresentation.viewpoints.length}
              </Typography>
              {talkSound?.sound.on && <SoundButton talk={talkSound} color="#333333" />}
              {curPresentation.currentView ===
                curPresentation.viewpoints.length - 1 && (
                <Tooltip title="Restart">
                  <IconButton
                    sx={{
                      marginLeft: (theme) => theme.spacing(1),
                      height: '13px',
                      width: '13px',
                    }}
                    onClick={() => {
                      refMethods.current.handleRestart()
                    }}
                    color="primary"
                  >
                    <ReplayIcon />
                  </IconButton>
                </Tooltip>
              )}
            </Box>
          )}
          {/* Existing footer code */}
          <Box
            sx={{
              position: 'absolute',
              bottom: 0,
              left: 0,
              right: 0,
              overflow: 'hidden',
              height: '1000px',
              zIndex: 9,
            }}
            onMouseEnter={handleMouseEnter}
            onMouseLeave={handleMouseLeave}
          />
          {/* The last step's Restart (the mark in the corner says Made with Slatebox). */}
          {curPresentation.currentView === curPresentation.viewpoints.length - 1 && (
          <Box
            className="footer-slide"
            sx={{
              position: 'absolute',
              bottom: -2,
              left: 0,
              right: 0,
              margin: '0 auto',
              width: 'fit-content',
              zIndex: 10,
              display: 'flex',
              alignItems: 'center',
              gap: (theme) => theme.spacing(1),
              backgroundColor: 'white',
              paddingRight: (theme) => theme.spacing(2),
              paddingLeft: (theme) => theme.spacing(2),
              paddingTop: (theme) => theme.spacing(0.1),
              paddingBottom: (theme) => theme.spacing(0.1),
              borderTopLeftRadius: '12px',
              borderTopRightRadius: '12px',
              boxShadow: (theme) => theme.shadows[2],
            }}
            onMouseEnter={() => setShowFooter(true)}
            onMouseLeave={() => setShowFooter(false)}
          >
              <Tooltip title="Restart">
                <IconButton
                  sx={{
                    height: '13px',
                    width: '13px',
                    cursor: 'pointer',
                  }}
                  onClick={() => {
                    refMethods.current.handleRestart()
                  }}
                  color="primary"
                >
                  <ReplayIcon />
                </IconButton>
              </Tooltip>
          </Box>
          )}
        </>
      )}
      {!solidsHere() && !curPresentation.autoplayOnPublish && atLast && ending({ replay: () => refMethods.current?.handleRestart?.() })}
      {!(drawn && published) && !stageFailed && <PlayLoading label={loadingLabel} bg={PLAY_BG} ink={PLAY_INK} fixed={false} zIndex={12} />}
      {/* "Made with Slatebox" (made-with.mjs): a published presentation is shared with whoever opens it. */}
      {!own && <MadeWithSlatebox surface={curPresentation.isEmbedded ? 'embed' : 'present'} show={Boolean(published) && (askShown || onePage)}
        placement={curPresentation.isEmbedded ? 'bottom-right' : 'present'} at={phone && !curPresentation.isEmbedded ? { right: 8, bottom: `var(--sb-mark-foot, ${onePage ? 12 : 84}px)` } : null}
        tone="dark" zIndex={11} report={report} copyTo={copyTo} copyLabel={copyLabel} one={phone || (oneAsk && Boolean(copyTo) && 'small')} />}
      {asked.view}
      <BasePresent
        ref={refMethods}
        containerRef={containerRef}
        baseUrl={baseUrl}
        showFooter={showFooter}
        presentationMenuBgColorKey={curPresentation.presentationMenuBgColorKey}
        presentationControlsColorKey={
          curPresentation.presentationControlsColorKey
        }
        showControls={!curPresentation.autoplayOnPublish && !onePage}
        pages={published?.pages ?? 0}
        captions={curPresentation.deckLook?.stage || (published?.words ? null : false)}
        ending={own ? <></> : atLast && solidsHere() ? ending({ replay: () => refMethods.current?.handleRestart?.() }) : null}
        onReady={() => setDrawn(true)}
        onFailed={() => setStageFailed(true)}
        sound={soundHooks}
        onPlay={listen}
        onViewChange={(step) => soundStep(step, curPresentation?.viewpoints?.length ?? 0)}
        renderViewerControls={talkSound?.sound.on ? () => <SoundButton talk={talkSound} color={curPresentation.presentationControlsColorKey || 'common.white'} /> : undefined}
      />
    </>
  )
}
