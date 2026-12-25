// A student whose two accounts are being put together (server/roster/same-after-all.mjs): for that minute neither opens.
// The page they had open ends its session and says so on the sign-in page; what was not saved yet stays on the device for
// them (api/client/offlineDevice.js sweepCopies: what the other account typed comes along, classroom.had).
export const JOINING_WORDS = 'Your teacher is putting your account back together. Try again in a minute.'
export const TOGETHER_PATH = '/login?class=together'
export const togetherWelcome = (query) => (query?.get?.('class') === 'together' ? { heading: 'One minute', lede: JOINING_WORDS } : null)
