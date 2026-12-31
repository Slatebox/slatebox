import { nearWeekday, weekdaysIn } from '../../../web/app/server/design/given.mjs'
// The second reading of what was written (server/design/ready/claims.mjs) with a stand-in for the agent: the lines it is asked about,
// and an answer. sort: (line) => 'told' | 'anybody' | 'known' | 'new', or nothing for a line it forgets. of: (fact) => 'page' | 'other' |
// 'unsure' for a day, an hour or a place, which it finds in their words as the agent is asked to.
// ("Wednesday" is read from "chess club wendsday 3:15", as the agent does)
const misspelled = (said, text) => [...said.toLowerCase().matchAll(/\p{L}{6,}/gu)].some(([word]) => { const day = nearWeekday(word); return day !== null && !/^(?:sun|mon|tues|wednes|thurs|fri|satur)days?$/.test(word) && weekdaysIn(text).has(day) })
// ("Monday to Friday, Saturday" from "Mon-Fri 8-6, Sat 9-2", and "8-6, 9-2" from the same)
const inOther = (said, text) => { const days = [...weekdaysIn(text)], numbers = text.match(/\d+/g) ?? []; return days.length + numbers.length > 0 && days.every((day) => weekdaysIn(said).has(day)) && numbers.every((one) => (said.match(/\d+/g) ?? []).includes(one)) }
const quoted = (words, text) => { const all = words.split(/(?<=[.!?])\s+|\n/); return all.find((one) => one.toLowerCase().includes(text.toLowerCase())) ?? all.find((one) => misspelled(one, text) || inOther(one, text)) ?? '' }
const dataOf = (request) => JSON.parse(/```json\n([^]*)\n```/.exec(request.prompts[0].content[0].text)[1])
export const isCheck = (request) => request?.function_call?.name === 'design_check'
export const linesAsked = (request) => dataOf(request).lines
export const factsAsked = (request) => dataOf(request).facts ?? []
export const checkAnswer = (request, sort = () => 'anybody', of = () => 'page', nowhere = []) => ({ nowhere, facts: factsAsked(request).map((fact) => ({ n: fact.n, from: quoted(`${dataOf(request).saidBefore ?? ''}\n${dataOf(request).request}`, fact.text), of: of(fact) })), lines: linesAsked(request).flatMap((line) => { const one = sort(line); return one ? [{ n: line.n, says: one === 'new' ? 'something' : '', sort: one }] : [] }) })
