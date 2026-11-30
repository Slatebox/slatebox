// The card Ask Slatebox answers a recipe request with (a recipe built from words: When, Reads, Keeps,
// Posts, then Try it, Turn on and Save to library). The card itself is enterprise code (slot
// chat.recipeCard, enterprise/client/recipes/ChatRecipeCard.jsx), filled only where recipes run; this
// MIT shell renders nothing anywhere else, so the chat never shows a dead control.
import React from 'react'
import PropTypes from 'prop-types'
import EnterpriseSlot from '../../common/EnterpriseSlot'

export default function RecipeCardSlot({ draft, projectId }) {
  if (!draft?.spec && !draft?.problems?.length) return null
  return <EnterpriseSlot name="chat.recipeCard" draft={draft} projectId={projectId} />
}

RecipeCardSlot.propTypes = { draft: PropTypes.object, projectId: PropTypes.string }
