// One turn of Ask Slatebox's conversation, as a chat bubble: what the person said on the right, in
// their colour; what Slatebox said on the left, beside its sparkle (the mark on the "Ask Slatebox"
// button); what an invited agent said on the left, beside its own mark and name in its colour. A
// screen reader hears who said it ("You:", "Slatebox:", "GitHub:"), as the old captions said.
// Theme tokens only, so it reads the same in light and dark.
import React from 'react'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import { alpha, keyframes } from '@mui/material/styles'
import AutoAwesome from '@mui/icons-material/AutoAwesome'
import { SPACE } from '../common/AccountLayout'
import Hexagon from './AgentMark'
import { plainColor } from '../../api/common/svg-values.mjs'
import { agentInk } from '../../api/common/agent-colors.mjs'

const visuallyHidden = { position: 'absolute', width: '1px', height: '1px', p: 0, m: '-1px', overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap', border: 0 }

/** Slatebox's mark beside its turns. */
function Spark() {
  return <Box aria-hidden="true" sx={{ flex: 'none', width: 26, height: 26, borderRadius: '50%', display: 'grid', placeItems: 'center', mt: SPACE.hair / 2,
    bgcolor: theme => alpha(theme.palette.primary.main, .14), color: 'primary.main' }}>
    <AutoAwesome sx={{ fontSize: 15 }} />
  </Box>
}

const bubble = (you) => ({
  px: SPACE.text, py: SPACE.tight, minWidth: 0, maxWidth: you ? '86%' : 'calc(100% - 34px)', boxSizing: 'border-box',
  borderRadius: you ? '16px 16px 4px 16px' : '4px 16px 16px 16px', overflowWrap: 'anywhere',
  // Yours: a pale green in light; in dark, the chrome's own selected green (amber over green mixed to olive).
  bgcolor: theme => (you ? (theme.palette.mode === 'dark' ? theme.palette.shell.selected : alpha(theme.palette.primary.main, .1)) : theme.palette.action.hover),
  color: 'text.primary',
})

/** An invited agent's mark beside its turns: its hexagon in its colour (as its chip on the people strip). */
function AgentMark({ agent }) {
  return <Box aria-hidden="true" sx={{ flex: 'none', width: 26, height: 26, display: 'grid', placeItems: 'center', mt: SPACE.hair / 2 }}>
    {agent.iconUrl
      ? <Box component="img" src={agent.iconUrl} alt="" sx={{ width: 22, height: 22, borderRadius: '6px', border: `2px solid ${plainColor(agent.color, '#6d28d9')}` }} />
      : <Hexagon color={agent.color} size={24} style={{}} />}
  </Box>
}

/**
 * A turn. `who` is 'you', 'slatebox', 'example' or 'agent' (an invited agent answering "@its name": `agent`
 * is { name, color, iconUrl? }, and its turn carries its name, colour and mark); `as` is the element
 * (a list item in a conversation list); `after` sits under the bubble (a button, cards the turn
 * answered with). 'example' is a request the agent sent by itself (the example it runs on a guest's first
 * library board): on the left, beside Slatebox's mark, headed "Example", never as words the person typed
 * (growth tick 26: it showed as a "You" turn though the guest typed nothing).
 */
export const EXAMPLE_LABEL = 'Example'
// What a screen reader hears first: whose turn it is.
const SAID_BY = { you: 'You: ', example: 'Slatebox example: ' }
const whoSaid = (who, agent) => SAID_BY[who] ?? (who === 'agent' && agent?.name ? `${agent.name}: ` : 'Slatebox: ')
// Words are one size wherever they stand in a turn, also with something under them.
const partsOf = (children) => React.Children.toArray(children?.type === React.Fragment ? children.props.children : children)
export default function ChatTurn({ who, children, after = null, as = 'li', agent = null, ...rest }) {
  const you = who === 'you'
  const example = who === 'example'
  const asAgent = who === 'agent' && agent?.name
  return <Box component={as} data-chat-turn={who} {...(asAgent && { 'data-chat-agent': agent.name })} {...rest} sx={{ display: 'flex', flexDirection: 'column', alignItems: you ? 'flex-end' : 'stretch', my: SPACE.text, listStyle: 'none' }}>
    <Box sx={{ display: 'flex', gap: 1, alignItems: 'flex-start', justifyContent: you ? 'flex-end' : 'flex-start', width: '100%' }}>
      {!you && (asAgent ? <AgentMark agent={agent} /> : <Spark />)}
      <Box sx={asAgent ? { ...bubble(false), borderLeft: `3px solid ${plainColor(agent.color, '#6d28d9')}` } : bubble(you)}>
        <Box component="span" sx={visuallyHidden}>{whoSaid(who, agent)}</Box>
        {example && <Typography variant="caption" component="span" aria-hidden="true" data-chat-example="" sx={{ display: 'block', fontWeight: 700, color: 'primary.main', lineHeight: 1.4 }}>{EXAMPLE_LABEL}</Typography>}
        {asAgent && <Typography variant="caption" component="span" aria-hidden="true" sx={{ display: 'block', fontWeight: 700, color: theme => agentInk(agent.color, theme.palette.mode === 'dark') ?? '#6d28d9', lineHeight: 1.4 }}>{agent.name}</Typography>}
        {partsOf(children).map((one, i) => (typeof one === 'string'
          ? <Typography key={i} variant="body2" component="span" sx={{ whiteSpace: 'pre-wrap', display: 'block', lineHeight: 1.5 }}>{one}</Typography>
          : one))}
      </Box>
    </Box>
    {/* Under the bubble, lined up with it (the mark is 26px and the gap 8px: 34px). */}
    {after && <Box sx={{ pl: you ? 0 : '34px', mt: SPACE.hair, alignSelf: you ? 'flex-end' : 'stretch' }}>{after}</Box>}
  </Box>
}

const bounce = keyframes`0%, 80%, 100% { opacity: .3; transform: translateY(0) } 40% { opacity: 1; transform: translateY(-3px) }`

const Dots = () => <Box component="span" aria-hidden="true" sx={{ display: 'inline-flex', gap: SPACE.hair, alignItems: 'center', flex: 'none' }}>
  {[0, 1, 2].map(i => <Box key={i} component="span" sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: 'text.secondary',
    animation: `${bounce} 1.2s ${i * .15}s infinite ease-in-out`,
    '@media (prefers-reduced-motion: reduce)': { animation: 'none', opacity: .6 } }} />)}
