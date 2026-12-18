// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// Keeping a diagram opened from a link (/draw, imports/ui/pages/DrawLink.jsx). The page reads the diagram from the
// link's fragment and draws it without the server; this is the first the server hears of it, when the person edits,
// shares or keeps it. It takes the diagram's text, never notes, and builds the slate with the same module the page
// drew with (common/draw-link/slate.mjs), so a made-up call can store nothing a link could not draw.
//
// One link is one slate for one person: the slate carries the diagram's short name (options.drawLink), and its id is
// made from it, so the link opened twice, two presses or a retry all answer the same slate. A slate they deleted is
// made again.
import { Meteor } from 'meteor/meteor'
import { check, Match } from 'meteor/check'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import CONSTANTS from '../../imports/api/common/constants'
import { Slates } from '../../imports/api/common/models'
import { DRAW_LIMITS, DrawLinkError } from '../../imports/api/common/draw-link/read.mjs'
import { drawKey, slateOfDraw } from '../../imports/api/common/draw-link/slate.mjs'
import { createWorkshopSlate } from './creative-slates'

const text = max => Match.Where(value => typeof value === 'string' && value.length <= max)

Meteor.methods({
  async [CONSTANTS.methods.drawLink.keep](draw) {
    check(draw, { mermaid: text(DRAW_LIMITS.text), title: text(DRAW_LIMITS.title) })
    const user = await Meteor.userAsync()
    if (!user) throw new Meteor.Error('sign-in', 'Open the link again to edit this diagram.')
    const key = drawKey(draw)
    // by its mark, not only its id: a guest's slates keep their ids when they sign in and the slates become the member's
    const kept = await Slates.findOneAsync({ userId: user._id, 'options.drawLink': key }, { fields: { shareId: 1 }, sort: { created: 1 } })
    if (kept) return kept.shareId
    let content
    try { content = slateOfDraw(draw) } catch (error) {
      if (error instanceof DrawLinkError) throw new Meteor.Error('invalid-diagram', error.message)
      throw error
    }
    content.options.drawLink = key
    return createWorkshopSlate(user, content, `draw-${user._id}-${key}`, 'draw-link')
  },
})

// As a first slate (methods/first-slate.js): five a minute per connection, thirty per address, ten per account.
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.drawLink.keep, connectionId: () => true }, 5, 60000)
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.drawLink.keep, clientAddress: () => true }, 30, 60000)
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.drawLink.keep, userId: userId => Boolean(userId) }, 10, 60000)
