import { THROWAWAY } from './throwaway-mail.mjs'

// One definition in Mongo for both the chart and the directory. A working disposable
// inbox can confirm mail. It never verifies a different address on the same account.
// No address (a roster entry, for example) is distinct from a known test address.
const addressKinds = {
  $map: {
    input: { $cond: [{ $isArray: '$emails' }, '$emails', []] },
    as: 'mail',
    in: { $let: {
      vars: { address: { $cond: [{ $eq: [{ $type: '$$mail.address' }, 'string'] }, { $trim: { input: '$$mail.address' } }, ''] } },
      in: { $switch: {
        branches: [
          { case: { $regexMatch: { input: '$$address', regex: THROWAWAY } }, then: 'test' },
          { case: { $and: [{ $ne: ['$$address', ''] }, { $eq: ['$$mail.verified', true] }] }, then: 'verified' },
        ],
        default: 'unverified',
      } },
    } },
  },
}
export const accountKind = { $let: {
  vars: { kinds: addressKinds },
  in: { $switch: {
    branches: [
      { case: { $in: ['verified', '$$kinds'] }, then: 'verified' },
      { case: { $setEquals: ['$$kinds', ['test']] }, then: 'test' },
    ],
    default: 'unverified',
  } },
} }

// A team import is private until it is confirmed. Count and list the same accounts.
export async function visibleTeams(organizations) {
  const hidden = await organizations.find({ hidden: true }, { fields: { _id: 1 } }).fetchAsync()
  return hidden.length ? { orgId: { $nin: hidden.map(({ _id }) => _id) } } : {}
}