</Box>

/** Slatebox is working on an answer: three soft dots in its bubble. Still for reduced motion; the reason is said in the message form. */
export function ChatThinking({ as = 'li' }) {
  return <Box component={as} aria-hidden="true" data-chat-thinking="" sx={{ display: 'flex', gap: SPACE.tight, alignItems: 'flex-start', my: SPACE.text, listStyle: 'none' }}>
    <Spark />
    <Box sx={{ ...bubble(false), display: 'flex', py: SPACE.text }}><Dots /></Box>
  </Box>
}

/** The same, saying what is being done: the one place it is said. children: a way on beside it ("Keep it as it is"). */
export function ChatWait({ words, agent = null, children = null, as = 'div' }) {
  return <Box data-chat-thinking=""><ChatTurn who={agent ? 'agent' : 'slatebox'} agent={agent} as={as} after={children}>
    <Box component="span" sx={{ display: 'flex', gap: 1, alignItems: 'center' }}><Dots /><Typography component="span" variant="body2" role="status" data-wait-words="">{words}</Typography></Box>
  </ChatTurn></Box>
}

/** The newest thing Slatebox said, read out politely, once (the list itself is not a live one: it would be read again with every change). */
export const Told = ({ children }) => <Box role="status" data-told="" sx={visuallyHidden}>{children}</Box>
