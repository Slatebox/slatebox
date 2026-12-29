// What a presentation with a timetable says at each of its steps, and what of it has to be written under the picture. Pure.
const plain = (text) => String(text ?? '').replace(/<[^<>]*>/g, ' ').replace(/\s+/g, ' ').trim()
const same = (text) => plain(text).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

/** The notes whose words are said of a step: its own, or without any what it is about. nodes: the slate's → [{ id, text }] */
export function saidBy(step, nodes) {
  const words = new Map((nodes ?? []).map(({ options }) => [String(options?.id), plain(options?.text)])), away = new Set((step.hide ?? []).map(String))
  const seen = (ids) => [ids ?? []].flat().map(String).filter((id) => !away.has(id) && words.get(id)).map((id) => ({ id, text: words.get(id) })), own = seen(step.own)
  return own.length ? own : seen(step.nodeIds)
}
/**
 * steps: the deck's; told: what is said of each step (viewpoints[].narrative), where the page is to show it, else null
 * nodes: the slate's notes → for each step { said: what a screen reader hears, written: whether it stands under the picture too }
 * Words that stand on the slate are said by the slate: neither the step they are on nor another one writes them again.
 */
export function linesOf(steps, told, nodes) {
  const words = new Map((nodes ?? []).map(({ options }) => [String(options?.id), plain(options?.text)]))
  const seen = ({ hide = [] }, ids) => { const away = new Set(hide.map(String)); return [ids ?? []].flat().map(String).filter((id) => !away.has(id)).map((id) => words.get(id)).filter(Boolean) }
  const own = steps.map((step) => seen(step, step.own)), stand = new Set(own.flatMap((all) => [...all, all.join(' ')]).map(same))
  return steps.map((step, k) => {
    if (own[k].length) return { said: own[k].join(' '), written: false }
    const line = plain(told?.[k])
    if (line) return stand.has(same(line)) ? { said: '', written: false } : { said: line, written: true }
    return { said: seen(step, step.nodeIds).slice(0, 8).join('; '), written: false }
  })
}
