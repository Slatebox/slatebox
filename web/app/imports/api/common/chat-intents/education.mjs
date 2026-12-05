// Ask Slatebox's free-Pro-for-teachers row (owner, 2026-12-05: "how can a user who is on slatebox request free
// slatebox with their education email?"). Said in Ask Slatebox: "I'm a teacher", "I teach 5th grade", "free Pro for
// teachers", "verify my school email", "is there an educator discount". The answer is the Free for teachers card:
// one button to Profile › Education, where the person enters their school email and gets the link (conversational
// parity: the same registry action, education.verify, that MCP's verify_education calls).
// Narrow on purpose: "I teach biology, make a lesson on cells" is a drawing request, not this. A message that asks
// for something to be made never matches. Pure: no Meteor, no React.

const MAKE = /\b(?:make|build|create|draw|draft|design|plan|write|generate|add|turn)\b/i
const ROLE = '(?:a |an )?(?:teacher|educator|professor|lecturer|instructor|faculty member|school (?:staff|librarian|administrator|counselor)|librarian at a school)'
const PATTERNS = Object.freeze([
  // "I'm a teacher", "I am a 5th grade teacher", "I teach at Lincoln High", "I work at a school"
  new RegExp(`^(?:i'?m|i am) (?:a |an )?(?:[\\w-]+ ){0,3}?${ROLE.replace('(?:a |an )?', '')}(?: at [\\w .'-]{1,60})?$`, 'i'),
  /^i (?:teach|work at a school|work in a school)(?: [\w .'-]{1,60})?$/i,
  // "free Pro for teachers", "is Slatebox free for educators", "educator discount", "teacher pricing"
  /\bfree\b[^.?!]{0,30}\bfor (?:teachers|educators|schools|school staff|faculty)\b/i,
  /\b(?:teacher|educator|education|school|academic)s? (?:discount|pricing|plan|price|account)\b/i,
  // "verify my school email", "verify me as a teacher"
  /\bverify\b[^.?!]{0,20}\b(?:school|edu|education|teacher|educator)\b/i,
])

/** A message asking for free Pro as a teacher → true. */
export function matchTeach(text) {
  const words = String(text ?? '')
  if (!words || MAKE.test(words)) return false
  return PATTERNS.some((pattern) => pattern.test(words))
}

export const EDUCATION_ROWS = Object.freeze([
  {
    intent: 'education.teach',
    match(text) {
      return matchTeach(text) ? { args: {} } : null
    },
    actionId: 'education.verify',
    card: 'teach',
    mcpTool: 'verify_education',
    reply: () => 'Slatebox Pro is free for teachers and school staff. Verify your school email and it is yours, with no card.',
  },
])

