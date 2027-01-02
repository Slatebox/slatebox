// Our mark and Sign in, over the start page's question (pages/FirstSlate.jsx), for a visitor and a guest. They stand where the
// served page has them (server/first-load/new-shell.mjs TOP_STYLE), so nothing moves when the app takes over.
import React from 'react'
import { Link as RouterLink } from '../../router'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import { MARK, START_TOP, keepSignInWords, signInHref } from '../../../api/common/start-top.mjs'

const ring = { outline: '3px solid', outlineColor: 'primary.main', outlineOffset: '2px' }

export function StartMark() {
  return <Box component="a" href={START_TOP.home} data-start-top="home" sx={{ display: 'flex', alignItems: 'center', gap: 1, minHeight: 44, mr: 'auto', borderRadius: 1,
    color: 'text.primary', textDecoration: 'none', fontSize: 23, fontWeight: 800, letterSpacing: '-.055em', lineHeight: 1.5, '&:focus-visible': ring }}>
    <svg viewBox={MARK.box} width="31" height="31" fill={MARK.fill} aria-hidden="true"><path d={MARK.path} /></svg>{START_TOP.brand}
  </Box>
}

/** words(): what stands in the box as it is pressed. search: this page's address. */
export function StartSignIn({ search, words }) {
  return <Button component={RouterLink} to={signInHref(search)} data-start-top="sign-in" onClick={() => keepSignInWords(globalThis.localStorage, globalThis.sessionStorage, words())}
    sx={{ minHeight: 44, minWidth: 0, px: 1.5, mr: -1.5, borderRadius: 6, fontSize: 15, fontWeight: 600, lineHeight: 1.5, letterSpacing: 0, color: 'text.secondary', '&:focus-visible': ring }}>{START_TOP.signIn}</Button>
}
