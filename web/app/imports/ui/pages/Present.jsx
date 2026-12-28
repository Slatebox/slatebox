import React, { useEffect, useState } from 'react'
import Container from '@mui/material/Container'
import { useParams } from '../router'
import Box from '@mui/material/Box'
import CssBaseline from '@mui/material/CssBaseline'
import { createTheme, ThemeProvider } from '@mui/material/styles'
import NotFound from './NotFound'
import PresentPublishedSlate from '../components/PresentPublishedSlate'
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
  // (its steps can stand up in 3D, where nothing would hide a note its board still hides)
  if (solidsHere() && content?.deck) content = await import('../../api/common/hidden-copy.mjs').then((m) => m.libraryContentAsShown(content))
  const presentation = libraryPlayRow(content)
  return presentation ? { presentation } : null
}

/** A library deck's Copy this, beside "Made with Slatebox" while it plays: its page's ?copy=1 (Open a copy, run once). */
export const libraryCopyPath = (item) => (item && item.kind !== 'course' ? `/library/${encodeURIComponent(item.slug || item.id)}?copy=1` : null)

/** The player's own frame: full bleed, in its own dark look (SharedPresent.jsx too). */
export function PresentFrame({ children }) {
  return (
    <Box
      sx={{
        display: 'flex',
        height: '100vh',
        overflow: 'hidden',
        position: 'fixed',
        width: '100%',
        top: 0,
        left: 0,
      }}
    >
      <CssBaseline />
      <ThemeProvider theme={theme}>
        <Container
          maxWidth={false}
          // Full bleed: a presentation's own canvas reaches every edge of the screen.
          disableGutters
          component="main"
          id="presentMain"
          sx={{
            width: '100%',
            height: '100vh',
            minHeight: '100vh',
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
    <PresentFrame>
      {slug
        ? <PresentPublishedSlate slateShareId={slug} load={libraryDeck} loadingLabel={label} copyTo={libraryCopyPath(libraryItem)}
            ending={libraryItem?.kind === 'presentation' ? ({ replay }) => <LibraryPlayEnd item={libraryItem} onReplay={replay} /> : null} />
        : <PresentPublishedSlate slateShareId={slateShareId} />}
    </PresentFrame>
  )
}
