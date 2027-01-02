import React, { useEffect, useState } from 'react'
import Container from '@mui/material/Container'
import { Link, useParams } from '../router'
import Box from '@mui/material/Box'
import CssBaseline from '@mui/material/CssBaseline'
import { createTheme, ThemeProvider } from '@mui/material/styles'
import NotFound from './NotFound'
import PresentPublishedSlate from '../components/PresentPublishedSlate'
import libraryApi from '../../api/client/library'
import readLibraryItem from '../components/library/libraryItemRead'
import { loadingLabel } from '../components/library/playLoading.mjs'
import { libraryPlayRow } from '../components/presentations/libraryPlay.mjs'
import { solidsHere } from '../../api/common/solids/flag.mjs'
import { LibraryPlayEnd } from '../components/library/LibraryNext'

const palette = {
  // the bar of a talk that wears no style (BasePresent.jsx): without it the bar was white, and its white arrows with it
  shell: {
    main: '#223e32',
  },
  primary: {
    main: '#121212',
  },
  error: {
    main: '#FF4C21',
  },
  secondary: {
    main: '#B76C0D',
  },
  info: {
    main: '#3265aa',
  },
  warning: {
    main: '#FFC021',
  },
  success: {
    main: '#1EE770',
  },
  mode: 'dark',
  background: {
    paper: '#121212',
  },
  grey: {
    800: '#000000',
    900: '#000000',
  },
}

const theme = createTheme({
  palette,
  components: {
    MuiAppBar: {
      styleOverrides: {
        root: {
          backgroundImage: 'none !important',
        },
      },
    },
    MuiDrawer: {
      styleOverrides: {
        paper: {
          backgroundImage: 'none !important',
        },
      },
    },
    MuiPaper: {
      styleOverrides: {
        root: {
          backgroundImage: 'none !important',
        },
      },
    },
    MuiSwitch: {
      styleOverrides: {
        switchBase: {
          '&.Mui-checked': {
            color: palette.secondary.main,
            '& + .MuiSwitch-track': {
              backgroundColor: palette.secondary.main,
            },
          },
        },
      },
    },
    MuiButton: {
      styleOverrides: {
        containedSecondary: {
          '&.presentButton': {
            '&:hover': {
              background: 'linear-gradient(45deg, #FFA500 30%, #FF8C00 90%)',
              boxShadow: '0 6px 12px 4px rgba(255, 140, 0, .6)',
              transform: 'translateY(-2px)',
            },
          },
        },
      },
    },
  },
})

/**
 * A library item's presentation, as it was published (/library/<slug>/play): the deck in its published version, played
 * as a published presentation is, with no copy made; a slate sent with its presentation (an infographic slate too)
 * plays as Present plays it in a copy (libraryPlayRow). → the presentations.forPlayer shape the player reads, or null.
 * The item is the one /play read to choose this player (libraryItemRead): its answer, not a second read.
 */
async function libraryDeck(slug) {
  const answer = await readLibraryItem(slug)
  let content = answer?.version?.content
  // (a smart component: its board as the server draws it, step by step)
  if (answer?.item?.kind === 'component') content = { deck: (await libraryApi.play({ itemId: answer.item.id })).presentation }
  // (its steps can stand up in 3D, where nothing would hide a note its board still hides)
  if (solidsHere() && content?.deck) content = await import('../../api/common/hidden-copy.mjs').then((m) => m.libraryContentAsShown(content))
  const presentation = libraryPlayRow(content)
  return presentation ? { presentation } : null
}

/** A library deck's Copy this, beside "Made with Slatebox" while it plays: its page's ?copy=1 (Open a copy, run once). */
export const libraryCopyPath = (item) => (item && item.kind !== 'course' ? `/library/${encodeURIComponent(item.slug || item.id)}?copy=1` : null)

/** Above the picture, never over it, for its author alone: the picture below is what visitors have. The way to publish is the presenter's own button. */
export const WaitingLine = ({ slateShareId }) => (
  <Box role="status" data-changes-wait sx={{ flex: 'none', display: 'flex', flexWrap: 'wrap', justifyContent: 'center', columnGap: 1.5, px: 2, py: 0.75, bgcolor: '#fff6d6', color: '#2b2410', fontSize: 14, lineHeight: '24px', textAlign: 'center' }}>
    <span>You have changes visitors don&apos;t see yet.</span>
    <Link to={`/canvas/${encodeURIComponent(slateShareId)}?present=1`} style={{ color: '#0b4f3a', fontWeight: 600 }}>Open it to publish them</Link>
  </Box>
)

/** The player's own frame: full bleed, in its own dark look (SharedPresent.jsx too). line: what stands above the picture, for its author. */
export function PresentFrame({ line = null, children }) {
  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        height: '100vh',
        overflow: 'hidden',
        position: 'fixed',
        width: '100%',
        top: 0,
        left: 0,
      }}
    >
      <CssBaseline />
      {line}
      <ThemeProvider theme={theme}>
        <Container
          maxWidth={false}
          // Full bleed: a presentation's own canvas reaches every edge of the screen.
          disableGutters
          component="main"
          id="presentMain"
          sx={{
            width: '100%',
            ...(line ? { flex: 1, minHeight: 0 } : { height: '100vh', minHeight: '100vh' }),
            position: 'relative',
            overflow: 'hidden',
          }}
        >
          {children}
        </Container>
      </ThemeProvider>
    </Box>
  )
}

export default function Present() {
  const { slateShareId, slug } = useParams()
  // what a screen reader hears while it loads: a library item says what it is (an infographic, a presentation)
  const [label, setLabel] = useState('Loading presentation')
  // a library presentation's item: its last step offers what comes next (LibraryNext.jsx LibraryPlayEnd)
  const [libraryItem, setLibraryItem] = useState(null)
  const [waits, setWaits] = useState(false)
  useEffect(() => setWaits(false), [slateShareId, slug])
  // (a page that shows it in a frame shows what its visitors get, and nothing of its author's)
  const line = waits && !slug && window.self === window.top
  useEffect(() => {
    if (!slug) return undefined
    let gone = false
    readLibraryItem(slug).then((answer) => {
      if (gone || !answer?.item) return
      setLabel(loadingLabel(answer.item))
      setLibraryItem(answer.item)
    }, () => {})
    return () => { gone = true }
  }, [slug])

  if (!slateShareId && !slug) {
    return <NotFound />
  }

  return (
    <PresentFrame line={line && <WaitingLine slateShareId={slateShareId} />}>
      {slug
        ? <PresentPublishedSlate slateShareId={slug} library={slug} load={libraryDeck} loadingLabel={label} copyTo={libraryCopyPath(libraryItem)}
            ending={libraryItem?.kind === 'presentation' ? ({ replay }) => <LibraryPlayEnd item={libraryItem} onReplay={replay} /> : null} />
        : <PresentPublishedSlate slateShareId={slateShareId} onWaits={setWaits} />}
    </PresentFrame>
  )
}
