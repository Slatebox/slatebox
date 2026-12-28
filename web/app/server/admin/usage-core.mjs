// The admin overview's agent usage for a month, from MeterEvents (admin/meteor.js usage). Pure: the pipelines and how
// their rows fold into the card, so scripts/server-admin.test.mjs reads them without Mongo.
// Absorbed spend (metering/record.mjs route 'absorbed': failed provider attempts, and infographics that made nothing
// (metering/when-made.mjs), which Slatebox paid for and charged nobody) is no one's spending: it is left out of the top
// spenders and shown as its own line (spent.absorbedMicros).
// Slatebox staff's agent use (metering/staff.mjs, route 'staff') is Slatebox's own, not a customer's: it is left out
// of the top spenders too and shown as its own line (spent.staffMicros).

/** The five aggregations, in the order foldUsage takes their rows. */
export function usagePipelines(month) {
  const match = { $match: { month } }
  return {
    routes: [match, { $group: { _id: '$route', cost: { $sum: '$costMicros' }, charge: { $sum: '$chargeMicros' } } }],
    byModel: [{ $match: { month, kind: { $in: ['ai', 'imageSearch', 'imageGeneration'] } } },
      { $group: { _id: '$model', costMicros: { $sum: '$costMicros' }, uses: { $sum: 1 } } }, { $sort: { costMicros: -1 } }, { $limit: 8 }],
    byFeature: [match, { $group: { _id: '$feature', costMicros: { $sum: '$costMicros' }, uses: { $sum: 1 } } }, { $sort: { costMicros: -1 } }, { $limit: 8 }],
    calls: [{ $match: { month, kind: { $in: ['voice', 'video'] } } }, { $group: { _id: '$kind', minutes: { $sum: '$units' } } }],
    top: [{ $match: { month, route: { $nin: ['absorbed', 'staff'] } } }, { $group: { _id: { t: '$payerType', id: '$payerId' }, costMicros: { $sum: '$costMicros' }, chargeMicros: { $sum: '$chargeMicros' } } },
      { $sort: { costMicros: -1 } }, { $limit: 5 }],
  }
}

/** The card from the aggregations' rows. */
export function foldUsage({ routes = [], byModel = [], byFeature = [], calls = [], top = [] }) {
  const route = (name) => routes.find((r) => r._id === name) || { cost: 0, charge: 0 }
  const minutes = (kind) => calls.find((c) => c._id === kind)?.minutes || 0
  return {
    spent: {
      includedMicros: route('free').cost,
      balanceMicros: route('balance').charge,
      // failed provider attempts and infographics that made nothing: Slatebox paid, nobody was charged (metering/record.mjs 'absorbed')
      absorbedMicros: route('absorbed').cost,
      // Slatebox staff's agent use: Slatebox's own cost, nobody charged (metering/staff.mjs)
      staffMicros: route('staff').cost,
      costMicros: routes.reduce((sum, r) => sum + (r.cost || 0), 0),
    },
    byModel: byModel.map((row) => ({ name: row._id || 'Unknown', costMicros: row.costMicros, uses: row.uses })),
    byFeature: byFeature.map((row) => ({ name: row._id || 'Unknown', costMicros: row.costMicros, uses: row.uses })),
    calls: { voiceMinutes: minutes('voice'), videoMinutes: minutes('video') },
    topSpenders: top.map((row) => ({ payerType: row._id.t, payerId: row._id.id, costMicros: row.costMicros, chargeMicros: row.chargeMicros })),
  }
}
