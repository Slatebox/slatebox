import React, { useEffect, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import CONSTANTS from '../../../api/common/constants'
import { KEPT_NAME_WORDS } from '../../../api/common/kept-name-words.mjs'
import { NAME_LETTERS, namePart, shownName } from '../../../api/common/person-name.mjs'
import { AccountActions, AccountSection, FinePrint, SPACE } from '../../common/AccountLayout'

const NOT_SAVED = 'Your name was not saved. Try again.'
const letters = { htmlInput: { maxLength: NAME_LETTERS } }

// Profile › Name: the person's own first and last name, saved with users.update. A name a class list or a company's
// directory keeps (users.nameKeptBy) is shown with where it comes from, and no field.
export default function YourName({ user }) {
  const [keptBy, setKeptBy] = useState(null)
  const [typed, setTyped] = useState({}) // only what was typed since the last save; the rest follows the account
  const [state, setState] = useState({ kind: '' }) // '' | saving | saved | missing | error
  const first = useRef(null)
  useEffect(() => {
    let open = true
    // no answer: the fields, and the server says it again when they save
    Meteor.callAsync(CONSTANTS.methods.users.nameKeptBy).catch(() => null).then((by) => { if (open) setKeptBy(by) })
    return () => { open = false }
  }, [])
  if (keptBy) {
    return (
      <AccountSection title="Name" data-your-name={keptBy}>
        <Typography sx={{ overflowWrap: 'anywhere' }}>{shownName(user) || 'No name yet'}</Typography>
        <FinePrint>{KEPT_NAME_WORDS[keptBy]}</FinePrint>
      </AccountSection>
    )
  }
  const value = (key) => typed[key] ?? namePart(user?.profile?.[key])
  const type = (key) => (event) => {
    const text = event.target.value
    setTyped((before) => ({ ...before, [key]: text }))
    if (state.kind !== 'saving') setState({ kind: '' })
  }
  const save = async (event) => {
    event.preventDefault()
    if (state.kind === 'saving') return
    const sent = { firstName: value('firstName'), lastName: value('lastName') }
    if (!namePart(sent.firstName)) {
      setState({ kind: 'missing' })
      first.current?.focus()
      return
    }
    setState({ kind: 'saving' })
    try {
      const answer = await Meteor.callAsync(CONSTANTS.methods.users.update, { userId: user._id, firstName: namePart(sent.firstName), lastName: namePart(sent.lastName) })
      if (!/successfully/.test(answer)) setState({ kind: 'error', text: typeof answer === 'string' ? answer : NOT_SAVED })
      else {
        // what was typed while it saved stays, and is not called saved
        setTyped((now) => Object.fromEntries(Object.entries(now).filter(([key, text]) => text !== sent[key])))
        setState({ kind: 'saved' })
      }
    } catch (error) {
      setState({ kind: 'error', text: error?.reason || NOT_SAVED })
    }
  }
  const missing = state.kind === 'missing'
  return (
    <AccountSection title="Name" data-your-name="own">
      <Box component="form" noValidate onSubmit={save} aria-label="Your name" sx={{ maxWidth: 480, mt: SPACE.tight }}>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
          <TextField id="your-first-name" label="First name" autoComplete="given-name" color="secondary" required fullWidth inputRef={first}
            value={value('firstName')} onChange={type('firstName')} error={missing} helperText={missing ? 'Type your first name.' : undefined} slotProps={letters} />
          <TextField id="your-last-name" label="Last name" autoComplete="family-name" color="secondary" fullWidth
            value={value('lastName')} onChange={type('lastName')} slotProps={letters} />
        </Box>
        <AccountActions sx={{ mt: SPACE.text }}>
          <Button type="submit" variant="outlined" color="secondary">{state.kind === 'saving' ? 'Saving…' : 'Save name'}</Button>
          <Typography role="status" variant="body2" color="text.secondary">{state.kind === 'saved' ? 'Saved.' : ''}</Typography>
        </AccountActions>
        {state.kind === 'error' && <Alert severity="error" variant="outlined" role="alert" sx={{ mt: SPACE.text }}>{state.text}</Alert>}
      </Box>
      <FinePrint>People you work with see this name.</FinePrint>
    </AccountSection>
  )
}
