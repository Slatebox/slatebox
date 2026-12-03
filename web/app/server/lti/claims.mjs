// LTI 1.3 and LTI Advantage: the claim names, message types, service scopes and media types the
// tool reads and writes, and how an LMS role becomes a Slatebox classroom role. Pure: no Meteor.
//
// Specs: LTI Core 1.3, Deep Linking 2.0, Assignment and Grade Services 2.0, Names and Role
// Provisioning Services 2.0, LTI Dynamic Registration 1.0 (all 1EdTech).

export const LTI_VERSION = '1.3.0'
const CLAIM = 'https://purl.imsglobal.org/spec/lti/claim/'
const DL_CLAIM = 'https://purl.imsglobal.org/spec/lti-dl/claim/'

export const CLAIMS = Object.freeze({
  messageType: `${CLAIM}message_type`,
  version: `${CLAIM}version`,
  deploymentId: `${CLAIM}deployment_id`,
  targetLinkUri: `${CLAIM}target_link_uri`,
  resourceLink: `${CLAIM}resource_link`,
  roles: `${CLAIM}roles`,
  context: `${CLAIM}context`,
  custom: `${CLAIM}custom`,
  launchPresentation: `${CLAIM}launch_presentation`,
  toolPlatform: `${CLAIM}tool_platform`,
  deepLinkingSettings: `${DL_CLAIM}deep_linking_settings`,
  contentItems: `${DL_CLAIM}content_items`,
  dlData: `${DL_CLAIM}data`,
  dlMessage: `${DL_CLAIM}msg`,
  ags: 'https://purl.imsglobal.org/spec/lti-ags/claim/endpoint',
  nrps: 'https://purl.imsglobal.org/spec/lti-nrps/claim/namesroleservice',
  platformConfiguration: 'https://purl.imsglobal.org/spec/lti-platform-configuration',
  toolConfiguration: 'https://purl.imsglobal.org/spec/lti-tool-configuration',
})

export const MESSAGE_TYPES = Object.freeze({
  resourceLink: 'LtiResourceLinkRequest',
  deepLinking: 'LtiDeepLinkingRequest',
  deepLinkingResponse: 'LtiDeepLinkingResponse',
})

export const SCOPES = Object.freeze({
  lineItem: 'https://purl.imsglobal.org/spec/lti-ags/scope/lineitem',
  lineItemRead: 'https://purl.imsglobal.org/spec/lti-ags/scope/lineitem.readonly',
  resultRead: 'https://purl.imsglobal.org/spec/lti-ags/scope/result.readonly',
  score: 'https://purl.imsglobal.org/spec/lti-ags/scope/score',
  nrps: 'https://purl.imsglobal.org/spec/lti-nrps/scope/contextmembership.readonly',
})
export const TOOL_SCOPES = Object.freeze([SCOPES.lineItem, SCOPES.resultRead, SCOPES.score, SCOPES.nrps])

export const MEDIA = Object.freeze({
  memberships: 'application/vnd.ims.lti-nrps.v2.membershipcontainer+json',
  lineItem: 'application/vnd.ims.lis.v2.lineitem+json',
  lineItems: 'application/vnd.ims.lis.v2.lineitemcontainer+json',
  score: 'application/vnd.ims.lis.v1.score+json',
})

// The classroom roles a launch or a class list gives (the same words as server/roster on
// feat/edu-rostering: a teacher owns the class, a student learns in it).
export const CLASS_ROLES = Object.freeze(['teacher', 'student', 'admin'])

const INSTRUCTOR = /(^|[#/])(Instructor|TeachingAssistant|ContentDeveloper|Mentor|Faculty|Grader)$/
const ADMIN = /(^|[#/])(Administrator|SysAdmin)$/
const LEARNER = /(^|[#/])(Learner|Student)$/

/**
 * The one classroom role for a list of LTI role URIs (context roles first, then institution
 * roles). Teacher wins over student: a TA who is also enrolled teaches. A launch with no known
 * role is a student, the safe side (the plan: unknown is treated as a student under 13).
 */
export function classRoleOf(roles) {
  const list = (Array.isArray(roles) ? roles : []).filter((role) => typeof role === 'string')
  const context = list.filter((role) => role.includes('/membership'))
  const pick = (from) => {
    if (from.some((role) => INSTRUCTOR.test(role))) return 'teacher'
    if (from.some((role) => ADMIN.test(role) && role.includes('/membership'))) return 'teacher'
    if (from.some((role) => LEARNER.test(role))) return 'student'
    return null
  }
  // A short role ("Instructor", LTI 1.1 style) counts as a context role.
  const short = list.filter((role) => !role.includes('://'))
  return pick(context) || pick(short) || (list.some((role) => ADMIN.test(role)) ? 'admin' : null) || pick(list) || 'student'
}

export const isTeacherRole = (role) => role === 'teacher' || role === 'admin'
