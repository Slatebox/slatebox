// Connect your agent (MCP): this install's /mcp address and how Claude Code, Claude, ChatGPT and Cursor add it, in the
// same words Ask Slatebox answers with (connect-agent-sheet.mjs). Mounted once in Main.jsx; opened from the slate menu and
// the canvas menu (connectAgentOpen), guests included. Full screen on a phone.
import React from 'react'
import { useAtom } from 'jotai'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import IconButton from '@mui/material/IconButton'
import Link from '@mui/material/Link'
import Typography from '@mui/material/Typography'
import CloseIcon from '@mui/icons-material/Close'
import { connectAgentOpen } from '../jotai/atoms'
import { CONNECT_AGENT_WORDS, connectAgentSheet } from '../../api/common/connect-agent-sheet.mjs'
import usePhoneView from '../common/usePhoneView'

function CopyRow({ value, label }) {
  const [copied, setCopied] = React.useState(false)
  const copy = async () => {
    try { await navigator.clipboard.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 2000) } catch { /* the text stays selectable */ }
  }
  return (
    <Box sx={{ display: 'flex', alignItems: 'stretch', gap: 1, mt: 0.75 }}>
      <Box component="code" sx={{ flex: 1, minWidth: 0, px: 1.25, py: 1, borderRadius: 1, bgcolor: 'action.hover', fontSize: 13,
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', overflowWrap: 'anywhere', userSelect: 'all' }}>{value}</Box>
      <Button variant="outlined" size="small" onClick={copy} aria-label={`${CONNECT_AGENT_WORDS.copy} ${label}`} sx={{ minWidth: 72, minHeight: 44 }}>
        {copied ? CONNECT_AGENT_WORDS.copied : CONNECT_AGENT_WORDS.copy}
      </Button>
    </Box>
  )
}

export default function ConnectAgentSheet() {
  const [open, setOpen] = useAtom(connectAgentOpen)
  const phone = usePhoneView()
  if (!open) return null
  const sheet = connectAgentSheet(window.location.origin)
  const close = () => setOpen(false)
  return (
    <Dialog open onClose={close} fullWidth maxWidth="sm" fullScreen={phone} aria-labelledby="connect-agent-title" data-connect-agent-sheet="">
      <DialogTitle id="connect-agent-title" sx={{ pr: 7 }}>
        {CONNECT_AGENT_WORDS.title}
        <IconButton aria-label="Close" onClick={close} sx={{ position: 'absolute', right: 8, top: 8, width: 44, height: 44 }}><CloseIcon /></IconButton>
      </DialogTitle>
      <DialogContent>
        <Typography variant="body2" sx={{ mb: 2 }}>{sheet.intro}</Typography>
        <Typography variant="subtitle2" component="h3">{CONNECT_AGENT_WORDS.address}</Typography>
        <CopyRow value={sheet.url} label={CONNECT_AGENT_WORDS.address} />
        <Typography variant="subtitle2" component="h3" sx={{ mt: 2.5 }}>{CONNECT_AGENT_WORDS.oneClick}</Typography>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 0.75 }} data-connect-agent-one-click="">
          {sheet.oneClick.map((item) => (
            <Button key={item.id} variant="contained" disableElevation href={item.href} data-connect-agent-install={item.id} sx={{ minHeight: 44 }}>
              {item.label}
            </Button>
          ))}
        </Box>
        <Typography variant="body2" sx={{ color: 'text.secondary', mt: 0.75 }}>{CONNECT_AGENT_WORDS.oneClickHint}</Typography>
        <Box component="ul" sx={{ listStyle: 'none', p: 0, m: 0, mt: 2.5, display: 'grid', gap: 2 }}>
          {sheet.steps.map((step) => (
            <Box component="li" key={step.label} data-connect-agent-step={step.label}>
              <Typography variant="subtitle2" component="h3">{step.label}</Typography>
              {step.copy === step.text
                ? <CopyRow value={step.copy} label={step.label} />
                : (
                  <>
                    <Typography variant="body2" sx={{ color: 'text.secondary', overflowWrap: 'anywhere' }}>{step.text}</Typography>
                    {step.link && (
                      <Button variant="outlined" href={step.link.href} target="_blank" rel="noopener noreferrer" data-connect-agent-directory="" sx={{ minHeight: 44, mt: 0.75 }}>
                        {step.link.label}
                      </Button>
                    )}
                    {step.copy && <CopyRow value={step.copy} label={step.label} />}
                  </>
                )}
            </Box>
          ))}
        </Box>
        {sheet.more && (
          <Typography variant="body2" sx={{ mt: 2.5, mb: 1 }}>
            {sheet.more.label}:{' '}
            <Link href={sheet.more.href} target="_blank" rel="noopener noreferrer">{sheet.more.href}</Link>
          </Typography>
        )}
      </DialogContent>
    </Dialog>
  )
}
