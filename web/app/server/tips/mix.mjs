import { eligibleVisual, visualFamily } from './visuals.mjs'
// A bounded, auditable experiment. No customer content, model calls, generated copy or new
// sending permissions. Each first exposure tests just the third item with the same lead,
// second item, candidate pair, behavior and ranking revision. Later emails are descriptive.
import { preferences } from './interests.mjs'
import { RECIPES, recipeFits } from './recipes.mjs'
import { FEATURES, SETS, optionsFor, trio } from './features.mjs'
const WEEK = 7 * 86400000
export const EDITION = 'visual4'
const vendor = { github: 'github', linear: 'linear', slides: 'googledrive', notion: 'notion', zoom: 'zoom' }
const relative = (at, start) => at >= start && at < start + WEEK
const labels = ids => ids.map(id => FEATURES[id].label)
export function fitsAccount(id, state) {
  if (visualFamily(id)) {
    if (!eligibleVisual(id,state)) return false
    const { primary } = preferences(state.interests)
    // A saved presentation is a weak signal for someone explicitly preparing an
    // audit, facilitating a tabletop exercise or learning a course.
    if (['security','audit','tabletop','course','workshop','automate'].includes(primary))
      return id === 'branch' ? !!state.deckInterest : !!state.graphicInterest
    return true
  }
  if (RECIPES[id]) return recipeFits(RECIPES[id], state)
  if (id === 'classroom') return !!state.educator
  if (id === 'listen' || id === 'followup') return !!state.calls
  if (id === 'architecture' || id === 'hosting') return !!state.developer
  if (id === 'evidence') return !!state.shared
  if (id === 'tracker' || id === 'approvals') return !!state.tools?.length
  return true
}

export function mixFor(key, state, history, policy = {}, roll = 0, explore = 1, rotation = 0) {
  const [lead, ...options] = optionsFor(key)
  if (!FEATURES[lead].weight) throw Error('Unreleased feature')
  if (visualFamily(lead) && !eligibleVisual(lead,state)) return null
  const used = new Set(history.flatMap(h => h.mix?.ids || [h.key]))
  const preference = preferences(state.interests)
  const context = visualFamily(lead) ? (state.slate ? 'existing work' : 'first idea') : state.unopened ? 'handoff' : preference.primary ? (preference.declared ? 'stated goal' : 'role') : state.courseInterest && key === 'course' ? 'learning'
    : state.graphicInterest && key === 'infographic' ? 'visual' : state.calls ? 'calls'
    : state.shared ? 'shared' : state.edited ? 'editing' : state.opened ? 'opened' : 'starting'
  const score = id => {
    let n = policy.weights?.[id] ?? FEATURES[id].weight
    n += preference.score(id)
    if (RECIPES[id]) n += preference.matches.includes(RECIPES[id].slug) ? 105 : 70
    if (SETS[key][1] === id) n += 27
    if (SETS[key][2] === id) n += 21
    if (vendor[id] && state.tools?.includes(vendor[id])) n += 51
    if (state.calls && ['huddle','zoom'].includes(id)) n += 37
    if (state.shared && ['poll','huddle'].includes(id)) n += 14
    if (state.presented && ['export','slides'].includes(id)) n += 19
    if (state.courseInterest && ['quiz','notion'].includes(id)) n += 19
    if (state.graphicInterest && ['compare','export'].includes(id)) n += 19
    if (state.developer && ['github','linear','plan'].includes(id)) n += 32
    if (id === 'branch' && (state.presented || state.deckInterest || preference.primary === 'present')) n += 85
    if (id === 'branch' && (state.developer || ['diagram','map','plan'].includes(preference.primary))) n += 54
    if (id === 'sizes' && (state.graphicInterest || preference.primary === 'graphic')) n += 68
    if (id === 'palette' && state.graphicInterest) n += 28
    if (state.opened && id === 'account') n -= 30
    if (state.educator && id==='classroom') n += 49
    if (state.developer && ['architecture','hosting'].includes(id)) n += 30
    if (state.calls && ['listen','followup'].includes(id)) n += 36
    if (state.shared && ['evidence','permissions','workshop'].includes(id)) n += 19
    if (state.tools?.length && ['approvals','tracker','workspace','recipes'].includes(id)) n += 17
    if (state.graphicInterest && ['pipeline','admin','style','design'].includes(id)) n += 14
    return n
  }
  // The owner's waiting slate stays first. Introduce a new format alongside it
  // only when the person has asked for one or explored the related format.
  const fitsHandoff = id => {
    if (lead !== 'edit') return true
    if (id === 'branch') return state.deckInterest || ['depth','present','diagram','map'].includes(preference.primary)
    if (id === 'sizes') return state.graphicInterest || ['studio','graphic'].includes(preference.primary)
    return true
  }
  const eligible = options.filter(id => FEATURES[id].weight && fitsHandoff(id) && fitsAccount(id,state) && !used.has(id) &&
    (!visualFamily(id) || ![...used].some(other=>visualFamily(other)===visualFamily(id))) &&
    !(id === 'huddle' && state.huddled) && !(id === 'account' && state.hasAgent) &&
    !(vendor[id] && state.unavailable?.includes(vendor[id])))
  // Offer at most one example. Rotate qualified choices before assigning the trial.
  // Strong matches and higher editorial priorities get more chances, including on later sends.
  const recipes = eligible.filter(id=>RECIPES[id])
  const matched = recipes.filter(id=>preference.matches.includes(RECIPES[id].slug))
  const pool = (matched.length ? matched : recipes).map(id=>{
    const f = RECIPES[id]
    const direct = f.needs.length || (f.group === 'Course' && state.courseInterest) ||
      (f.group === 'Infographic' && state.graphicInterest) || (f.group === 'Presentation' && state.deckInterest) ||
      (state.security && ['security','audit','regulated'].includes(f.segment))
    return { id, tickets: (policy.weights?.[id] ?? f.weight) ** 2 * (direct ? 3 : 1) }
  })
  let ticket = rotation * pool.reduce((sum,f)=>sum+f.tickets,0)
  const example = pool.find(f=>(ticket -= f.tickets) < 0)?.id
  const ranked = eligible.filter(id=>!RECIPES[id] || id === example).sort((a,b) => score(b) - score(a))
  if (ranked.length < 2) return null
  // In one in ten first emails include a different qualified challenger. Pick
  // the pair before assignment, so review still compares like with like.
  const [second, a] = ranked
  const b = !history.length && ranked.length > 3 && explore < .1
    ? ranked[3 + Math.floor(explore * 10 * (ranked.length-3))] : ranked[2]
  const revision = policy.revision || 0
  const cell = [EDITION,revision,context,lead,second,a,b || '-'].join(':')
  const win = policy.preferred?.[cell]
  let last = a
  let mode = 'ranked'
  if (!history.length && b) {
    // A quarter continue random assignment after promotion. Never use optimized traffic
    // to judge the experiment. roll is freshly drawn on the server before the atomic claim.
    if ((win === a || win === b) && roll >= .25) { mode = 'preferred'; last = win }
    else { mode = 'trial'; last = roll < (win === a || win === b ? .125 : .5) ? a : b }
  }
  const ids = [lead,second,last]
  trio(lead, ids)
  return { ids, context, mode, cell, revision, edition: EDITION }
}

