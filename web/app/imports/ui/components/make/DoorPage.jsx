// "What should we make?" as a page: /new for a first visit and for New slate (pages/FirstSlate.jsx draws it when designs are on,
// with its own ways to make a board, to talk and to open a tile). The question and the box stand where the served page's do
// (server/first-load/new-shell.mjs), the choices are the list's (make/list.mjs), and a design that is picked shows finished
// pages in the person's own words under the box as they type. Theme tokens only.
import React, { useEffect, useRef, useState } from 'react'
import { useTracker } from 'meteor/react-meteor-data'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { DOOR, groupLink, makeLink, makeOf } from '../../../api/common/make/list.mjs'
import { saidSize, sizeOf } from '../../../api/common/design/sizes.mjs'
import { hasStarters } from '../../../api/common/make/kinds.mjs'
import { space } from '../../common/AccountLayout'
import EnterpriseSlot from '../../common/EnterpriseSlot'
import QuickRuns from '../learn/QuickRuns'
import MakeBox from './MakeBox'
import useChatFiles from '../useChatFiles'
import createAnonymousUser from '../../../api/client/createAnonymousUser'
import MakeGroups from './MakeGroups'
import { MakeTiles } from './MakeTile'
import useDoor, { doorHas } from './useDoor.mjs'
import useMaker from './useMaker.mjs'
import { lazy } from '../../common/guarded'

// The finished designs of a kind: fetched when a design is picked, never before.
const MakeStarters = lazy(() => import('./MakeStarters'))
MakeStarters.what = 'The ready-made designs'

