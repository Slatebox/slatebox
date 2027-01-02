import React, { useEffect } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import Typography from '@mui/material/Typography'
import { prefetchLibrary } from './library/libraryBus'
import { stripPicks } from './library/picks'
import { agentInk } from '../../api/common/agent-colors.mjs'
import { plainColor } from '../../api/common/svg-values.mjs'

// What stands in the tray under Ask Slatebox's message box (Tools): groups of things to pick, each with its name over it.
// Loaded the first time the tray is open.

export function Group({ label, action = null, children }) {
  return <Box role="group" aria-label={label} sx={{ mb: 1.5, '&:last-child': { mb: 0 } }}>
    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight: 24, mb: .5 }}>
      <Typography component="h3" sx={{ fontSize: 12, fontWeight: 700, color: 'text.secondary' }}>{label}</Typography>{action}
    </Box>
    {children}
  </Box>
}
const chips = { display: 'flex', flexWrap: 'wrap', gap: .75 }
/** One thing to pick. rest: its own marks for tests and links. */
function Pick({ label, onClick, color, disabled = false, ...rest }) {
  return <Button size="small" variant="outlined" disabled={disabled} onClick={onClick} {...rest}
    sx={{ borderRadius: 5, px: 1.5, py: .25, minHeight: 32, fontWeight: 500, textAlign: 'left', textTransform: 'none', color: color ? theme => agentInk(color, theme.palette.mode === 'dark') ?? plainColor(color, 'text.primary') : 'text.primary', borderColor: 'divider', '&:hover': { borderColor: 'primary.main' }, '@media (max-width:999.98px)': { minHeight: 44 } }}>{label}</Button>
}

/**
 * groups: [{ label, picks: [{ label, onClick, color?, … }] }], in order; one with nothing in it is left out.
 * add: { empty, hasBoard, onAdd(id), onBrowse } the three pictures of "Add to this slate", or null. after: groups under them.
 * children: what stands first (the kinds of an empty slate).
 */
export default function AskTools({ groups = [], add = null, after = [], children = null }) {
  useEffect(() => { if (add) prefetchLibrary() }, [Boolean(add)])
  const shown = (list) => list.filter((group) => group?.picks?.length).map((group) => <Group key={group.label} label={group.label}><Box sx={chips}>{group.picks.map((pick) => <Pick key={pick.label} {...pick} />)}</Box></Group>)
  return <>
    {children}
    {shown(groups)}
    {add && <Group label="Add to this slate" action={<Button size="small" data-browse-all="" onClick={add.onBrowse} sx={{ mr: -.75 }}>Browse all</Button>}>
      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(5.2em, 1fr))', gap: .75 }}>
        {stripPicks(add).map(([id, name]) => <ButtonBase key={id} aria-label={'Add ' + name} data-add-entry={id} onClick={() => add.onAdd(id)}
          sx={{ display: 'flex', flexDirection: 'column', alignItems: 'stretch', justifyContent: 'flex-start', gap: .5, p: .75, minWidth: 0, minHeight: 44, border: 1, borderColor: 'divider', borderRadius: 2.5, textAlign: 'left', '&:hover': { borderColor: 'primary.main' }, '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main' } }}>
          <img src={'/library/' + id + '-still.svg'} alt="" style={{ display: 'block', width: '100%', height: 36, objectFit: 'contain' }} />
          <Box component="span" sx={{ fontSize: 12, fontWeight: 600, lineHeight: 1.25 }}>{name}</Box>
        </ButtonBase>)}
      </Box>
    </Group>}
    {shown(after)}
  </>
}
