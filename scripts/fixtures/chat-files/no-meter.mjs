// The meter's Meteor side for tests that only say whether somebody may ask (chat-files-methods.test.mjs).
import { readFileSync } from 'node:fs'
const names = [...readFileSync(new URL('../../../web/app/server/metering/meteor.js', import.meta.url), 'utf8').matchAll(/^export (?:async )?(?:function|const|class) (\w+)/gm)].map(([, name]) => name)
export const meterOff = (may) => ({
  ...Object.fromEntries(names.map((name) => [name, async () => null])),
  canStartAI: async () => may(),
  aiRefusal: async () => (may() ? null : { code: 'ai-today', message: 'You’ve used today’s free agent turns.' }),
})
