import { canvasProjectKey } from '../../ui/common/canvasProjectKey.mjs'
import { recalledLearning } from './learn'

/** The key of the project's link this page was opened by, for what is asked beside a call's input (server/actions/ddp.mjs), or null. */
export const pageProjectKey = () => (typeof window === 'undefined' ? null : canvasProjectKey(new URLSearchParams(window.location.search), recalledLearning()))
