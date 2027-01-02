// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Training and exercise evidence as registry actions (learn.evidence.*: each a Meteor method, and where it has a route an
// /api/v1 route, an exec call and an MCP tool, with the same checks in evidence.mjs). Making a report is the person's
// own sign-off; sending one is an outward write, so learn.evidence.send is a person's only (an agent prepares it and the
// person sends it, as with evidence.send). Reading and the training report (a snapshot of the team's records) are open
// to the person's agent too: a report an agent made says so (madeBy), and an agent downloads the PDF only, never the
// ZIP. Every entry the activity log keeps of a report carries its SHA-256 (hash), so the team's hash-chained log
// anchors each report.
import { defineAction } from '/server/actions/registry.mjs'
import { problem } from '/server/actions/errors.mjs'
import { LIMITS } from './evidence.mjs'

const id = { type: 'string', minLength: 1, maxLength: 64, pattern: '^[A-Za-z0-9_-]+$' }
const reportId = { type: 'string', minLength: 20, maxLength: 44, pattern: '^(trn|aar)_[A-Za-z0-9]+$', description: 'A training report (trn_…) or after-action report (aar_…).' }
const DESTINATION = { type: 'string', pattern: '^[a-z][a-z0-9-]{1,30}$', description: 'The compliance tool, as evidence.destinations lists it (drata, sprinto, vanta, …).' }
const control = { type: 'object', properties: { framework: { type: 'string' }, code: { type: 'string' }, label: { type: 'string' } } }
const reportOut = {
  type: 'object',
  properties: {
    reportId: { type: 'string' }, kind: { type: 'string', enum: ['training', 'exercise'] }, title: { type: 'string' }, orgId: { type: ['string', 'null'] }, projectId: { type: 'string' },
    contentHash: { type: 'string', description: 'SHA-256 of the report\'s record.json (in its ZIP).' }, signedBy: { type: 'string' }, signedAt: { type: 'string' },
    madeBy: { type: 'string', enum: ['person', 'agent', 'schedule'], description: 'Who made it: the signer, their agent, or a recurring send.' },
    suggestedControls: { type: 'array', items: control }, summary: { type: 'object' },
  },
  required: ['reportId', 'kind', 'contentHash'],
}
const scheduleOut = { type: 'object', properties: { scheduleId: { type: 'string' }, kind: { type: 'string' }, projectId: { type: 'string' }, stepId: { type: ['string', 'null'] }, destination: { type: 'string' }, target: { type: 'string' }, format: { type: 'string' }, every: { type: 'string' }, nextAt: { type: ['string', 'null'] }, lastSentAt: { type: ['string', 'null'] }, lastPeriodTo: { type: ['string', 'null'] }, lastError: { type: ['object', 'null'] }, stopped: { type: 'boolean', description: 'true once the admin who set it up is no longer an admin.' } } }
// What the activity log keeps of a report: its kind, id, project and SHA-256, in the report's team.
const reportAudit = (report) => ({ kind: report?.kind, attestationId: report?.reportId, hash: report?.contentHash, projectId: report?.projectId })
const base = { toolset: 'team', failure: { code: 'training_evidence_failed', message: 'Training evidence could not answer. Try again.' } }
const asProblem = (error) => (error?.name === 'LearnError' || (Number.isInteger(error?.status) && typeof error?.code === 'string' && error.status < 600)
  ? problem(error.status, error.code, error.message, error.details && { details: error.details })
  : error)

