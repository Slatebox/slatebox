import React from 'react'
import Button from '@mui/material/Button'
import { useNavigate } from '../router'
import { keepAskDraft } from '../../api/client/ask-draft.mjs'

/** Sign in, right under the words that ask for it: back on this slate after, with what was typed in the box (ask-draft.mjs). */
export default function SignInToAsk({ shareId, words = '' }) {
  const navigate = useNavigate()
  return <Button size="small" variant="contained" data-sign-in-to-ask="" sx={{ textTransform: 'none' }}
    onClick={() => { keepAskDraft(shareId, words); navigate(`/login?slate=${encodeURIComponent(shareId)}`) }}>Sign in</Button>
}
