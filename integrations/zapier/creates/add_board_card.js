'use strict'

const { call, enc, slateUrl, errorCode, cut } = require('../lib/api')
const { slateField, boardField, laneField, readSlate, pickBoard } = require('../lib/fields')
const samples = require('../lib/samples')

const LABEL_MAX = 80

async function addOnce(z, bundle) {
  const { share_id: shareId, board_id: boardId, lane_id: laneId } = bundle.inputData
  const slate = await readSlate(z, shareId)
  const board = pickBoard(z, slate, boardId)
  if (!(board.lanes || []).some((lane) => lane.id === laneId)) {
    throw new z.errors.Error('That lane is not on this board any more. Choose the lane again.', 'lane_not_found', 404)
  }
  const edit = { kind: 'add_card', lane: { id: laneId }, label: cut(bundle.inputData.label, LABEL_MAX) }
  const amount = bundle.inputData.amount
  if (amount !== undefined && amount !== null && amount !== '') edit.amount = Number.parseInt(amount, 10)
  const data = await call(z, {
    method: 'POST',
    path: `/slates/${enc(shareId)}/operations`,
    write: true,
    body: {
      plan: {
        message: 'Added from Zapier',
        operations: [{ kind: 'workshop_edits', boardId: board.id, expectedRevision: board.revision ?? slate.revision, edits: [edit] }],
      },
    },
  })
  const cardId = data.report?.addedCards?.[0] ?? null
  return {
    id: cardId,
    label: edit.label,
    lane_id: laneId,
    board_id: board.id,
    share_id: shareId,
    receipt_id: data.receiptId ?? null,
    url: slateUrl(shareId),
  }
}

async function perform(z, bundle) {
  try {
    return await addOnce(z, bundle)
  } catch (error) {
    // Someone changed the board between the read and the write: read it again and try once more.
    if (errorCode(error) === 'slate_changed') return addOnce(z, bundle)
    throw error
  }
}

module.exports = {
  key: 'add_board_card',
  noun: 'Card',
  display: {
    label: 'Add Card to Board',
    description: 'Adds a card to a lane on a board, such as a task, deal or idea.',
  },
  operation: {
    inputFields: [
      slateField(),
      boardField(),
      laneField({ required: true }),
      { key: 'label', label: 'Card Text', required: true, helpText: 'Up to 80 characters; longer text is cut. A board holds at most 24 cards.' },
      { key: 'amount', label: 'Amount', type: 'integer', required: false, helpText: 'For pipelines and budgets: the deal size or cost, in whole units.' },
    ],
    perform,
    sample: samples.add_board_card,
    outputFields: [
      { key: 'id', label: 'Card ID' },
      { key: 'label', label: 'Card Text' },
      { key: 'lane_id', label: 'Lane ID' },
      { key: 'board_id', label: 'Board ID' },
      { key: 'share_id', label: 'Slate ID' },
      { key: 'receipt_id', label: 'Receipt ID' },
      { key: 'url', label: 'Slate URL' },
    ],
  },
}