export const DOOR_COLUMNS = { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' }
const quiet = { minHeight: 44, px: 1, borderRadius: 6, fontWeight: 600, color: 'text.secondary' }

/** act: { say, board, hand, empty, design } (useMaker.mjs, and the design picked). top: the buttons over the question. mine: their own tiles. */
export default function DoorPage({ search, text, setText, focusWords, returning, member, welcome, top, mine, act, onTalk, onImport, onLibrary, live }) {
  const user = useTracker(() => Meteor.user({ fields: { 'profile.made': 1 } }), [])
  const inputRef = useRef(null)
  const [linked] = useState(() => makeLink(search, doorHas()))
  const door = useDoor({ text, member: returning, user, group: groupLink(search), tag: linked && !['job', 'entry', 'picture', 'empty'].includes(linked.opens) ? linked.id : null })
  const maker = useMaker({ door, text, inputRef, act })
  // a file needs somebody to belong to: a visitor becomes a guest with the first one
  const files = useChatFiles({ before: async () => { if (!Meteor.userId()) await createAnonymousUser() } })
  // a file let go anywhere on the page goes with what they ask for: beside the box, the browser would open it in place of the page
  const [over, setOver] = useState(false), add = useRef(null)
  add.current = files.add
  useEffect(() => {
    const held = (event) => [...(event.dataTransfer?.types ?? [])].includes('Files')
    const hold = (event) => { if (held(event)) { event.preventDefault(); setOver(true) } }
    const leave = (event) => { if (!event.relatedTarget) setOver(false) }
    const drop = (event) => { setOver(false); if (event.defaultPrevented || !held(event)) return; event.preventDefault(); add.current([...event.dataTransfer.files]) }
    const all = { dragover: hold, dragleave: leave, drop }
    for (const [name, does] of Object.entries(all)) window.addEventListener(name, does)
    return () => { for (const [name, does] of Object.entries(all)) window.removeEventListener(name, does) }
  }, [])
  // with files it is a message like any other, in the conversation beside a new slate
  const submit = () => { const batch = files.take(); if (batch) act.hand({ make: door.tag, text: text.trim(), files: batch }); else maker.submit() }
  const row = makeOf(door.tag)
  const designs = row?.opens === 'design' && hasStarters(row.id)
  const size = row && sizeOf(row.page)
  const status = maker.asked?.question ?? (row ? (door.read.line && text.trim() ? door.read.line : size ? `${saidSize(size)}. Change the size any time.` : row.hint ? `For example: ${row.hint}` : '') : door.line ?? '')
  // Enter opens an empty slate for somebody who has been here: the box has the keyboard, but on a phone it would only cover the page
  const [desk] = useState(() => { try { return window.matchMedia('(min-width: 900px) and (pointer: fine)').matches } catch { return false } })
  const line = welcome ? `Welcome, ${welcome}. ${DOOR.line}` : member ? DOOR.memberLine : DOOR.line
  return <>
    {top}
    <Typography component="h1" variant="h2" sx={{ fontWeight: 800, letterSpacing: '-.035em', lineHeight: 1.05, fontSize: { xs: 34, sm: 48, md: 60 } }}>{DOOR.question}</Typography>
    <Typography sx={{ color: 'text.secondary', fontSize: { xs: 17, sm: 20 }, mt: space.text, mb: space.block, maxWidth: 640 }}>{line}</Typography>
    <MakeBox big text={text} onText={setText} row={row} files={files} over={over} onClear={maker.clear} onSubmit={submit} ready={maker.ready || files.items.length > 0} inputRef={inputRef} focus={focusWords || Boolean(linked) || (returning && desk)}
      input={{ 'data-first-text': '', ...(onTalk ? {} : { 'data-start-talk': '' }) }} />
    <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 2, rowGap: 1, mt: space.group, mb: space.text, minHeight: 32 }}>
      <MakeGroups big group={designs ? null : door.group} onGroup={(id) => { if (designs) maker.clear(); door.setGroup(id) }} has={door.has} />
      <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1, minWidth: 0 }}>
        <Typography role="status" aria-live="polite" data-make-line="" sx={{ fontSize: 15, fontWeight: 600, color: 'primary.main' }}>{status}</Typography>
        {maker.asked?.need === 'day' && <Button size="small" variant="outlined" data-make-skip="" onClick={maker.skip} sx={{ borderRadius: 5 }}>{DOOR.noDate}</Button>}
      </Box>
    </Box>
    {designs
      ? <Box component="section" aria-label={`${row.label} designs`} data-make-designs="">
        <Typography sx={{ fontSize: 15, color: 'text.secondary', mb: space.text }}>Pick one and change anything. Your words go on as you type.</Typography>
        <React.Suspense fallback={<Box sx={{ minHeight: 320 }} />}><MakeStarters make={row.id} text={text} big cols={DOOR_COLUMNS} gap={1.5} onPick={(one) => maker.design({ ...one, make: row.id, text })} onDraw={maker.submit} /></React.Suspense>
      </Box>
      : <>
        <MakeTiles big label={DOOR.question} rows={door.rows} on={row ? [row.id] : door.kinds} enter={row ? row.id : door.enter} last={door.last} cols={DOOR_COLUMNS} gap={1.5} onPick={maker.pick} />
        {door.group === 'all' && !door.all && <Box sx={{ display: 'flex', justifyContent: 'center', mt: space.text }}><Button data-make-everything="" onClick={door.seeAll} sx={quiet}>{DOOR.everything}</Button></Box>}
      </>}
    <Box sx={{ mt: space.section }}>{mine}<QuickRuns surface="start" /></Box>
    <Box component="nav" aria-label={DOOR.have} sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 1, mt: space.group, ml: 0 }}>
      <Typography component="span" sx={{ fontSize: 15, fontWeight: 600, mr: 1 }}>{DOOR.have}</Typography>
      {onImport && <Button data-start-import="" onClick={onImport} sx={quiet}>{DOOR.import}</Button>}
      <Button data-start-picture="" onClick={() => act.hand({ make: 'picture', text: '' })} sx={quiet}>{DOOR.picture}</Button>
      <Button onClick={onLibrary} sx={quiet}>Browse all boards</Button>
      {!returning && <Button data-start-empty="" onClick={act.empty} sx={quiet}>{makeOf('empty').label}</Button>}
      {onTalk && <Button data-start-talk="" onClick={onTalk} sx={quiet}>Talk it through with Slatebox</Button>}
    </Box>
    <Box sx={{ mt: space.group }}><EnterpriseSlot name="start.live" onOpen={live.onOpen} sx={live.sx} /></Box>
  </>
}
