// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The recipe card in Ask Slatebox (slot chat.recipeCard): the draft the chat answered with, changed by
// clicking a line or in words, then Try it, Turn on and Save to library, as in Add a recipe.
import React, { useState } from 'react'
import PropTypes from 'prop-types'
import RecipeReviewCard from './RecipeReviewCard'
import { ConnectStep } from './AddRecipeDialog'

export default function ChatRecipeCard({ draft, projectId }) {
  const [current, setCurrent] = useState(draft)
  return <RecipeReviewCard draft={current} projectId={projectId} onDraft={setCurrent} Connect={ConnectStep} />
}

ChatRecipeCard.propTypes = { draft: PropTypes.object.isRequired, projectId: PropTypes.string.isRequired }
