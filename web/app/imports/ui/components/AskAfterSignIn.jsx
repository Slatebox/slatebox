import React from 'react'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import ConversationPanel from './ConversationPanel'
import SignInToAsk from './SignInToAsk'

/** Ask Slatebox's place for somebody who opened an edit link and is not signed in: one line, and Sign in, back to this slate after. */
export default function AskAfterSignIn({ shareId, onClose }) {
  return <ConversationPanel anchor="top" onClose={onClose}>
    <Box data-ask-after-sign-in="" sx={{ display: 'grid', justifyItems: 'start', gap: 1.5, pt: 1, pb: 2 }}>
      <Typography variant="body2">Sign in and Ask Slatebox changes this slate with you, in plain words.</Typography>
      <SignInToAsk shareId={shareId} />
    </Box>
  </ConversationPanel>
}
