// The address an emailed sign-in link goes to (methods/users.js): any address of the account, the first or another. The
// link reached that mailbox, so opening it confirms that address and no other. Every address is in one account only
// (Meteor's unique index on emails.address). Pure.

/** The account that has this address. */
export const accountWith = (address) => ({ 'emails.address': address })

/** Confirms this address of the account, if it still has it: [selector, modifier]. */
export const confirmsAddress = (userId, address) => [{ _id: userId, 'emails.address': address }, { $set: { 'emails.$.verified': true } }]
