import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { goals, roles } from '../../api/common/onboarding-interests.mjs'
import { privacySignal } from '../../api/common/privacy-signal.mjs'

export function InterestFields({ value, onChange, disabled }) {
  return <Box sx={{display:'grid',gap:1.25}}>
    {[['role','Which role fits you best?',roles],['goal','What do you want to do first?',goals]].map(([key,label,choices])=>
      <Box key={key} component="label" sx={{display:'grid',gap:.5,minWidth:0}}>
        <Typography component="span" variant="subtitle2">{label}</Typography>
        <Box component="select" aria-label={label} value={value[key] || ''} disabled={disabled}
          onChange={e=>onChange({...value,[key]:e.target.value})}
          sx={{font:'inherit',fontSize:16,color:'text.primary',bgcolor:'background.paper',border:1,borderColor:'divider',
            width:'100%',minWidth:0,height:44,px:1,borderRadius:1,'&:focus-visible':{outline:'2px solid',outlineColor:'primary.main'}}}>
          <option value="">Choose one (optional)</option>
          {Object.entries(choices).map(([id,text])=><option key={id} value={id}>{text}</option>)}
        </Box>
      </Box>)}
  </Box>
}

export function ProfileInterests({ id }) {
  const [value,setValue] = useState(null)
  const [status,setStatus] = useState('')
  useEffect(()=>{
    let active = true
    if (id && !privacySignal()) Meteor.callAsync('tips.interests').then(v=>{
      if (active && Meteor.userId() === id) setValue(v)
    }).catch(()=>{})
    return ()=>{ active = false }
  },[id])
  if (!value || privacySignal()) return null
  const busy = status === 'saving'
  async function save(input) {
    if (busy || Meteor.userId() !== id || privacySignal()) return
    setStatus('saving')
    try {
      const result = await Meteor.callAsync('tips.interests', input)
      if (!result) throw Error()
      setValue(result)
      setStatus(result.role || result.goal ? 'Preferences saved.' : 'Preferences cleared.')
    } catch { setStatus('Couldn’t save your preferences. Try again.') }
  }
  return <Box component="section" sx={{my:2.5,maxWidth:460}}>
    <Typography component="h2" variant="h6">Your Slatebox goals</Typography>
    <Typography variant="body2" sx={{mb:1.5}}>These optional answers help us understand who uses Slatebox and choose examples for email tips. Your email subscription stays the same.</Typography>
    <InterestFields value={value} disabled={busy} onChange={v=>{setValue(v);setStatus('')}} />
    <Box sx={{display:'flex',gap:1,mt:1,flexWrap:'wrap'}}>
      <Button size="small" variant="outlined" disabled={busy} onClick={()=>save(value)}>Save preferences</Button>
      <Button size="small" disabled={busy} onClick={()=>save({})}>Clear answers</Button>
    </Box>
    <Typography role="status" variant="body2">{busy ? 'Saving…' : status}</Typography>
  </Box>
}
