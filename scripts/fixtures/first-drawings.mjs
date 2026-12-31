// First drawings as an agent planned them, their places and sizes read off the pictures of three walks on live (2026-12-31): a
// flowchart whose branch to the left had no room for the word on its line, a step added by chat whose line ran behind the new box,
// and a mind map whose ideas hung on each other instead of on their branch. No agent is asked: a test hands these in as its answer.
const note = (id, text, x, y, width, height, shape = 'rectangle', style = {}) => ({ kind: 'add_nodes', count: 1, shape, ids: [id], text, x, y, width, height, style })
const line = (from, to, label, style = {}) => ({ kind: 'connect_nodes', from: { ids: [from].flat() }, to: { ids: [to].flat() }, ...((label || Object.keys(style).length) && { style: { ...(label && { label }), ...style } }) })
const BLUE = { backgroundColor: '#dbeafe', foregroundColor: '#1e293b', borderColor: '#334155', borderWidth: 2, fontSize: 16 }, AMBER = { ...BLUE, backgroundColor: '#fef3c7' }, GREEN = { ...BLUE, backgroundColor: '#bbf7d0' }

/** Fifteen steps, yes and no to both sides, one way back. */
export const PARCEL = [
  note('start', 'Start: Customer writes in about a late parcel (customer)', 600, 400, 320, 80, 'roundedrectangle', GREEN),
  note('check', 'Support checks tracking (support agent)', 600, 531, 320, 80, 'rectangle', BLUE),
  note('moving', 'Is the parcel moving?', 625, 661, 270, 130, 'diamond', AMBER),
  note('date', 'Send the customer the new delivery date', 950, 686, 320, 80, 'rectangle', BLUE),
  note('days', 'Has it not moved for 3 days?', 625, 841, 270, 130, 'diamond', AMBER),
  note('status', 'Tell the customer the current status and follow up', 270, 866, 320, 80, 'rectangle', BLUE),
  note('carrier', 'Ask the carrier for an update (carrier)', 600, 1022, 320, 80, 'rectangle', BLUE),
  note('lost', 'Is the parcel lost?', 625, 1152, 270, 130, 'diamond', AMBER),
  note('update', 'Send the carrier update to the customer', 950, 1177, 320, 80, 'rectangle', BLUE),
  note('offer', 'Offer the customer a refund or a new parcel (replacement)', 600, 1332, 320, 90, 'rectangle', BLUE),
  note('parcel', 'Provide a new parcel (replacement)', 270, 1337, 320, 80, 'rectangle', BLUE),
  note('over', 'Is the refund over $200?', 625, 1471, 270, 130, 'diamond', AMBER),
  note('lead', 'Get a yes from the shift lead (shift lead) before processing', 950, 1496, 320, 80, 'rectangle', { ...BLUE, backgroundColor: '#ede9fe' }),
  note('refund', 'Process the refund', 600, 1652, 320, 80, 'rectangle', BLUE),
  note('end', 'End: the customer is told', 600, 1783, 420, 80, 'roundedrectangle', GREEN),
  line('start', 'check'), line('check', 'moving'), line('moving', 'date', 'Yes'), line('moving', 'days', 'No'), line('days', 'status', 'No'), line('days', 'carrier', 'Yes'),
  line('status', 'check', 'Follow up'), line('carrier', 'lost'), line('lost', 'update', 'No'), line('lost', 'offer', 'Yes'), line('offer', 'parcel', 'Replacement'), line('offer', 'over', 'Refund'),
  line('over', 'lead', 'Yes'), line('over', 'refund', 'No'), line('lead', 'refund'), line('refund', 'end'), line('date', 'end'), line('update', 'end'), line('parcel', 'end'),
]
/** Five steps: 16 of room to the left of the question, 130 to the right. */
export const SHORT = [
  note('late', 'Parcel is late', 620, 400, 240, 80, 'ellipse', { backgroundColor: '#dcfce7', borderColor: '#16a34a', borderWidth: 3, fontSize: 20, foregroundColor: '#14532d' }),
  note('check', 'Support checks the tracking', 600, 540, 280, 80, 'roundedrectangle', { backgroundColor: '#dbeafe', borderColor: '#2563eb', borderWidth: 2, fontSize: 20, foregroundColor: '#1e3a8a' }),
  note('which', 'Is it moving or lost?', 600, 680, 280, 160, 'diamond', { backgroundColor: '#fef3c7', borderColor: '#d97706', borderWidth: 4, fontSize: 20, foregroundColor: '#78350f' }),
  note('choose', 'Customer chooses a refund or a new parcel', 304, 720, 280, 80, 'roundedrectangle', { backgroundColor: '#ffe4e6', borderColor: '#e11d48', borderWidth: 2, fontSize: 20, foregroundColor: '#881337' }),
  note('send', 'Send the new date to the customer', 1010, 720, 280, 80, 'roundedrectangle', { backgroundColor: '#dcfce7', borderColor: '#16a34a', borderWidth: 2, fontSize: 20, foregroundColor: '#14532d' }),
  line('late', 'check', 'Start'), line('check', 'which'), line('which', 'send', 'Moving', { lineColor: '#16a34a' }), line('which', 'choose', 'Lost', { lineColor: '#e11d48' }),
]
const DARK = { backgroundColor: '#1e3a5f', foregroundColor: '#ffffff', borderWidth: 0, fontSize: 16 }, RED = { ...DARK, backgroundColor: '#c0392b' }, LEAF = { ...DARK, backgroundColor: '#2e7d32' }
/** The slate a step is added to... */
export const BEFORE_STEP = [
  note('begin', 'START: A parcel is late', 890, 130, 220, 60, 'roundedrectangle', DARK),
  note('check', 'Support checks the tracking', 890, 255, 220, 60, 'roundedrectangle', { backgroundColor: '#e3f0fb', borderColor: '#1e3a5f', borderWidth: 2, fontSize: 16, foregroundColor: '#1e3a5f' }),
  note('which', 'Is it moving or lost?', 870, 375, 240, 110, 'diamond', { backgroundColor: '#fdf1d3', borderColor: '#b9770e', borderWidth: 2, fontSize: 16, foregroundColor: '#1e3a5f' }),
  note('choose', 'Customer chooses: refund or new parcel', 600, 400, 240, 60, 'roundedrectangle', { backgroundColor: '#fdeaea', borderColor: '#c0392b', borderWidth: 2, fontSize: 16, foregroundColor: '#7b241c' }),
  note('send', 'Send the new date', 1210, 400, 240, 60, 'roundedrectangle', { backgroundColor: '#e3f6e8', borderColor: '#2e7d32', borderWidth: 2, fontSize: 16, foregroundColor: '#1b5e20' }),
  note('refunded', 'END: Refund issued', 570, 525, 200, 56, 'roundedrectangle', RED),
  note('parcel', 'END: New parcel sent', 800, 525, 200, 56, 'roundedrectangle', RED),
  note('sent', 'END: Date sent', 1180, 525, 200, 56, 'roundedrectangle', LEAF),
  line('begin', 'check'), line('check', 'which'), line('which', 'choose', 'Lost'), line('which', 'send', 'Moving'), line('choose', 'refunded', 'Refund'), line('choose', 'parcel', 'New parcel'), line('send', 'sent'),
]
/** ...and the step: a question, a yes from the shift lead, and the old end moved down under them. */
export const STEP = [
  { kind: 'disconnect_nodes', from: { ids: ['choose'] }, to: { ids: ['refunded'] } },
  note('over', 'Refund over $200?', 600, 629, 240, 60, 'diamond', { backgroundColor: '#fff3d6', borderColor: '#b9770e', borderWidth: 2 }),
  note('approve', 'Shift lead approves refund', 600, 799, 240, 60, 'rectangle', { backgroundColor: '#e8ebfd', borderColor: '#1e3a5f', borderWidth: 2, fontSize: 16 }),
  { kind: 'update_nodes', target: { ids: ['refunded'] }, changes: { x: 570, y: 865 } },
  line('choose', 'over'), line('over', 'approve', 'Yes — over $200'), line('over', 'refunded', 'No — $200 or less'), line('approve', 'refunded', 'Approved'),
]
const HOUSE = [['Rooms', '#0ea5e9', '#e0f2fe', ['Welcome table', 'Classroom displays', 'Guided tours']], ['Invitations', '#f59e0b', '#fef3c7', ['Email invite', 'Flyers', 'RSVP list']], ['Food', '#10b981', '#d1fae5', ['Snacks', 'Drinks', 'Allergy cards']], ['Volunteers', '#ec4899', '#fce7f3', ['Setup crew', 'Greeters', 'Cleanup']]]
/** Four branches of three ideas, each idea joined to the one before it. chained: false joins them to their branch, as asked. */
export const mindMap = ({ chained = true, branches = HOUSE, center = 'Spring Open House', at = [[600, 400], [1422, 400], [600, 971], [1422, 971]], top = [1011, 686] } = {}) => [
  note('center', center, ...top, 220, 90, 'ellipse', { backgroundColor: '#7c3aed', foregroundColor: '#ffffff', fontSize: 24 }),
  ...branches.flatMap(([name, dark, light, ideas], b) => {
    const [x, y] = at[b], ids = ideas.map((_, i) => `b${b}i${i}`)
    return [
      note(`b${b}`, name, x, y, 220, 70, 'roundedrectangle', { backgroundColor: dark, foregroundColor: '#ffffff', fontSize: 24 }),
      ...ideas.map((idea, i) => note(ids[i], idea, x + 10, y + 100 + i * 70, 200, 50, 'roundedrectangle', { backgroundColor: light, fontSize: 18 })),
      line('center', `b${b}`, null, { lineColor: dark, lineWidth: 4 }),
      ...(chained ? ids.map((id, i) => line(i ? ids[i - 1] : `b${b}`, id, null, { lineColor: '#94a3b8' })) : [line(`b${b}`, ids, null, { lineColor: '#94a3b8' })]),
    ]
  }),
]
/** Another, its four lists side by side under the center, 20 apart. */
export const FAIR = { center: 'Science fair', at: [[400, 700], [640, 700], [880, 700], [1120, 700]], top: [760, 480], branches: [
  ['Projects', '#2563eb', '#dbeafe', ['Sign-up sheet', 'Topic check', 'Poster board']], ['Judges', '#7c3aed', '#ede9fe', ['Ask parents', 'Score cards', 'Judges\u2019 lunch']],
  ['Gym', '#059669', '#d1fae5', ['Tables', 'Power strips', 'Floor plan']], ['Awards', '#d97706', '#fef3c7', ['Ribbons', 'Certificates', 'Photo wall']],
] }
