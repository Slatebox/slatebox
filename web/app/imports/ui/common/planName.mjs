// The plan's name on Profile, from the person's own meter summary (meter.summary): said only when it is known for sure.
export function planName(summary) {
  if (!summary || summary.metered === false) return null
  if (summary.proState?.pastDue) return 'Slatebox Pro. Your card needs an update.'
  if (summary.proState?.active) return 'Slatebox Pro'
  if (summary.education) return 'Free Slatebox Pro for educators'
  // a team's seat, or an account Slatebox includes: the plan page says how
  if (summary.pro) return 'Pro features included'
  return summary.proAvailable ? 'Slatebox Free' : null
}
