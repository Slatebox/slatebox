import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { Link as RouterLink, useNavigate } from '../router'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import { useSetAtom } from 'jotai'
import { globalMessage } from '../jotai/atoms'
import { leftOutNotice } from '../../api/common/left-out.mjs'
import AppPage from '../common/AppPage'
import libraryApi from '../../api/client/library'
import { tellOfCopy } from '../components/library/gallery/galleryCopy.mjs'
import LibrarySyncCard from '../components/library/packages/LibrarySyncCard'
import { CLOUD_SIGN_IN_HOW, KIND_WORDS, PACKAGE_UI_KINDS, copyPath, hereLine, importErrorText, licenseName, signInLine, sourceLine } from '../components/library/packages/packageCopy.mjs'

/**
 * Get more from the Slatebox library (/library/more, a self-hosted server): every published smart component, slate,
 * presentation and course in the public Slatebox library, live from app.slatebox.com while getting more is on, else the
 * copy this server's image carries. Copy into my install brings one in as the person's own (a course: a project of
 * theirs to take or change), with its author and license kept on it.
 */
export default function LibraryMore() {
  const navigate = useNavigate()
  const notify = useSetAtom(globalMessage)
  const signedIn = useTracker(() => Boolean(Meteor.userId()) && !Meteor.user()?.isAnonymous)
  const [kind, setKind] = useState('')
  const [q, setQ] = useState('')
  const [asked, setAsked] = useState('')
  const [answer, setAnswer] = useState(null)
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(null)

  useEffect(() => {
    let live = true
    setAnswer(null)
    setProblem('')
    libraryApi.remoteCatalog({ ...(kind && { kind }), ...(asked && { q: asked }) }).then((next) => { if (live) setAnswer(next) }, (error) => {
      if (live) { setAnswer({ items: [] }); setProblem(error?.reason || 'The list could not be read.') }
    })
    return () => { live = false }
  }, [kind, asked])

  // a list holds 50 at a time: the next page is added below the ones shown
  async function more() {
    try {
      const next = await libraryApi.remoteCatalog({ ...(kind && { kind }), ...(asked && { q: asked }), cursor: answer.next })
      setAnswer((current) => ({ ...next, items: [...current.items, ...next.items] }))
    } catch (error) {
      setProblem(error?.reason || 'More could not be read.')
    }
  }

  async function copy(entry) {
    setBusy(entry.id)
    setProblem('')
    try {
      const made = await libraryApi.importPackage({ remote: { itemId: entry.id }, copy: true })
      const left = leftOutNotice(made)
      if (left) notify({ ...left, text: made.warnings.join(' ') })
      else tellOfCopy(made, notify)
      navigate(copyPath(made))
    } catch (error) {
      setProblem(importErrorText(error))
      setBusy(null)
    }
  }

  return (
    <AppPage
      title="Get more from the Slatebox library"
      subtitle="Smart components, slates, presentations and courses anyone can copy into this server. Your copy is yours, and it keeps its author and license."
      eyebrow={<Button component={RouterLink} to="/library" startIcon={<ArrowBackIcon />} size="small" sx={{ mb: 1 }}>Library</Button>}
    >
      <LibrarySyncCard />
      <Stack direction="row" spacing={1} sx={{ mb: 2, flexWrap: 'wrap', rowGap: 1 }} role="group" aria-label="Kind">
        <Chip label="All" color={kind ? 'default' : 'primary'} onClick={() => setKind('')} />
        {PACKAGE_UI_KINDS.map((one) => <Chip key={one} label={KIND_WORDS[one]} color={kind === one ? 'primary' : 'default'} onClick={() => setKind(one)} data-more-kind={one} />)}
      </Stack>
      <Box component="form" onSubmit={(event) => { event.preventDefault(); setAsked(q.trim()) }} sx={{ display: 'flex', gap: 1, mb: 2, maxWidth: 520 }}>
        <TextField size="small" fullWidth label="Search the Slatebox library" value={q} onChange={(event) => setQ(event.target.value)} />
        <Button type="submit" variant="outlined">Search</Button>
      </Box>
      {answer && <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }} data-more-source={answer.source}>{sourceLine(answer)}</Typography>}
      {problem && <Alert severity="warning" sx={{ mb: 2 }}>{problem}</Alert>}
      {!signedIn && <Alert severity="info" sx={{ mb: 2 }}>Sign in to copy items into this server.</Alert>}
      {answer === null && <Typography color="text.secondary">Loading…</Typography>}
      {answer && answer.items.length === 0 && <Typography color="text.secondary">Nothing matches.</Typography>}
      <Box component="ul" sx={{ listStyle: 'none', p: 0, m: 0, display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' } }}>
        {(answer?.items || []).map((entry) => {
          const here = hereLine(entry)
          const needsCloud = signInLine(entry, answer?.sync)
          return (
            <Box component="li" key={entry.id} sx={{ border: 1, borderColor: 'divider', borderRadius: 2, p: 2, display: 'grid', gap: 0.75 }} data-more-item={entry.id}>
              <Stack direction="row" spacing={0.75} sx={{ flexWrap: 'wrap', rowGap: 0.5 }}>
                <Chip size="small" label={KIND_WORDS[entry.kind] || entry.kind} />
                {entry.license && <Chip size="small" variant="outlined" label={licenseName(entry.license)} />}
              </Stack>
              <Typography variant="subtitle1" component="h2" sx={{ fontWeight: 600 }}>{entry.title}</Typography>
              {entry.summary && <Typography variant="body2">{entry.summary}</Typography>}
              <Typography variant="caption" color="text.secondary">{entry.author ? `By ${entry.author}. ` : ''}Version {entry.version}.</Typography>
              {here && <Typography variant="body2" color={entry.here.newer ? 'warning.main' : 'text.secondary'} data-more-here="">{here}</Typography>}
              {needsCloud && <Typography variant="body2" color="text.secondary" data-more-sign-in={entry.id}>{needsCloud} {CLOUD_SIGN_IN_HOW}</Typography>}
              <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
                <Button variant="contained" size="small" disabled={!signedIn || Boolean(busy) || Boolean(needsCloud)} onClick={() => copy(entry)} data-more-copy={entry.id}>
                  {busy === entry.id ? 'Copying…' : entry.here?.newer ? 'Copy the new version' : 'Copy into my install'}
                </Button>
                {entry.here && <Button size="small" component={RouterLink} to={`/library/${entry.here.itemId}`}>See the copy here</Button>}
              </Box>
            </Box>
          )
        })}
      </Box>
      {answer?.next && <Box sx={{ mt: 2 }}><Button variant="outlined" onClick={more} data-more-next="">Show more</Button></Box>}
    </AppPage>
  )
}
