// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// "Mondays 6pm and Wednesdays 7pm" is two facts. "Mondays and Wednesdays" over "6pm and 7pm" no longer says which hour is whose, so where
// each of their days has an hour of its own, the page says them together, day by day, as they were told.
//
//   eachItsHour(content, words)   the content with days and hours together; the same content when there is nothing to put right
//
// Pure.
import { nearWeekday, weekdaysIn } from '../given.mjs'
import { DAY, HOUR } from './taken-back.mjs'

const ENGLISH = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const ALSO = '(?:,? (?:and|y|e|et|und) |, ?| ?[&/+] ?)', ONE = `${DAY}s?`
const PAIR = new RegExp(`(?<![\\p{L}\\d])(${ONE}(?:${ALSO}${ONE})*),?:? (?:(?:at|from|um|von|à|às|a las|de) )?(${HOUR})(?![\\p{L}\\d]|[.:,]\\d|${ALSO}${HOUR}(?![\\p{L}\\d]))`, 'giu')
const HOURS = new RegExp(`(?<![\\p{L}\\d$€£])${HOUR}(?![\\p{L}\\d%])`, 'giu')
const DAYS = new RegExp(`(?<![\\p{L}\\d])${DAY}(?:e?s|n)?(?![\\p{L}\\d])`, 'giu'), JOINS = /(?<!\p{L})(?:and|y|e|et|und|at|from|um|von|à|às|a las?|de|ab|on|am|el|los|le|les|die)(?!\p{L})/giu
const left = (text, known) => /[\p{L}\d]/u.test(text.replace(known, ' ').replace(JOINS, ' '))
const same = (text) => String(text).toLowerCase().replace(/[\s.]/g, '').replace(/(?:to|until|till|bis|–)/g, '-')
const hoursIn = (text) => new Set((String(text).match(HOURS) ?? []).map(same))
// (a day typed wrong is a day: "thrs 7pm")
const daysPut = (words) => words.replace(/(?<![\p{L}\d@./-])\p{L}{4,10}(?![\p{L}\d@-])/gu, (word) => { if (weekdaysIn(word).size) return word; if (/^thrs$/i.test(word)) return ENGLISH[4]; const day = nearWeekday(word.toLowerCase()); return day === null || day === undefined ? word : ENGLISH[day] })
/** Their days with the hour each one has: [{ days: 'Mondays', hour: '6pm' }]. */
export const daysWithHours = (words) => [...daysPut(String(words ?? '')).matchAll(PAIR)].map(([, days, hour]) => ({ days: days.trim(), hour: hour.trim().replace(/(?<!\.[am])\.$/i, '') }))

export function eachItsHour(content, words, most = { day: 28, what: 66 }) {
  const { day, time } = content ?? {}
  if (typeof day !== 'string' || typeof time !== 'string' || hoursIn(day).size) return content
  const pairs = daysWithHours(words).filter(({ hour }) => /\d|noon|midnight/i.test(hour)), hours = new Set(pairs.map(({ hour }) => same(hour))), on = weekdaysIn(day), theirs = pairs.map(({ days }) => weekdaysIn(days))
  // ("every Monday", "in June", "7 pm (adults)": what else stands beside them would be lost)
  if (left(day, DAYS) || left(time, HOURS)) return content
  // (one hour for all of them, a day twice, or a day or an hour on the page that no pair holds: it stays as it is)
  if (pairs.length < 2 || hours.size < 2 || theirs.some((one) => !one.size) || theirs.flatMap((one) => [...one]).length !== new Set(theirs.flatMap((one) => [...one])).size) return content
  const all = new Set(theirs.flatMap((one) => [...one])), shown = hoursIn(time)
  if (on.size !== all.size || [...on].some((one) => !all.has(one)) || shown.size !== hours.size || [...shown].some((one) => !hours.has(one))) return content
  const text = pairs.map(({ days, hour }) => `${days[0].toUpperCase()}${days.slice(1)} ${hour}`).join(', '), { time: _time, ...rest } = content
  if (text.length <= most.day) return { ...rest, day: text }
  if (text.length > most.what || !Array.isArray(content.what ?? [])) return content
  const { day: _day, ...less } = rest
  return { ...less, what: [{ text }, ...(content.what ?? [])] }
}
