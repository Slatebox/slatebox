import React from 'react'
import { ThemeProvider } from '@mui/material/styles'

// What went wrong is said in the theme's red, which is 2.6 to 1 on our dark panels; in dark mode it is this one here, over 5 to 1 on
// a panel and on what is said in it. For all that is inside, so no card has to know.
const RED = { main: '#f4b3ad', light: '#f8cdc9', dark: '#e58d85', contrastText: '#3b0d09' }
const readable = (outer) => (outer?.palette?.mode === 'dark' ? { ...outer, palette: { ...outer.palette, error: { ...outer.palette.error, ...RED } } } : outer ?? {})

export default function ReadableRed({ children }) {
  return <ThemeProvider theme={readable}>{children}</ThemeProvider>
}
