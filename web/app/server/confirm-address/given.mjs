// Something given to an address (a team invitation, a share of a project, a course): the account it goes to, and what the
// account confirms first. Pure (scripts/given-address.test.mjs).
const lower = (value) => String(value ?? '').trim().toLowerCase()
const rows = (user) => (Array.isArray(user?.emails) ? user.emails : []).filter((entry) => entry?.address)

/** Whether the account has confirmed this address, whichever of its addresses it is. */
export const confirmedOn = (user, address) => rows(user).some((entry) => lower(entry.address) === lower(address) && entry.verified === true)

/** The account's own address (its first) while it is not confirmed, else ''. */
export const ownToConfirm = (user) => (rows(user)[0]?.verified === true ? '' : lower(rows(user)[0]?.address))

/** Whether the account has addresses, and none of them is confirmed. */
export const noneConfirmed = (user) => rows(user).length > 0 && !rows(user).some((entry) => entry.verified === true)