// Conservative 99% Wilson intervals. These are screening rules, not a significance claim.
// A missing or stale winner goes back to an even split on the next weekly review.
function interval(success, n) {
  const z = 2.576, p = success/n, d = 1 + z*z/n
  const mid = (p + z*z/(2*n))/d
  const radius = z * Math.sqrt((p*(1-p) + z*z/(4*n))/n)/d
  return [mid-radius, mid+radius]
}
export function reviewTrials(rows, now, revision = 0) {
  const cells = new Map()
  for (const row of rows) {
    const h = row.history?.[0], mix = h?.mix
    if (row.arm !== 'mail' || mix?.mode !== 'trial' || mix.edition !== EDITION || mix.revision !== revision ||
      !['accepted','failed','pending'].includes(h.status) || now < h.at + WEEK || h.at < now - 90*86400000) continue
    const [edition, rev, group, lead, second, a, b] = mix.cell.split(':')
    const id = mix.ids[2]
    if (edition !== EDITION || rev !== String(revision) || group !== mix.context || lead !== h.key ||
        second !== mix.ids[1] || ![a,b].includes(id) || !optionsFor(lead).includes(a) || !optionsFor(lead).includes(b)) continue
    if (!cells.has(mix.cell)) cells.set(mix.cell, [a,b].map(last=>({last,n:0,goals:0,stops:0,failed:0})))
    const arm = cells.get(mix.cell).find(x=>x.last === id)
    arm.n++
    if (relative(row.firstGoalAt,h.at)) arm.goals++
    if (row.reason === 'unsubscribe' && relative(row.stopped,h.at)) arm.stops++
    if (h.status !== 'accepted') arm.failed++
  }
  const preferred = {}, decisions = []
  for (const [cell, arms] of cells) {
    const [, , group, lead, second] = cell.split(':')
    const rate = x => x.n ? x.goals/x.n : 0
    const [best, other] = [...arms].sort((a,b)=>rate(b)-rate(a))
    let reason = 'Continue testing'
    if (Math.min(best.n,other.n) < 60) reason = 'Collect 60 per variant'
    else if (best.stops/best.n > Math.min(.02, other.stops/other.n) || best.failed/best.n > .03) reason = 'Review opt-outs or send errors'
    else if (rate(best)-rate(other) >= .03 && interval(best.goals,best.n)[0] > interval(other.goals,other.n)[1]) {
      preferred[cell] = best.last
      reason = 'Prefer ' + FEATURES[best.last].label
    }
    decisions.push({ group, pair: labels([lead, second]), reason, arms: arms.map(x=>({...x,label:FEATURES[x.last].label})) })
  }
  decisions.sort((a,b)=>Math.min(...b.arms.map(x=>x.n))-Math.min(...a.arms.map(x=>x.n)))
  return { preferred, decisions, at: now }
}

export function combinations(rows, now) {
  const groups = new Map()
  for (const row of rows) for (const [i,h] of row.history.entries()) {
    const m = h.mix
    if (row.arm !== 'mail' || !m || h.status !== 'accepted') continue
    const week = new Date(h.at)
    week.setUTCDate(week.getUTCDate() - (week.getUTCDay()+6)%7)
    const period = week.toISOString().slice(0,10)
    const key = [period, m.edition, m.revision, m.context, i, m.mode, ...m.ids].join(':')
    if (!groups.has(key)) groups.set(key,{ key, period, labels: labels(m.ids), context: m.context, slot: i+1, mode: m.mode,
      revision: m.revision, accepted:0, opens:0, clicks:0, returns:0, mature:0, goals:0, stops:0 })
    const g = groups.get(key)
    g.accepted++
    if (relative(h.openAt,h.at)) g.opens++
    if (relative(h.clickAt,h.at)) g.clicks++
    if (relative(h.returnAt,h.at)) g.returns++
    if (row.reason === 'unsubscribe' && relative(row.stopped,h.at) && i === row.history.length-1) g.stops++
    if (now >= h.at + WEEK) { g.mature++; if (relative(h.goalAt,h.at)) g.goals++ }
  }
  return [...groups.values()].sort((a,b)=>b.period.localeCompare(a.period) || b.accepted-a.accepted)
}
