// Which of the enterprise code's controls a page has for somebody the server keeps from outside apps
// (server/classroom/outside-apps.mjs decides, and refuses whatever a page shows). Named here are the few that stay, so a
// slot added later is not shown until somebody has thought of it:
//   a student account        its Integrations page (says so once, and ends what is connected), and Slatebox Live's own
//                            controls, which leave a student out themselves
//   somebody in a class      on a class's slate also the imports: they bring in, and send nothing of the slate
import { isStudentAccount } from '../common/student-account.mjs'
import { enterpriseSlots } from './enterprise-slots.mjs'

export const STUDENT_SLOTS = Object.freeze(['integrations.page', 'canvas.live', 'huddle.live', 'profile.live'])
export const CLASS_SLATE_SLOTS = Object.freeze([
  ...STUDENT_SLOTS, 'addmenu.import', 'diagramimport.sources', 'chat.importSources', 'chat.importUnavailable', 'chat.googlePicker', 'place.import.from',
])

/** The signed-in account, or nobody: asked again whenever it changes (client/enterprise.js). */
export const outsideAppsFor = (user, slots = enterpriseSlots) => slots.limit('account', isStudentAccount(user) ? STUDENT_SLOTS : null)

/** What a slate's first answer says of them (slates.open: outsideApps); null as the page leaves it. */
export const outsideAppsTold = (opened, slots = enterpriseSlots) => slots.limit('slate', opened?.outsideApps === false ? CLASS_SLATE_SLOTS : null)

/** An agent's waiting suggestions without the changes outside Slatebox among them (an item's card). */
export const withoutCards = (actions) => actions
  .map((action) => (action.items?.some((item) => item.card) ? { ...action, items: action.items.filter((item) => !item.card) } : action))
  .filter((action) => action.items?.length !== 0)
