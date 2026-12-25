// A weekday and a date that do not agree are never printed together by rule: "Ends Sat, January 24" of a January 24 that is a Sunday. The
// words go to the agent, with what the calendar says. English, pure.
import { dateLine, datesAsked } from './request.mjs'

const DAYS = /(?<!\p{L})(sun|mon|tues?|wed|thu(?:rs?)?|fri|sat|(?:sun|mon|tues|wednes|thurs|fri|satur)day)(?!\p{L})/giu, NAMES = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
/** The one weekday and the one date some words name, or null: "Tuesdays", and two of either, say nothing of one date. */
function pairIn(text, now) {
  const days = new Set([...text.matchAll(DAYS)].map(([word]) => NAMES.indexOf(word.slice(0, 3).toLowerCase()))), dates = datesAsked(text, now)
  return days.size === 1 && dates.length === 1 ? { day: [...days][0], date: dates[0], year: new RegExp(`${dates[0].year}`).test(text) } : null
}
const weekdayOf = (year, { month, day }) => new Date(Date.UTC(year, month, day)).getUTCDay()
/** What the calendar says when a change (the texts of a page before and after it) brings a weekday beside a date that is another: "January 24, 2027 is a Sunday", or null. */
export function dayClash(before, after, now = new Date()) {
  const new_ = after.filter((text) => !before.includes(text)), old = before.filter((text) => !after.includes(text))
  // (a page that said "Sunday" and, on another line, "January 24": a new weekday there. A new date under "Bowls Friday" is told in the reply)
  const page = pairIn(before.join('\n'), now), near = [0, 1, 2, -1].map((n) => now.getFullYear() + n), whole = page && near.some((y) => weekdayOf(page.year ? page.date.year : y, page.date) === page.day) ? page : null, now_ = pairIn(after.join('\n'), now), pairs = [...new_.map((text) => pairIn(text, now)), whole && now_ && now_.day !== whole.day ? now_ : null].filter(Boolean)
  // (the year they mean is the one the page was right in, where it says none)
  const was = [...old.map((text) => pairIn(text, now)), whole].filter(Boolean)
  for (const { day, date, year } of pairs) {
    if (day === date.weekday || was.some((one) => one.day === day && one.date.month === date.month && one.date.day === date.day)) continue
    const theirs = year ? null : near.find((y) => was.some((one) => !one.year && one.day !== one.date.weekday && weekdayOf(y, one.date) === one.day))
    if (theirs !== undefined && theirs !== null && weekdayOf(theirs, date) === day) continue
    return dateLine(theirs ? { ...date, year: theirs, weekday: weekdayOf(theirs, date) } : date)
  }
  return null
}
