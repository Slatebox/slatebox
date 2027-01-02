// A Copy button that always says what came of it. When the browser refuses the clipboard (no permission, not https, a
// frame), it says so, and the words to copy are selected: where they stand already (target, a ref to them), or shown
// under the button.
import React from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'

export const COPY_REFUSED = "Your browser didn't allow copying. It is selected: copy it yourself."

export default function CopyButton({ value, target = null, children = 'Copy', copied = 'Copied', ...props }) {
  const [state, setState] = React.useState('')
  const shown = React.useRef(null)
  const timer = React.useRef(null)
  React.useEffect(() => () => clearTimeout(timer.current), [])
  React.useEffect(() => {
    const words = target?.current || shown.current
    if (state === 'refused' && words) window.getSelection()?.selectAllChildren(words)
  }, [state, target])
  const copy = async () => {
    clearTimeout(timer.current)
    setState('')
    try {
      await navigator.clipboard.writeText(value)
      setState('copied')
      timer.current = setTimeout(() => setState(''), 2000)
    } catch {
      setState('refused')
    }
  }
  return (
    <>
      <Button size="small" {...props} onClick={copy}>{state === 'copied' ? copied : children}</Button>
      {state === 'refused' && (
        <Typography role="status" variant="caption" component="div" color="text.secondary" sx={{ flexBasis: '100%', gridColumn: '1 / -1' }} data-copy-refused="">
          {COPY_REFUSED}
          {!target && <Box component="code" ref={shown} sx={{ display: 'block', overflowWrap: 'anywhere', color: 'text.primary' }}>{value}</Box>}
        </Typography>
      )}
    </>
  )
}