/** The actions, over a getter for the running service (set at server start). */
export function trainingEvidenceActions(service) {
  const call = (name) => async (principal, input) => {
    try {
      return { status: 200, body: await service()[name](principal, input) }
    } catch (error) { throw asProblem(error) }
  }
  return [
    defineAction({
      ...base,
      id: 'learn.evidence.training',
      title: 'Make training evidence',
      description: 'A signed training report for one of your team\'s courses over a period (by default the security course your team has, and the last 12 months): who completed it, when, their score, certificate id and its /verify address (with each signed Open Badges 3.0 credential), and who has not completed it yet (a revoked certificate never counts). Frozen when made, with the SHA-256 of its record. Asking again for the same course and the default period within 10 minutes returns the same report (reused). Made by an agent, the report says so. Send it with learn.evidence.send. Your team\'s owner and admins. Evidence, not an attestation.',
      kind: 'write',
      principals: ['person', 'agent'],
      scope: 'projects:write',
      idempotency: 'optional',
      replay: 'stored',
      changesNoSlate: true,
      successStatus: 200,
      mounts: { ddp: true, http: { method: 'POST', path: '/learning/evidence/training', operationId: 'makeTrainingEvidence' } },
      tool: { name: 'make_training_evidence', title: 'Make training evidence', description: 'Make a signed report of who completed a team security course in a period (and who has not), for a compliance tool (team admins).' },
      input: {
        type: 'object',
        properties: {
          orgId: { ...id, description: 'The team. Leave it out when you are an admin of one team.' },
          projectId: { ...id, description: 'The team course. Leave it out for the team\'s security course.' },
          from: { type: 'string', format: 'date-time', description: 'Start of the period (by default a year before to).' },
          to: { type: 'string', format: 'date-time', description: 'End of the period (by default now).' },
        },
        additionalProperties: false,
      },
      output: { type: 'object', properties: { report: reportOut, reused: { type: 'boolean', description: 'true: the same report you made minutes ago.' } }, required: ['report'] },
      audit: { action: 'learn.evidence_made', target: (input, output) => ({ type: 'project', id: output?.report?.projectId || input.projectId || 'team' }), orgId: (_input, output) => output?.report?.orgId || undefined, details: (_input, output) => ({ ...reportAudit(output?.report), kind: 'training', ...(output?.reused && { outcome: 'reused' }) }) },
      handler: call('training'),
    }),
    defineAction({
      ...base,
      id: 'learn.evidence.exercise',
      title: 'Sign off an after-action report',
      description: `The after-action report of a group exercise's last run that has ended (a tabletop, live or in people's own time): the scenario, date and duration, the facilitator, who took part and who earned credit, what each inject's vote chose, and the findings and action items (with owners and due dates) you add here. Your sign-off freezes it, with the SHA-256 of its record; a run is signed off once. The exercise's facilitator or a team admin, while they have access to the course. At most ${LIMITS.findings} findings and ${LIMITS.actions} action items. A recurring send set for this exercise goes out at once.`,
      kind: 'write',
      principals: ['person'],
      scope: 'projects:write',
      idempotency: 'optional',
      replay: 'stored',
      changesNoSlate: true,
      successStatus: 200,
      mounts: { ddp: true },
      input: {
        type: 'object',
        properties: {
          projectId: id,
          stepId: { ...id, description: 'The exercise step.' },
          sessionId: { ...id, description: 'One run (by default the last one that ended).' },
          findings: { type: 'array', maxItems: LIMITS.findings, items: { type: 'string', maxLength: LIMITS.text }, description: 'Gaps or findings.' },
          actions: { type: 'array', maxItems: LIMITS.actions, items: { type: 'object', properties: { text: { type: 'string', maxLength: LIMITS.text }, owner: { type: 'string', maxLength: 120 }, dueAt: { type: 'string', format: 'date' } }, required: ['text'], additionalProperties: false }, description: 'Action items, each with an owner.' },
          summary: { type: 'string', maxLength: 2000 },
        },
        required: ['projectId', 'stepId'],
        additionalProperties: false,
      },
      output: { type: 'object', properties: { report: reportOut, sent: { type: 'array', items: { type: 'object' } } }, required: ['report'] },
      audit: { action: 'learn.evidence_made', target: (input) => ({ type: 'project', id: input.projectId }), orgId: (_input, output) => output?.report?.orgId || undefined, details: (_input, output) => ({ ...reportAudit(output?.report), kind: 'exercise' }) },
      handler: call('exercise'),
    }),
    defineAction({
      ...base,
      id: 'learn.evidence.list',
      title: 'Training and exercise evidence',
      description: 'The training reports and after-action reports you may read (those of every team you are an admin of, or of the team orgId names; and the after-action reports you signed while you still have access to their course), newest first, each with its suggested controls.',
      kind: 'read',
      principals: ['person', 'agent'],
      scope: 'projects:read',
      mounts: { ddp: true, http: { method: 'GET', path: '/learning/evidence', operationId: 'listTrainingEvidence' } },
      tool: { name: 'list_training_evidence', title: 'List training and exercise evidence', description: 'List your team\'s signed training reports and exercise after-action reports.' },
      input: { type: 'object', properties: { orgId: id, kind: { type: 'string', enum: ['training', 'exercise'] } }, additionalProperties: false },
      output: { type: 'object', properties: { reports: { type: 'array', items: reportOut }, exercises: { type: 'array', description: 'With orgId: the team courses\' exercise steps, to sign off an after-action report from.', items: { type: 'object', properties: { projectId: { type: 'string' }, stepId: { type: 'string' }, title: { type: 'string' } } } } }, required: ['reports'] },
      handler: call('list'),
    }),
    defineAction({
      ...base,
      id: 'learn.evidence.controls',
      title: 'Suggested controls for evidence',
      description: 'The controls a report (reportId), or a kind of report before one is made (kind), is suggested as evidence for (training: SOC 2 CC1.4 and CC2.2, ISO 27001 A.6.3; an exercise: SOC 2 CC7.4 and CC7.5, ISO 27001 A.5.24 to A.5.27), and, with a connected tool that lists its controls, the ones there that name them. Suggestions only: send to any control you pick.',
      kind: 'read',
      principals: ['person'],
      openWorld: true,
      scope: 'projects:read',
      mounts: { ddp: true },
      input: { type: 'object', properties: { reportId, kind: { type: 'string', enum: ['training', 'exercise'], description: 'Without a reportId: the kind of report.' }, destination: DESTINATION }, additionalProperties: false },
      output: { type: 'object', properties: { reportId: { type: 'string' }, kind: { type: 'string' }, suggestedControls: { type: 'array', items: control }, list: { type: 'boolean' }, targets: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, label: { type: 'string' }, control: { type: 'string' } } } } }, required: ['kind', 'suggestedControls'] },
      handler: call('controls'),
    }),
    defineAction({
      ...base,
      id: 'learn.evidence.send',
      title: 'Send training evidence',
      description: 'Sends a training report or after-action report to a connected compliance tool (its PDF, or the ZIP with record.json, CSV files and the signed credentials where the tool takes ZIPs), through Send to compliance tool. target: where it goes in the tool; leave it out to use the first control the tool lists that matches a suggested one. People only.',
      kind: 'write',
      principals: ['person'],
      scope: 'slates:write',
      idempotency: 'optional',
      changesNoSlate: true,
      openWorld: true,
      mounts: { ddp: true },
      input: { type: 'object', properties: { reportId, destination: DESTINATION, target: { type: 'string', minLength: 1, maxLength: 500 }, format: { type: 'string', enum: ['pdf', 'zip'] } }, required: ['reportId', 'destination'], additionalProperties: false },
      output: { type: 'object', properties: { sent: { type: 'boolean' }, reportId: { type: 'string' }, kind: { type: 'string' }, orgId: { type: ['string', 'null'] }, projectId: { type: 'string' }, contentHash: { type: 'string' }, destination: { type: 'string' }, destinationName: { type: 'string' }, target: { type: 'string' }, ref: { type: ['string', 'null'] }, url: { type: ['string', 'null'] }, fileName: { type: 'string' }, format: { type: 'string' }, sentAt: { type: 'string' }, suggested: { type: 'object' } } },
      audit: { action: 'export.training_evidence', target: (input, output) => ({ type: 'integration', name: output?.destinationName || input.destination }), orgId: (_input, output) => output?.orgId || undefined, details: (input, output) => ({ kind: String(input.reportId).startsWith('aar_') ? 'exercise' : 'training', provider: output?.destinationName || input.destination, format: (output?.format || 'pdf').toUpperCase(), attestationId: input.reportId, hash: output?.contentHash, projectId: output?.projectId, evidenceTarget: String(output?.target || '').slice(0, 120) }) },
      handler: call('send'),
    }),
    defineAction({
      ...base,
      id: 'learn.evidence.file',
      title: 'Download training evidence',
      description: 'A training report or after-action report as a file: its PDF report, or the ZIP (the PDF, record.json, CSV files and, for training, each signed credential), base64-encoded. An agent gets the PDF only.',
      kind: 'read',
      principals: ['person', 'agent'],
      scope: 'projects:read',
      mounts: { ddp: true, http: { method: 'GET', path: '/learning/evidence/{reportId}/file', operationId: 'getTrainingEvidenceFile' } },
      tool: { name: 'get_training_evidence_file', title: 'Download training evidence', description: 'Download a training report or after-action report as its PDF or evidence ZIP.' },
      input: { type: 'object', properties: { reportId, format: { type: 'string', enum: ['pdf', 'zip'], default: 'pdf' } }, required: ['reportId'], additionalProperties: false },
      output: { type: 'object', properties: { fileName: { type: 'string' }, mimeType: { type: 'string' }, base64: { type: 'string' }, contentHash: { type: 'string' } }, required: ['fileName', 'mimeType', 'base64'] },
      handler: call('file'),
    }),
    defineAction({
      ...base,
      id: 'learn.evidence.schedules',
      title: 'Recurring evidence sends',
      description: 'Your team\'s recurring sends of training evidence: each year a fresh training report for a course, or each exercise\'s after-action report once signed off, to a compliance tool and control. Your team\'s owner and admins.',
      kind: 'read',
      principals: ['person', 'agent'],
      scope: 'projects:read',
      mounts: { ddp: true },
      input: { type: 'object', properties: { orgId: id }, additionalProperties: false },
      output: { type: 'object', properties: { orgId: { type: 'string' }, schedules: { type: 'array', items: scheduleOut } }, required: ['orgId', 'schedules'] },
      handler: call('getSchedules'),
    }),
    defineAction({
      ...base,
      id: 'learn.evidence.schedule',
      title: 'Set a recurring evidence send',
      description: 'Send training evidence on its own: kind training sends a fresh report for a team course each year, covering the time since the last one (the first: the year before; at firstAt, within the next year, by default within the hour), kind exercise sends each after-action report of an exercise step once it is signed off. It goes to a compliance tool you are connected to, to the control you name, as you; it stops for good if you are no longer a team admin. remove deletes one. Your team\'s owner and admins.',
      kind: 'write',
      principals: ['person'],
      scope: 'projects:write',
      idempotency: 'optional',
      changesNoSlate: true,
      successStatus: 200,
      mounts: { ddp: true },
      input: {
        type: 'object',
        properties: {
          orgId: id, kind: { type: 'string', enum: ['training', 'exercise'] }, projectId: id, stepId: id, destination: DESTINATION,
          target: { type: 'string', minLength: 1, maxLength: 500 }, format: { type: 'string', enum: ['pdf', 'zip'] }, firstAt: { type: 'string', format: 'date-time' },
          remove: { type: 'string', minLength: 1, maxLength: 64, description: 'A recurring send to stop, by its scheduleId.' },
        },
        additionalProperties: false,
      },
      output: { type: 'object', properties: { orgId: { type: 'string' }, schedule: scheduleOut, removed: { type: 'boolean' }, schedules: { type: 'array', items: scheduleOut } }, required: ['orgId', 'schedules'] },
      audit: { action: 'integration.changed', target: (input) => ({ type: 'team', id: input.orgId || 'team' }), details: (input) => ({ actionId: 'learn.evidence.schedule', kind: input.kind || null, mode: input.remove ? 'evidence_stopped' : 'evidence_set' }) },
      handler: call('setSchedule'),
    }),
  ]
}
