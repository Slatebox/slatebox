// Whether the month's included amount may be used, by the address and the plan: a confirmed address, or a paid plan
// (Slatebox Pro, a Business seat), which is proof enough by itself. The one place this is decided: the meter (what a
// request gets), its summary (what is shown as left) and Credits (what it says) all ask here. Pure, shared.
// eslint-disable-next-line import/prefer-default-export
export const amountUsable = (person) => person?.emailVerified === true || person?.pro === true
