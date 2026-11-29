'use strict'

const { slateUrl } = require('../lib/api')
const { slateField, boardField, laneField, readSlate, boardsOf } = require('../lib/fields')
const samples = require('../lib/samples')

async function perform(z, bundle) {
  const { share_id: shareId, board_id: boardId, lane_id: laneId } = bundle.inputData
  const slate = await readSlate(z, shareId)
  const boards = boardsOf(slate).filter((board) => !boardId || board.id === boardId)
  const items = []
  for (const board of boards) {
    const lanes = new Map((board.lanes || []).map((lane) => [lane.id, lane.label]))
    for (const card of board.cards || []) {
      if (laneId && card.laneId !== laneId) continue
      items.push({
        // With a lane chosen, a card fires once, the first time it is seen in that lane.
        id: laneId ? `${board.id}:${card.id}:${laneId}` : `${board.id}:${card.id}`,
        card_id: card.id,
        label: card.label,
        lane_id: card.laneId,
        lane: lanes.get(card.laneId) || '',
        board_id: board.id,
        board: board.title || '',
        amount: Number.isInteger(card.amount) ? card.amount : null,
        share_id: shareId,
        slate_url: slateUrl(shareId),
      })
    }
  }
  // Cards carry no time: the newest are last on the board, so the list is reversed.
  return items.reverse().slice(0, 100)
}

module.exports = {
  key: 'new_board_card',
  noun: 'Card',
  display: {
    label: 'New Board Card',
    description: 'Triggers when a card is added to a board on a slate, or moves into the lane you choose.',
  },
  operation: {
    inputFields: [
      slateField(),
      boardField(),
      laneField({ helpText: 'Fire once when a card first arrives in this lane, for example "Done" or "Decided". Leave empty to fire for each new card.' }),
    ],
    perform,
    sample: samples.new_board_card,
    outputFields: [
      { key: 'id', label: 'Event ID' },
      { key: 'card_id', label: 'Card ID' },
      { key: 'label', label: 'Card Text' },
      { key: 'lane_id', label: 'Lane ID' },
      { key: 'lane', label: 'Lane' },
      { key: 'board_id', label: 'Board ID' },
      { key: 'board', label: 'Board' },
      { key: 'amount', label: 'Amount', type: 'integer' },
      { key: 'share_id', label: 'Slate ID' },
      { key: 'slate_url', label: 'Slate URL' },
    ],
  },
}
