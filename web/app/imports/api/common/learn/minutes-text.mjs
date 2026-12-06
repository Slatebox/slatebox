// "About 20 minutes", "About 1.5 hours": how long a course takes, said for a card. Its own module so the library's
// cards (galleryCopy) read it without loading the course model (first load, 2026-12-06); course-model.mjs re-exports it.
export function minutesText(minutes) {
  if (!Number.isInteger(minutes) || minutes <= 0) return ''
  if (minutes < 60) return `About ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`
  const hours = Math.round((minutes / 60) * 2) / 2
  return `About ${hours} ${hours === 1 ? 'hour' : 'hours'}`
}
