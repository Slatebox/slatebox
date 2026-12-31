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
import { DOOR, firstMakes, groupLink, makeLink, makeOf } from '../../../api/common/make/list.mjs'
import { BARE } from '../../../api/common/make/bare.mjs'
import { pickedLine } from '../../../api/common/make/picked-line.mjs'
import { hasStarters } from '../../../api/common/make/kinds.mjs'
import { LOOK_WORDS, lookAsk, lookFor, lookOf } from '../../../api/common/make/ready-look.mjs'
import { space } from '../../common/AccountLayout'
import EnterpriseSlot from '../../common/EnterpriseSlot'
import MakeBox from './MakeBox'
import useChatFiles from '../useChatFiles'
import createAnonymousUser from '../../../api/client/createAnonymousUser'
import { startPage } from '../../../api/client/first-load.mjs'
import MakeGroups from './MakeGroups'
import { FOCUS, MakeTiles } from './MakeTile'
import useDoor, { doorHas } from './useDoor.mjs'
import useMaker from './useMaker.mjs'
import useShell from '../../pages/useShell.mjs'
import { readShell, samePlace, shellBox } from '../../pages/shellHandover.mjs'
import { lazy, lazyQuiet } from '../../common/guarded'

// The finished designs of a kind: fetched when a design is picked, never before.
const MakeStarters = lazy(() => import('./MakeStarters'))
MakeStarters.what = 'The ready-made designs'
// What stands finished in the library, to take or to copy: asked for once this page has drawn.
const Ready = lazyQuiet(() => import('./Ready'))
// the row's room (Ready.jsx ROOM), so nothing under it moves when it comes
const ROW_ROOM = { minHeight: { xs: 300, sm: 120 } }
// a filter's room, from the first paint until its finished ones are known: two rows of them, past the foot of the window
const GROUP_ROOM = { minHeight: { xs: 580, sm: 720 } }
const WAIT_MS = 3000
// the strip's: its heading and one row of boards (Boards.jsx)
const STRIP_ROOM = { minHeight: { xs: 200, sm: 232 } }
// what stands among the first choices already
const FIRST_IDS = firstMakes({ on: { designs: true, infographics: true } }).map(({ id }) => id)
// The finished pages to look through: fetched when they are asked for.
const ReadyGallery = lazy(() => import('./ReadyGallery'))
ReadyGallery.what = 'The finished pages'

