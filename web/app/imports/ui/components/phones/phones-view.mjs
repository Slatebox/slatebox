// Words for a signed-in phone (Admin › Phones, Account › Devices). Pure (scripts/phones-admin.test.mjs).
const day = (value) => (value ? new Date(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : null)

export function phoneLine(device) {
  const who = device.person ? (device.person.name && device.person.email ? `${device.person.name} (${device.person.email})` : device.person.name || device.person.email || 'Someone no longer here') : device.name
  const signedIn = day(device.signedInAt)
  const used = day(device.lastUsedAt)
  const parts = [signedIn && `Signed in ${signedIn}`, used ? `last used ${used}` : 'not used yet', device.photos ? 'may add photos' : 'reads only']
  return { who, when: parts.filter(Boolean).join(', ').replace(/^l/, 'L').replace(/^n/, 'N') }
}
