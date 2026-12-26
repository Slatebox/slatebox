// The server as the checks of the sound button see it: window.server answers, and every call is written down.
export const Meteor = { settings: { public: { presentationSound: { on: true } } }, callAsync: async (name, input, ...more) => { window.calls.push([name, input, ...more]); return window.server(name, input) } }
export const Random = { id: (length = 17) => Array.from({ length }, () => Math.floor(Math.random() * 36).toString(36)).join('') }
window.Meteor = Meteor
