// What the outline's page reaches of Meteor and of the settings beside it, for outline-panel.spec.mjs: nothing is sent anywhere.
export const Meteor = { isClient: true, settings: { public: {} }, startup() {}, userId: () => null, user: () => null, callAsync: async () => ({}) }
export const Accounts = {}
export default function Settings() { return null }
