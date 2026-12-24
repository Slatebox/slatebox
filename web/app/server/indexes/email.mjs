// Production Cloud email audit and opt-in personalized tips. Retention uses absolute expiry.
export default [
  ['growthPeople', { 'welcome.due': 1 }, { sparse: true }],
  ['outboundMail', { expires: 1 }, { expireAfterSeconds: 0 }],
  ['outboundMailViews', { expires: 1 }, { expireAfterSeconds: 0 }],
  ['outboundMailEvents', { expires: 1 }, { expireAfterSeconds: 0 }],
  ['outboundMail', { at: -1, _id: -1 }],
  ['outboundMail', { userId: 1, at: -1, _id: -1 }],
  ['outboundMail', { recipientKey: 1, at: -1, _id: -1 }],
  ['outboundMail', { kind: 1, at: -1, _id: -1 }],
  ['outboundMail', { status: 1, at: -1, _id: -1 }],
  ['outboundMail', { message: 1, recipientKey: 1 }],
  ['personalizedTips', { expires: 1 }, { expireAfterSeconds: 0 }],
  ['personalizedTips', { remove: 1 }, { unique: true }],
  ['personalizedTips', { start: 1 }],
  ['personalizedTips', { 'history.metric': 1 }, { sparse:true }],
  ['personalizedTips', { due: 1 }, { sparse: true }],
  ['personalizedTips', { identity: 1 }, { sparse: true }],
]
