// What the rows and the bar reach of Meteor by way of the app's client, for note-rows.spec.mjs: nothing is sent anywhere.
export const Meteor = { isClient: true, settings: { public: {} }, startup() {}, userId: () => 'someone', user: () => ({ _id: 'someone' }), callAsync: async () => ({}) }
export const Accounts = {}
