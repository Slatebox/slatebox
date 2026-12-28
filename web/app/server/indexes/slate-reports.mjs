// Reported slates (server/slate-reports): a slate's open reports, a person's, and what ends; people kept apart, from
// either side; and what a closed slate had in the library. Made only on a server where reporting is on (SWITCHED_INDEXES
// in all.mjs): one of these is on a collection that is in use everywhere.
export default [
  ['slateReports', { slateId: 1, status: 1 }],
  ['slateReports', { userId: 1, status: 1 }],
  ['slateReports', { ownerId: 1 }],
  ['slateReports', { at: 1 }],
  ['slateReports', { resolvedAt: 1 }, { sparse: true }],
  ['slateReportCases', { status: 1, lastAt: 1 }],
  ['slateReportCases', { teacherIds: 1, status: 1 }],
  ['slateReportCases', { ownerId: 1 }],
  ['slateReportCases', { filesDue: 1 }, { sparse: true }],
  ['personBlocks', { by: 1, at: -1 }],
  ['personBlocks', { who: 1 }],
  ['libraryItems', { hiddenBySlate: 1 }, { sparse: true }],
]
