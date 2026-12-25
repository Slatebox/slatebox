// A weekday beside a date goes out by rule only when it is a weekday this knows and the one that date falls on: never "Ends Sat, January 24"
// of a Sunday, "Weds, January 12" of a Tuesday, "Tuesdays, January 12" or "Wensday, January 13". The words go to the agent, with what the
// calendar says. English, pure.
import { dateLine, datesAsked } from './request.mjs'

const NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'], SHORT = { sun: 0, mon: 1, tue: 2, tues: 2, wed: 3, weds: 3, thu: 4, thur: 4, thurs: 4, fri: 5, sat: 6 }
const lettersOf = (text) => String(text).toLowerCase().match(/\p{L}+/gu) ?? []
/** The weekday a word is, 0 for Sunday, or undefined: "Tuesdays" and "wensday" are none. */
const dayOf = (word) => (NAMES.includes(word) ? NAMES.indexOf(word) : Object.hasOwn(SHORT, word) ? SHORT[word] : undefined)
function apart(a, b) {
  let row = [...Array(b.length + 1).keys()]
  for (let i = 1; i <= a.length; i += 1) { const next = [i]; for (let j = 1; j <= b.length; j += 1) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next }
  return row[b.length]
}
/** A word that is a weekday, or is meant as one: "sundays", "wensday", "satruday", "weekdays". */
const dayLike = (word) => dayOf(word) !== undefined || (/^(?!today|midday|mayday|someday)[smtwf]\p{L}*days?$/u.test(word)) || (word.length > 4 && NAMES.some((name) => name[0] === word[0] && apart(word.replace(/s$/, ''), name) <= 2))
const weekdayOf = (year, { month, day }) => new Date(Date.UTC(year, month, day)).getUTCDay()
const saysYear = (text, { year }) => new RegExp(`(?<!\\d)${year}(?!\\d)`).test(text)
/** The one weekday and the one date some words name, or null. */
function pairIn(text, now) {
  const days = new Set(lettersOf(text).map(dayOf).filter((day) => day !== undefined)), dates = datesAsked(text, now)
  return days.size === 1 && dates.length === 1 ? { day: [...days][0], date: dates[0], year: saysYear(text, dates[0]) } : null
}

/** What the calendar says when a change (the texts of a page before and after it) brings a weekday beside a date that is another, or no weekday this knows: "January 24, 2027 is a Sunday", or null. */
export function dayClash(before, after, now = new Date()) {
  const fresh = after.filter((text) => !before.includes(text)), gone = before.filter((text) => !after.includes(text)), had = new Set(gone.flatMap(lettersOf))
  const near = [0, 1, 2, -1].map((n) => now.getFullYear() + n), page = pairIn(before.join('\n'), now)
  // (the year they mean is the one the page was right in, where it says none)
  const was = [...gone.map((text) => pairIn(text, now)), page].filter(Boolean)
  const years = near.filter((year) => was.some((one) => !one.year && weekdayOf(year, one.date) === one.day)), right = years.length > 0 || was.some((one) => one.year && one.day === one.date.weekday)
  // what a date of a line falls on: this coming one's weekday, or that of the year the page was right in
  const fallsOn = (text) => (date) => {
    const other = saysYear(text, date) || !years.length || years.includes(date.year) ? date : { ...date, year: years[0], weekday: weekdayOf(years[0], date) }
    return { date, days: [date.weekday, other.weekday], says: dateLine(other) }
  }
  for (const text of fresh) {
    const own = datesAsked(text, now), words = lettersOf(text)
    // (a page that says "Sunday" and, on another line, "January 24": a new weekday there. A new date under "Bowls Friday" is told in the reply)
    const beside = own.length ? text : page && right && gone.some((line) => lettersOf(line).some(dayLike)) ? after.join('\n') : null
    const dates = beside === null ? [] : datesAsked(beside, now).map(fallsOn(beside))
    if (!dates.length) continue
    const agrees = (word) => dates.some(({ days }) => days.includes(dayOf(word))), brought = words.filter((word) => dayLike(word) && !had.has(word))
    if (brought.some((word) => !agrees(word))) return dates[0].says
    if (!own.length) continue
    // the weekday it had is gone, and other words stand there: "domingo", "the 2nd"
    const old = gone.map((line) => pairIn(line, now)).find((one) => one && one.date.month === dates[0].date.month && one.date.day === dates[0].date.day)
    if (old && !words.some(dayLike) && words.some((word) => !had.has(word)) && gone.some((line) => lettersOf(line).filter((word) => dayOf(word) === undefined).every((word) => words.includes(word)))) return dates[0].says
    // the weekday stayed, and the date beside it is another
    const pair = pairIn(text, now)
    if (pair && !agrees(NAMES[pair.day]) && !was.some((one) => one.day === pair.day && one.date.month === pair.date.month && one.date.day === pair.date.day)) return dates[0].says
  }
  return null
}
