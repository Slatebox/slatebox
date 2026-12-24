// A bar's button that is a sentence: Ask Slatebox opens with what is selected still selected, and is told it, so taste, three
// to choose from and anything the agent does look the same whether it was pressed or typed.
import { useSetAtom } from 'jotai'
import { agentStarterRun, conversationOpen } from '../../jotai/atoms'

export default function useSay(slate) {
  const run = useSetAtom(agentStarterRun), open = useSetAtom(conversationOpen)
  return (text) => { open(true); run({ shareId: slate?.shareId ?? slate?.options?.shareId, text, nonce: Date.now() }) }
}