export const DOOR_COLUMNS = { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(4, minmax(0, 1fr))' }
const SMALL_COLUMNS = { xs: 'repeat(2, minmax(0, 1fr))', sm: 'repeat(4, minmax(0, 1fr))', md: 'repeat(6, minmax(0, 1fr))' }
const newOne = { fontWeight: 800, fontSize: 18, lineHeight: '26px', letterSpacing: '-.015em', mb: 1.5 }
const quiet = { minHeight: 44, px: 1, borderRadius: 6, fontWeight: 600, color: 'text.secondary', '&:focus-visible': FOCUS }

/** act: { say, board, hand, empty, design } (useMaker.mjs, and the design picked). top: the buttons over the question. mine: their own tiles. */
export default function DoorPage({ search, text, setText, focusWords, returning, member, welcome, top, mine, act, onTalk, onImport, live, back = null, onLeave, shell = false, own = null, said = '', onTaken }) {
  const user = useTracker(() => Meteor.user({ fields: { 'profile.made': 1 } }), [])
  const inputRef = useRef(null)
  const [linked] = useState(() => makeLink(search, doorHas()))
  // what was pressed on the served page before this one was here (pages/useShell.mjs): the first drawing has it already
  const [early] = useState(() => { const served = shell ? shellBox() : null; return served ? readShell(served) : null })
  const picks = (row) => Boolean(row) && !['job', 'entry', 'picture', 'empty'].includes(row.opens)
  const first = early?.make ? makeOf(early.make) : linked
  const door = useDoor({ text, member: returning, user, group: back?.group ?? (early ? early.group ?? 'all' : groupLink(search)), tag: picks(first) ? first.id : null })
  const maker = useMaker({ door, text, inputRef, act })
  useShell({ on: shell, own, box: inputRef, said, text, setText,
    before: (read) => { const row = makeOf(read.make); if ((read.group ?? 'all') !== door.group) door.setGroup(read.group ?? 'all'); if ((picks(row) ? row.id : null) !== door.tag) door.setTag(picks(row) ? row.id : null) },
    send: (words, read) => maker.sent(words, picks(makeOf(read.make)) ? read.make : null),
    then: (read) => { samePlace(read); onTaken?.(); const row = makeOf(read.make); return row && !picks(row) ? () => maker.pick(row) : null } })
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
  const row = makeOf(door.tag)
  // looking through the finished pages: by the button, by saying so ("Show me your newsletters"), or by a link (?look=news)
  const [looking, setLooking] = useState(() => { try { const id = new URLSearchParams(search).get('look'); return id === null ? null : lookOf(id)?.id ?? 'news' } catch { return null } })
  const look = (family) => { door.setTag(null); setLooking(family ?? 'news') }
  useEffect(() => { if (door.tag) setLooking(null) }, [door.tag])
  // with files it is a message like any other, in the conversation beside a new slate
  const submit = () => {
    const batch = files.take(), asked = batch ? null : lookAsk(text)
    if (batch) return act.hand({ make: door.tag, text: text.trim(), files: batch })
    if (!asked) return maker.submit()
    maker.clear(); setText(''); return look(asked.family)
  }
  const lookLine = text.trim() ? LOOK_WORDS.worded : LOOK_WORDS.line
  const family = row?.opens === 'design' ? lookFor(row.id) : null
  const designs = row?.opens === 'design' && (hasStarters(row.id) || Boolean(family))
  const status = maker.asked?.question ?? (row ? (door.read.line && text.trim() ? door.read.line : pickedLine(row)) : door.line ?? '')
  // Enter opens an empty slate for somebody who has been here: the box has the keyboard, but on a phone it would only cover the page
  const [desk] = useState(() => { try { return window.matchMedia('(min-width: 900px) and (pointer: fine)').matches } catch { return false } })
  const [drawn, setDrawn] = useState(false)
  useEffect(() => { let timer; const frame = requestAnimationFrame(() => { timer = setTimeout(() => setDrawn(true)) }); return () => { cancelAnimationFrame(frame); clearTimeout(timer) } }, [])
  // its own parts are asked for by now: the canvas may come (first-load.mjs startLine)
  useEffect(() => { if (drawn) startPage.stands() }, [drawn])
  // Under a filter what stands below the finished ones comes once they are known, or known to be none, so it never moves. A read
  // that takes longer holds it back no more, and the room stays as it is.
  const [came, setCame] = useState(null), filter = designs || looking || door.group === 'all' ? null : door.group
  const come = (known) => setCame((was) => (was?.filter === filter ? was : { filter, known }))
  useEffect(() => { if (!filter) return undefined; const timer = setTimeout(() => come(false), WAIT_MS); return () => clearTimeout(timer) }, [filter]) // eslint-disable-line react-hooks/exhaustive-deps
  const here = !filter || came?.filter === filter
  // a library with nothing for the row gives its room back, where that is below the window and nothing in sight moves
  const rowRoom = useRef(null), [bare, setBare] = useState(false)
  const none = () => { if (rowRoom.current?.getBoundingClientRect().top >= window.innerHeight) setBare(true) }
  // a link to a card, or on to the library: what stands here is kept for the way back
  const leave = (event) => { if (event.target.closest?.('a[href]')) onLeave?.({ text, group: door.group }) }
  const boards = filter === 'boards', rows = boards ? door.rows.filter(({ opens }) => BARE.includes(opens)) : door.rows, lone = rows.length === 1
  const kinds = row ? [row.id] : door.kinds, enter = row ? row.id : door.enter
  // to all the boards: the page goes back up to its filters, and the keyboard with it
  const toBoards = () => { door.setGroup('boards'); requestAnimationFrame(() => { window.scrollTo(0, 0); document.querySelector('[data-make-group="boards"]')?.focus({ preventScroll: true }) }) }
  const line = welcome ? `Welcome, ${welcome}. ${DOOR.line}` : member ? DOOR.memberLine : DOOR.line
  return <Box onClickCapture={leave} sx={{ display: 'contents' }}>
    {top}
    <Typography component="h1" variant="h2" sx={{ fontWeight: 800, letterSpacing: '-.035em', lineHeight: 1.05, fontSize: { xs: 34, sm: 48, md: 60 } }}>{DOOR.question}</Typography>
    <Typography sx={{ color: 'text.secondary', fontSize: { xs: 17, sm: 20 }, mt: space.text, mb: space.block, maxWidth: 640 }}>{line}</Typography>
    <MakeBox big text={text} onText={setText} row={row} files={files} over={over} onClear={maker.clear} onSubmit={submit} ready={maker.ready || files.items.length > 0} inputRef={inputRef} focus={!early && (focusWords || Boolean(linked) || (returning && desk))}
      input={{ 'data-first-text': '', ...(onTalk ? {} : { 'data-start-talk': '' }) }} />
    <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 2, rowGap: 1, mt: space.group, mb: space.text, minHeight: 32 }}>
      <MakeGroups big group={designs || looking ? null : door.group} onGroup={(id) => { if (designs) maker.clear(); setLooking(null); door.setGroup(id) }} has={door.has} />
      {/* (while it says nothing it takes no line of its own on a phone) */}
      <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1, minWidth: 0, '&:not(:has(> :not(:empty)))': { position: 'absolute' } }}>
        <Typography role="status" aria-live="polite" data-make-line="" sx={{ fontSize: 15, fontWeight: 600, color: 'primary.main' }}>{status}</Typography>
        {maker.asked?.need === 'day' && <Button size="small" variant="outlined" data-make-skip="" onClick={maker.skip} sx={{ borderRadius: 5 }}>{DOOR.noDate}</Button>}
      </Box>
    </Box>
    {drawn && !designs && !looking && <React.Suspense fallback={null}><Ready part="fits" text={door.said} kind={door.read.kinds[0] ?? null} /></React.Suspense>}
    {looking && !designs ? <Box component="section" aria-label={LOOK_WORDS.title} data-make-looking="">
      <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 2, mb: space.text }}>
        <Typography sx={{ fontSize: 15, color: 'text.secondary' }}>{lookLine}</Typography>
        <Button data-make-back="" onClick={() => setLooking(null)} sx={quiet}>{LOOK_WORDS.back}</Button>
      </Box>
      <React.Suspense fallback={<Box sx={{ minHeight: 320 }} />}><ReadyGallery key={looking} family={looking} big cols={DOOR_COLUMNS} gap={1.5} onPick={(one) => maker.design({ ...one, text })} /></React.Suspense>
    </Box> : designs
      ? <Box component="section" aria-label={`${row.label} designs`} data-make-designs="">
        {hasStarters(row.id) && <><Typography sx={{ fontSize: 15, color: 'text.secondary', mb: space.text }}>Pick one and change anything. Your words go on as you type.</Typography>
        <React.Suspense fallback={<Box sx={{ minHeight: 320 }} />}><MakeStarters make={row.id} text={text} big cols={DOOR_COLUMNS} gap={1.5} onPick={(one) => maker.design({ ...one, make: row.id, text })} onDraw={maker.submit} /></React.Suspense></>}
        {family && <>
          {hasStarters(row.id) && <Typography component="h2" sx={{ fontWeight: 700, fontSize: 18, mt: space.group }}>{LOOK_WORDS.title}</Typography>}
          <Typography sx={{ fontSize: 15, color: 'text.secondary', mb: space.text }}>{lookLine}</Typography>
          <React.Suspense fallback={<Box sx={{ minHeight: 320 }} />}><ReadyGallery family={family} only make={row.id} big cols={DOOR_COLUMNS} gap={1.5} onPick={(one) => maker.design({ ...one, text })} /></React.Suspense>
        </>}
      </Box>
      : door.group === 'all' ? <>
        <MakeTiles big label={DOOR.question} rows={door.rows} on={kinds} enter={enter} last={door.last} cols={DOOR_COLUMNS} gap={1.5} onPick={maker.pick} />
        <Box sx={{ mt: space.block, ...STRIP_ROOM }}>{drawn && <React.Suspense fallback={null}><Ready part="strip" here={FIRST_IDS} onAll={toBoards} onPick={maker.pick} /></React.Suspense>}</Box>
        <Box ref={rowRoom} data-ready-room={bare ? 'none' : 'kept'} sx={{ mt: space.block, ...(!bare && ROW_ROOM) }}>{drawn && <React.Suspense fallback={null}><Ready part="row" onNone={none} /></React.Suspense>}</Box>
      </> : <>
        <Typography component="h2" sx={newOne}>{DOOR.fresh}</Typography>
        <MakeTiles big small={!lone} wide={lone} label={DOOR.fresh} rows={rows} on={kinds} enter={enter} last={door.last} cols={lone ? 'minmax(0, 1fr)' : SMALL_COLUMNS} gap={lone ? 1.5 : { xs: 1, sm: 1.5 }} onPick={maker.pick} />
        <Box sx={{ mt: space.block, ...(!(here && came?.known) && GROUP_ROOM) }}>{drawn && <React.Suspense fallback={null}><Ready key={door.group} part={door.group} onKnown={() => come(true)} text={door.said} on={kinds} enter={enter} onPick={maker.pick} /></React.Suspense>}</Box>
      </>}
    <Box data-under-ready="" sx={{ display: here ? 'contents' : 'none' }}>
      <Box sx={{ mt: space.section, '&:empty': { display: 'none' } }}>{mine}</Box>
      <Box component="nav" aria-label={DOOR.have} sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 1, mt: space.group, ml: 0 }}>
        <Typography component="span" sx={{ fontSize: 15, fontWeight: 600, mr: 1 }}>{DOOR.have}</Typography>
        {onImport && <Button data-start-import="" onClick={onImport} sx={quiet}>{DOOR.import}</Button>}
        <Button data-start-picture="" onClick={() => act.hand({ make: 'picture', text: '' })} sx={quiet}>{DOOR.picture}</Button>
        <Button data-start-look="" onClick={() => { look(null); window.scrollTo?.({ top: 0 }) }} sx={quiet}>{LOOK_WORDS.button}</Button>
        {!returning && <Button data-start-empty="" onClick={act.empty} sx={quiet}>{makeOf('empty').label}</Button>}
        {onTalk && <Button data-start-talk="" onClick={onTalk} sx={quiet}>Talk it through with Slatebox</Button>}
      </Box>
      <Box sx={{ mt: space.group }}><EnterpriseSlot name="start.live" onOpen={live.onOpen} sx={live.sx} /></Box>
    </Box>
  </Box>
}
