// Comparisons use one unit and one denominator at a time. Never infer zero from a missing value.
const valid = n => Number.isFinite(n) && n >= 0
export function rankBars(rows, metric = 'value', limit = 6) {
  const active = rows.filter(row => valid(row[metric]) && row[metric] > 0)
    .sort((a,b) => b[metric] - a[metric])
  return active.slice(0,limit).map(row => ({ ...row, value:row[metric], percent:100 * row[metric] / active[0][metric] }))
}

export function partsOf(rows) {
  const parts = rows.filter(row => valid(row.value) && row.value > 0)
  const total = parts.reduce((sum, row) => sum + row.value, 0)
  return parts.map(row => ({ ...row, percent:100 * row.value / total }))
}

export function groupCounts(items, name) {
  const counts = new Map()
  for (const item of items) {
    const label = name(item) || 'Other'
    counts.set(label, (counts.get(label) || 0) + 1)
  }
  return Array.from(counts, ([label, value]) => ({ label, value })).sort((a,b)=>b.value-a.value)
}

// A point may have a part counted apart (`apart`): it stands on top of the bar and counts for the scale.
export function periodScale(points) {
  const apart = p => valid(p.value) && valid(p.apart) ? p.apart : 0
  const peak = points.reduce((max, point) => valid(point.value) ? Math.max(point.value + apart(point), max) : max, 0)
  // Two equal divisions with whole, legible tick labels even when the top count is odd.
  const unit = 10 ** Math.max(0, Math.floor(Math.log10(peak || 1)) - 1)
  const ceiling = Math.max(2, Math.ceil(peak / (2 * unit)) * 2 * unit)
  const labels = new Set([0, Math.floor((points.length - 1) / 2), points.length - 1])
  return { ceiling, labels, bars: points.map(p => valid(p.value) ? 100 * p.value / ceiling : null), aparts: points.map(p => 100 * apart(p) / ceiling) }
}

export function pointAt(key, index, length) {
  const last = length - 1
  if (key === 'Home') return 0
  if (key === 'End') return last
  if (key === 'ArrowLeft' || key === 'ArrowDown') return Math.max(0, index-1)
  if (key === 'ArrowRight' || key === 'ArrowUp') return Math.min(last, index+1)
  return null
}
